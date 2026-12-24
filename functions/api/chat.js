// /api/chat : the Yappi bot's chat messages, sent from here so the bot's login never leaves yappi.uk.
//   GET  (Authorization: Bearer <streamer's Twitch token>) -> { login, user_id } of the Yappi bot
//   POST (same header) { message } -> posts it as the Yappi bot in THAT streamer's own channel only
// Needs secrets TWITCH_BOT_CLIENT_ID + TWITCH_BOT_CLIENT_SECRET (a Twitch app the Yappi bot has authorised once
// at /api/botauth with the user:bot scope). The bot must be a mod in the channel (Yappi's setup does that).
import { json, getTester, owners, fromYappi } from "../_lib.js";

const HELIX = "https://api.twitch.tv/helix";

async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}

// who is this streamer? (Twitch's answer is kept for 10 minutes)
async function streamer(env, request) {
  const tok = (request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim();
  if (!tok || tok.length > 200) return null;
  const key = new Request("https://yappi.uk/_cache/tok/" + (await sha(tok)));    // edge cache, not KV (KV writes are limited)
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const r = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + tok } });
  if (!r.ok) return null;
  const d = await r.json();
  if (!d.user_id || !(await fromYappi(env, d))) return null;
  const who = { login: String(d.login || "").toLowerCase(), user_id: d.user_id };
  await cache.put(key, new Response(JSON.stringify(who), { headers: { "content-type": "application/json", "cache-control": "max-age=600" } }));
  return who;
}

async function allowed(env, login) {
  if (owners(env).includes(login)) return true;
  const t = await getTester(env, login);
  return !!t && t.status === "approved";
}

export async function appToken(env, fresh = false) {
  if (!fresh) { const t = await env.TESTERS.get("bot:apptoken"); if (t) return t; }
  const r = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST",
    body: new URLSearchParams({ client_id: env.TWITCH_BOT_CLIENT_ID, client_secret: env.TWITCH_BOT_CLIENT_SECRET, grant_type: "client_credentials" }) });
  if (!r.ok) throw new Error("app token " + r.status);
  const d = await r.json();
  await env.TESTERS.put("bot:apptoken", d.access_token, { expirationTtl: Math.max(300, (d.expires_in || 3600) - 600) });
  return d.access_token;
}

async function bot(env) {
  const v = await env.TESTERS.get("bot:account");
  return v ? JSON.parse(v) : null;        // saved by /api/botauth when the Yappi bot authorised
}

export async function onRequestGet({ request, env }) {
  const who = await streamer(env, request);
  if (!who) return json({ ok: false, error: "log in again" }, 401);
  if (!(await allowed(env, who.login))) return json({ ok: false, error: "not an approved tester" }, 403);
  const b = await bot(env);
  if (!b) return json({ ok: false, error: "the Yappi bot isn't set up yet" }, 503);
  return json({ ok: true, login: b.login, user_id: b.user_id });
}

export async function onRequestPost({ request, env }) {
  if (!env.TWITCH_BOT_CLIENT_ID || !env.TWITCH_BOT_CLIENT_SECRET) return json({ ok: false, error: "not set up" }, 503);
  const who = await streamer(env, request);
  if (!who) return json({ ok: false, error: "log in again" }, 401);
  if (!(await allowed(env, who.login))) return json({ ok: false, error: "not an approved tester" }, 403);
  const b = await bot(env);
  if (!b) return json({ ok: false, error: "the Yappi bot isn't set up yet" }, 503);
  const body = await request.json().catch(() => ({}));
  const message = String(body.message || "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!message) return json({ ok: false, error: "empty" }, 400);

  const send = async tok => fetch(HELIX + "/chat/messages", { method: "POST",
    headers: { "Client-Id": env.TWITCH_BOT_CLIENT_ID, Authorization: "Bearer " + tok, "content-type": "application/json" },
    body: JSON.stringify({ broadcaster_id: who.user_id, sender_id: b.user_id, message }) });   // only ever the caller's own channel
  let r = await send(await appToken(env));
  if (r.status === 401) r = await send(await appToken(env, true));
  const d = await r.json().catch(() => ({}));
  if (!r.ok) return json({ ok: false, sent: false, why: d.message || ("Twitch said " + r.status), code: r.status === 403 ? "user_not_moderator" : "" }, 200);
  const m = (d.data || [])[0] || {};
  return json({ ok: true, sent: !!m.is_sent, why: m.drop_reason && m.drop_reason.message, code: m.drop_reason && m.drop_reason.code });
}
