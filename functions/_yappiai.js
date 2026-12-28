// Shared by the Yappi AI endpoints (chat, hearing, ratings): who is calling, their plan, and usage in D1.
//   accounts(login, user_id, plan, created, last_seen)
//   usage(day, login, model, calls, searches, tok_in, tok_out, usd)     model "whisper-…" = hearing (tok_in = seconds),
//                                                                       model "…+vision" = looks at the screen
//   ratings(id, at, login, good, reply, context, model)                 thumbs up / down on bot replies (YAPD-33)
import { json, getTester, owners, fromYappi } from "./_lib.js";

// Free = a set number of AI replies a day (tagged only). Everything else that costs money per use is Premium (v0.3.11).
// The numbers can be changed on the admin page (KV "cfg:ai"), no app update needed. usd = the most a channel can cost a day.
// Premium never just goes quiet: past premium_usd it carries on with a smaller, cheaper model and fewer looks (easy()), and only stops at premium_max.
export const LIMITS = { free_replies: 50, per_viewer: 5, free_usd: 0.15, premium_usd: 0.75, premium_max: 1.5, owner_usd: 1, site_usd: 2 };
export async function limits(env) {
  const saved = JSON.parse((await env.TESTERS.get("cfg:ai", { cacheTtl: 60 })) || "{}"), out = { ...LIMITS };
  for (const k of Object.keys(LIMITS)) if (Number.isFinite(saved[k]) && saved[k] >= 0) out[k] = saved[k];
  return out;
}
export const plans = l => ({
  free:    { replies: l.free_replies, calls: l.free_replies * 4, searches: 0, looks: 0, hear: 0, usd: l.free_usd },
  premium: { calls: 3000,  searches: 300,  looks: 2000,  hear: 6000,  usd: l.premium_usd, max: Math.max(l.premium_usd, l.premium_max) },
  owner:   { calls: 20000, searches: 2000, looks: 10000, hear: 20000, usd: l.owner_usd },
});
// what the app says a call is for. Free channels get replies (with their retries and checks); "" = an app from before v0.3.11
export const JOBS = ["reply", "retry", "check", "chime", "learn", "mod", "order", "fun"];
export const FREE_JOBS = ["", "reply", "retry", "check"];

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
  if (!isOwner && (!rec || rec.status !== "approved")) return { fail: err(403, "Yappi AI is for approved Yappi channels", "tester") };
  const now = new Date().toISOString();
  // Premium comes from the admin page (Give Premium), nowhere else
  const planName = isOwner ? "owner" : rec.premium === true ? "premium" : "free";
  const acct = await env.DB.prepare("SELECT plan FROM accounts WHERE login = ?").bind(who.login).first();
  if (!acct) await env.DB.prepare("INSERT INTO accounts (login, user_id, plan, created, last_seen) VALUES (?, ?, ?, ?, ?)")
    .bind(who.login, who.user_id, planName, now, now).run();
  else if (acct.plan !== planName) await env.DB.prepare("UPDATE accounts SET plan = ? WHERE login = ?").bind(planName, who.login).run();
  const lim = await limits(env);
  return { who, planName, plan: plans(lim)[planName], lim };
}

export const today = () => new Date().toISOString().slice(0, 10);

// what this channel used today (chat calls, searches, looks, hearing calls) and what the whole site spent today
export async function usedToday(env, login) {
  const day = today(), own = owners(env);
  const [mine, site] = await env.DB.batch([
    env.DB.prepare(`SELECT
        COALESCE(SUM(CASE WHEN model NOT LIKE 'whisper%' AND model NOT LIKE '%+vision' THEN calls END),0) AS calls,
        COALESCE(SUM(CASE WHEN model LIKE '%+reply' THEN calls END),0) AS replies,
        COALESCE(SUM(searches),0) AS searches,
        COALESCE(SUM(CASE WHEN model LIKE '%+vision' THEN calls END),0) AS looks,
        COALESCE(SUM(CASE WHEN model LIKE 'whisper%' THEN calls END),0) AS hear,
        COALESCE(SUM(usd),0) AS usd
      FROM usage WHERE day = ? AND login = ?`).bind(day, login),
    // the owner has a limit of their own, so testing can't use up everyone else's AI for the day
    env.DB.prepare(`SELECT COALESCE(SUM(usd),0) AS usd FROM usage WHERE day = ?${own.map(() => " AND login != ?").join("")}`).bind(day, ...own),
  ]);
  return { ...mine.results[0], site: site.results[0].usd };
}

// why this channel can't use AI right now, or null
export function full(c, used) {
  if (c.planName !== "owner" && used.site >= c.lim.site_usd) return err(429, "Yappi AI is resting for today, back tomorrow", "site_limit");
  if ((used.usd || 0) >= (c.plan.max ?? c.plan.usd)) return err(429, "that's today's Yappi AI for this channel, back tomorrow", "channel_limit");
  return null;
}

// Premium past its normal amount for the day: still answering, on a model that costs under half (hard chat cases, 28 Dec: 98/100; the 20b got 91)
export const EASY_MODEL = "openai/gpt-oss-120b";
export const easy = (c, used) => c.plan.max !== undefined && (used.usd || 0) >= c.plan.usd;

// $ per million tokens in / out (Groq, Dec 2026)
export const PRICES = {
  "qwen/qwen3.8-27b": [0.80, 4.00],
  "openai/gpt-oss-120b": [0.33, 0.71],
  "openai/gpt-oss-20b": [0.17, 0.36],
  "openai/gpt-oss-safeguard-20b": [0.17, 0.36],
};
export const cost = (model, u = {}) => { const p = PRICES[model] || PRICES["qwen/qwen3.8-27b"]; return ((u.prompt_tokens || 0) * p[0] + (u.completion_tokens || 0) * p[1]) / 1e6; };

// AI the site uses itself (Discord helpers, Ask Yappi), so the admin page shows the whole bill. Never breaks the caller.
export async function countSite(env, login, model, job, u) {
  try { if (env.DB && u) await count(env, login, model + "+" + job, { tin: u.prompt_tokens || 0, tout: u.completion_tokens || 0, usd: cost(model, u) }); } catch (e) {}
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
