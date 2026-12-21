// /api/donate/* : donations from other sites, turned into Yappi alerts and chat thank-yous.
//   POST /api/donate/register          the app (Twitch token) gets the streamer's personal donation key
//   POST /api/donate/kofi/<key>        Ko-fi sends each payment here (the streamer pastes this link into Ko-fi)
//   POST /api/donate/fourthwall/<key>  Fourthwall sends each donation here (pasted into Fourthwall)
//   GET  /api/donate/inbox             the app picks up new Ko-fi / Fourthwall donations
//   GET  /api/donate/tiltify?link=...  the app reads a Tiltify fundraiser (Yappi's own Tiltify app does the asking)
// Secrets (Cloudflare Pages): TILTIFY_CLIENT_ID, TILTIFY_CLIENT_SECRET for Tiltify. Ko-fi and Fourthwall need none.
import { json } from "../../_lib.js";
import { db, channel, say, fill, getState, setState } from "../../_web.js";

const now = () => Date.now();
const TILTIFY = "https://v5api.tiltify.com";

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

async function twitchUser(request) {
  const tok = (request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim();
  if (!tok) return null;
  const r = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + tok } });
  if (!r.ok) return null;
  const v = await r.json();
  return v.user_id ? { uid: v.user_id, login: String(v.login || "").toLowerCase() } : null;
}

const SYMBOL = { USD: "$", GBP: "£", EUR: "€", CAD: "CA$", AUD: "A$", JPY: "¥", NZD: "NZ$", BRL: "R$", INR: "₹", SEK: "kr ", NOK: "kr ", DKK: "kr ", PLN: "zł ", CHF: "CHF " };
export const money = (amount, cur) => {
  const n = Number(amount) || 0, c = String(cur || "").toUpperCase();
  const s = n % 1 ? n.toFixed(2) : String(n);
  return (SYMBOL[c] || (c ? c + " " : "")) + s;
};

// a donation arrived for this streamer: keep it for the app, and if the app is closed the web bot says thanks
async function received(env, uid, src, ext, name, amount, currency, message) {
  const r = await env.WEB.prepare("INSERT OR IGNORE INTO donations (uid,src,ext,name,amount,currency,message,at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(uid, src, String(ext || crypto.randomUUID()), String(name || "Someone").slice(0, 60), Number(amount) || 0, String(currency || "").slice(0, 8), String(message || "").slice(0, 300), now()).run();
  if (!r.meta || !r.meta.changes) return;          // sent twice
  if (Math.random() < 0.05) await env.WEB.prepare("DELETE FROM donations WHERE at<?").bind(now() - 30 * 86400000).run();
  try {
    const ch = await channel(env, uid);
    if (!ch || !ch.cfg.on || ch.cfg.paused || now() - ch.app_seen < 150000) return;     // the app is open: it does the alert and the thanks
    const t = (ch.cfg.thanks || {}).donation || { on: true, msg: "{name} donated {amount}! Thank you so much 💜" };
    if (ch.cfg.thanksOn === false || !t.on) return;
    const text = await fill(env, ch, t.msg, { name, amount: money(amount, currency) });
    await say(env, uid, text);
  } catch (e) { /* the web version isn't set up for this channel: the app picks it up later */ }
}

async function keyOwner(env, key) {
  return env.WEB.prepare("SELECT uid FROM donate_keys WHERE key=?").bind(String(key || "")).first();
}

// ------------------------------------------------------------------ Tiltify
async function tiltifyToken(env, fresh) {
  if (!fresh) { const t = await getState(env, "_tiltify", "token"); if (t && t.exp > now()) return t.access; }
  const r = await fetch(TILTIFY + "/oauth/token", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: env.TILTIFY_CLIENT_ID, client_secret: env.TILTIFY_CLIENT_SECRET, grant_type: "client_credentials", scope: "public" }) });
  if (!r.ok) throw new Error("Tiltify login " + r.status);
  const d = await r.json();
  await setState(env, "_tiltify", "token", { access: d.access_token, exp: now() + ((d.expires_in || 7200) - 300) * 1000 });
  return d.access_token;
}
async function tget(env, path) {
  let r = await fetch(TILTIFY + path, { headers: { Authorization: "Bearer " + await tiltifyToken(env) } });
  if (r.status === 401) r = await fetch(TILTIFY + path, { headers: { Authorization: "Bearer " + await tiltifyToken(env, true) } });
  if (!r.ok) return null;
  return (await r.json()).data;
}
// "tiltify.com/@user/fundraiser" or "tiltify.com/+team/fundraiser" -> the fundraiser
async function tiltifyCampaign(env, link) {
  const m = String(link || "").match(/tiltify\.com\/([@+])([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (!m) return { error: "That doesn't look like a Tiltify fundraiser link. It looks like tiltify.com/@name/fundraiser" };
  const key = (m[1] + m[2] + "/" + m[3]).toLowerCase();
  const cached = await getState(env, "_tiltify", "c:" + key);
  if (cached && cached.at > now() - 6 * 3600000) return cached;
  const team = m[1] === "+";
  const c = await tget(env, `/api/public/${team ? "team_campaigns" : "campaigns"}/by/slugs/${encodeURIComponent(m[2])}/${encodeURIComponent(m[3])}`);
  if (!c || !c.id) return { error: "Couldn't find that fundraiser on Tiltify. Check the link." };
  const out = { id: c.id, team, name: c.name || m[3], at: now() };
  await setState(env, "_tiltify", "c:" + key, out);
  return out;
}

async function tiltify(env, link) {
  if (!env.TILTIFY_CLIENT_ID) return { ok: false, error: "Tiltify isn't switched on yet" };
  const c = await tiltifyCampaign(env, link);
  if (c.error) return { ok: false, error: c.error };
  // one look at Tiltify every 8 seconds per fundraiser, however many people ask
  const ck = "d:" + c.id, hit = await getState(env, "_tiltify", ck);
  if (hit && hit.at > now() - 8000) return hit.out;
  const base = `/api/public/${c.team ? "team_campaigns" : "campaigns"}/${c.id}`;
  const [info, list] = await Promise.all([tget(env, base), tget(env, base + "/donations?limit=20")]);
  const val = o => o && typeof o === "object" ? Number(o.value) || 0 : Number(o) || 0;
  const out = { ok: true, name: (info && info.name) || c.name,
    raised: val(info && (info.total_amount_raised || info.amount_raised)), goal: val(info && info.goal),
    currency: ((info && (info.amount_raised || info.goal)) || {}).currency || "",
    donations: (list || []).map(d => ({ id: d.id, name: d.donor_name || "Anonymous", amount: val(d.amount), currency: (d.amount || {}).currency || "",
      message: d.donor_comment || "", at: d.completed_at || "" })) };
  await setState(env, "_tiltify", ck, { at: now(), out });
  return out;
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
  const me = await twitchUser(request);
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
    const rows = (await env.WEB.prepare("SELECT id, src, ext, name, amount, currency, message, at FROM donations WHERE uid=? AND seen=0 ORDER BY id LIMIT 20").bind(me.uid).all()).results || [];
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
