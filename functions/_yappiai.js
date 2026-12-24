// Shared by the Yappi AI endpoints (chat, hearing, ratings): who is calling, their plan, and usage in D1.
//   accounts(login, user_id, plan, created, last_seen)
//   usage(day, login, model, calls, searches, tok_in, tok_out, usd)     model "whisper-…" = hearing (tok_in = seconds),
//                                                                       model "…+vision" = looks at the screen
//   ratings(id, at, login, good, reply, context, model)                 thumbs up / down on bot replies (YAPD-33)
import { json, getTester, owners, fromYappi } from "./_lib.js";

export const PLANS = {
  free:    { calls: 600,   searches: 60,   looks: 400,   hear: 1500 },
  premium: { calls: 3000,  searches: 300,  looks: 2000,  hear: 6000 },
  owner:   { calls: 20000, searches: 2000, looks: 10000, hear: 20000 },
};

export const err = (status, message, why) => json({ error: { message, type: why } }, status);

async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}

// who is this streamer? (Twitch's answer is kept in the edge cache for 10 minutes)
export async function streamer(token, env = {}) {
  if (!token || token.length > 200) return null;
  const key = new Request("https://yappi.uk/_cache/tok/" + (await sha(token)));
  const hit = await caches.default.match(key);
  if (hit) return hit.json();
  const r = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + token } });
  if (!r.ok) return null;
  const d = await r.json();
  if (!d.user_id || !(await fromYappi(env, d))) return null;
  const who = { login: String(d.login || "").toLowerCase(), user_id: d.user_id };
  await caches.default.put(key, new Response(JSON.stringify(who), { headers: { "content-type": "application/json", "cache-control": "max-age=600" } }));
  return who;
}

// the caller, checked: { who, plan, planName } or { fail: Response }
export async function caller(request, env) {
  if (!env.DB) return { fail: err(503, "Yappi AI isn't switched on yet", "off") };
  const token = (request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim();
  const who = await streamer(token, env);
  if (!who) return { fail: err(401, "Twitch login expired, reconnect your channel in Yappi", "login") };
  const isOwner = owners(env).includes(who.login);
  const rec = isOwner ? null : await getTester(env, who.login);
  if (!isOwner && (!rec || rec.status !== "approved")) return { fail: err(403, "Yappi AI is for approved testers for now", "tester") };
  const now = new Date().toISOString();
  const acct = await env.DB.prepare("SELECT plan FROM accounts WHERE login = ?").bind(who.login).first();
  if (!acct) await env.DB.prepare("INSERT INTO accounts (login, user_id, plan, created, last_seen) VALUES (?, ?, ?, ?, ?)")
    .bind(who.login, who.user_id, isOwner ? "owner" : "free", now, now).run();
  const planName = isOwner ? "owner" : (acct && acct.plan) || "free";
  return { who, planName, plan: PLANS[planName] || PLANS.free };
}

export const today = () => new Date().toISOString().slice(0, 10);

// what this channel used today (chat calls, searches, looks, hearing calls) and what the whole site spent today
export async function usedToday(env, login) {
  const day = today();
  const [mine, site] = await env.DB.batch([
    env.DB.prepare(`SELECT
        COALESCE(SUM(CASE WHEN model NOT LIKE 'whisper%' AND model NOT LIKE '%+vision' THEN calls END),0) AS calls,
        COALESCE(SUM(searches),0) AS searches,
        COALESCE(SUM(CASE WHEN model LIKE '%+vision' THEN calls END),0) AS looks,
        COALESCE(SUM(CASE WHEN model LIKE 'whisper%' THEN calls END),0) AS hear,
        COALESCE(SUM(usd),0) AS usd
      FROM usage WHERE day = ? AND login = ?`).bind(day, login),
    env.DB.prepare("SELECT COALESCE(SUM(usd),0) AS usd FROM usage WHERE day = ?").bind(day),
  ]);
  return { ...mine.results[0], site: site.results[0].usd };
}

export const siteFull = (env, used) => used.site >= (parseFloat(env.SITE_USD) || 5);
// one channel can't use up the whole site's daily AI money: free channels get a quarter of it, Premium a third (CHANNEL_USD sets it)
export function channelFull(env, used, planName) {
  if (planName === "owner") return false;
  const site = parseFloat(env.SITE_USD) || 5;
  const cap = parseFloat(env.CHANNEL_USD) || site * (planName === "premium" ? 1 / 3 : 1 / 4);
  return (used.usd || 0) >= cap;
}

export async function count(env, login, model, { searches = 0, tin = 0, tout = 0, usd = 0 } = {}) {
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO usage (day, login, model, calls, searches, tok_in, tok_out, usd) VALUES (?, ?, ?, 1, ?, ?, ?, ?)
                    ON CONFLICT(day, login, model) DO UPDATE SET calls = calls + 1, searches = searches + excluded.searches,
                    tok_in = tok_in + excluded.tok_in, tok_out = tok_out + excluded.tok_out, usd = usd + excluded.usd`)
      .bind(today(), login, model, searches, tin, tout, usd),
    env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE login = ?").bind(now, login),
  ]);
}
