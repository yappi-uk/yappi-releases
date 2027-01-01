// /api/donate/* : donations from other sites, turned into Yappi alerts and chat thank-yous.
//   POST /api/donate/register          the app (Twitch token) gets the streamer's personal donation key
//   POST /api/donate/kofi/<key>        Ko-fi sends each payment here (the streamer pastes this link into Ko-fi)
//   POST /api/donate/fourthwall/<key>  Fourthwall sends each donation here (pasted into Fourthwall)
//   GET  /api/donate/inbox             the app picks up new Ko-fi / Fourthwall donations
//   GET  /api/donate/tiltify?link=...  the app reads a Tiltify fundraiser (Yappi's own Tiltify app does the asking)
// Secrets (Cloudflare Pages): TILTIFY_CLIENT_ID, TILTIFY_CLIENT_SECRET for Tiltify. Ko-fi and Fourthwall need none.
import { json, fromYappi } from "../../_lib.js";
import { db, money, received } from "../../_web.js";
import { tiltify } from "../../_tiltify.js";

const now = () => Date.now();

let ready = false;
async function init(env) {
  await db(env);
  if (ready) return;
  await env.WEB.batch([
    env.WEB.prepare("CREATE TABLE IF NOT EXISTS donate_keys (key TEXT PRIMARY KEY, uid TEXT UNIQUE, login TEXT, created INTEGER)"),
    env.WEB.prepare("CREATE TABLE IF NOT EXISTS donations (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, src TEXT, ext TEXT, name TEXT, amount REAL, currency TEXT, message TEXT, at INTEGER, seen INTEGER DEFAULT 0, UNIQUE (src, ext))"),
    env.WEB.prepare("CREATE INDEX IF NOT EXISTS donations_uid ON donations (uid, seen, id)"),
  ]);
  ready = true;
}

async function twitchUser(request, env) {
  const tok = (request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim();
  if (!tok) return null;
  const r = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + tok } });
  if (!r.ok) return null;
  const v = await r.json();
  return v.user_id && (await fromYappi(env, v)) ? { uid: v.user_id, login: String(v.login || "").toLowerCase() } : null;
}

async function keyOwner(env, key) {
  return env.WEB.prepare("SELECT uid FROM donate_keys WHERE key=?").bind(String(key || "")).first();
}

// ------------------------------------------------------------------ router
export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const parts = url.pathname.replace(/^\/api\/donate\/?/, "").split("/").filter(Boolean);
  try { await init(env); } catch (e) { return json({ ok: false, error: "not ready" }, 503); }
  const [what, key] = parts;

  if (what === "kofi" && request.method === "POST") {
    const owner = await keyOwner(env, key);
    if (!owner) return new Response("unknown link", { status: 404 });
    const form = await request.formData().catch(() => null);
    let d = {};
    try { d = JSON.parse((form && form.get("data")) || "{}"); } catch (e) { return new Response("bad", { status: 400 }); }
    if (d.type === "Donation" || d.type === "Subscription") {
      await received(env, owner.uid, "kofi", d.kofi_transaction_id || d.message_id, d.is_public === false ? "Someone" : d.from_name,
        d.amount, d.currency, d.is_public === false ? "" : d.message);
    }
    return new Response("ok");
  }
  if (what === "fourthwall" && request.method === "POST") {
    const owner = await keyOwner(env, key);
    if (!owner) return new Response("unknown link", { status: 404 });
    const e = await request.json().catch(() => ({}));
    const d = e.data || {};
    if (e.type === "DONATION") {
      const total = (d.amounts && d.amounts.total) || {};
      await received(env, owner.uid, "fourthwall", d.id || e.id, d.username, total.value, total.currency, d.message);
    }
    return new Response("ok");
  }

  // everything below is for the Yappi app (the streamer's Twitch login)
  const me = await twitchUser(request, env);
  if (!me) return json({ ok: false, error: "signin" }, 401);
  if (what === "register" && request.method === "POST") {
    let row = await env.WEB.prepare("SELECT key FROM donate_keys WHERE uid=?").bind(me.uid).first();
    if (!row) {
      row = { key: (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "").slice(0, 32) };
      await env.WEB.prepare("INSERT INTO donate_keys (key,uid,login,created) VALUES (?,?,?,?)").bind(row.key, me.uid, me.login, now()).run();
    }
    return json({ ok: true, kofi: `${url.origin}/api/donate/kofi/${row.key}`, fourthwall: `${url.origin}/api/donate/fourthwall/${row.key}`,
      tiltify: !!env.TILTIFY_CLIENT_ID });
  }
  if (what === "inbox") {
    const rows = (await env.WEB.prepare("SELECT id, src, ext, name, amount, currency, message, at FROM donations WHERE uid=? AND seen=0 AND src<>'tiltify' AND NOT (src='test' AND at<?) ORDER BY id LIMIT 20").bind(me.uid, now() - 120000).all()).results || [];
    if (rows.length) await env.WEB.prepare(`UPDATE donations SET seen=1 WHERE uid=? AND id IN (${rows.map(() => "?").join(",")})`).bind(me.uid, ...rows.map(r => r.id)).run();
    const last = (await env.WEB.prepare("SELECT src, MAX(at) at FROM donations WHERE uid=? GROUP BY src").bind(me.uid).all()).results || [];
    return json({ ok: true, donations: rows.map(r => ({ ...r, text: money(r.amount, r.currency) })), last: Object.fromEntries(last.map(x => [x.src, x.at])) });
  }
  if (what === "tiltify") {
    const r = await tiltify(env, url.searchParams.get("link"));
    if (r.ok) r.donations = r.donations.map(d => ({ ...d, text: money(d.amount, d.currency) }));
    if (r.ok) r.raisedText = money(r.raised, r.currency), r.goalText = money(r.goal, r.currency);
    return json(r);
  }
  return json({ ok: false, error: "not found" }, 404);
}
