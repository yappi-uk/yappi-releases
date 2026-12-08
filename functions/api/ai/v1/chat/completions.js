// POST /api/ai/v1/chat/completions  (Authorization: Bearer <streamer's Twitch token>)
// Yappi AI (YAPD-13 / 27 / 29): the app's chat bot, look-ups and helpers talk to Groq through here,
// so streamers need no AI key or setup. OpenAI-compatible: the app sends the same body it would send to Groq.
// Only Yappi's own models and the web-search tool are allowed. Usage is counted in D1 (binding DB):
//   accounts(login, user_id, plan, created, last_seen)   usage(day, login, model, calls, searches, tok_in, tok_out, usd)
// Limits: CALLS a day and SEARCHES a day per channel (by plan), and the whole site stops at SITE_USD a day.
import { json, getTester, owners } from "../../../../_lib.js";

const MODELS = {               // $ per million tokens in / out (Groq, Dec 2026)
  "qwen/qwen3.8-27b": [0.80, 4.00],
  "openai/gpt-oss-120b": [0.33, 0.71],
  "openai/gpt-oss-20b": [0.17, 0.36],
  "openai/gpt-oss-safeguard-20b": [0.17, 0.36],
};
const DEFAULT_MODEL = "qwen/qwen3.8-27b";
const SEARCH_USD = 0.005;      // rough cost of one web search, so the spend guard counts it
const PLANS = { free: { calls: 600, searches: 60 }, premium: { calls: 3000, searches: 300 }, owner: { calls: 20000, searches: 2000 } };
const KEEP = ["messages", "temperature", "max_tokens", "max_completion_tokens", "reasoning_effort", "reasoning_format",
              "include_reasoning", "tool_choice", "response_format", "top_p", "stop"];

async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}

// who is this streamer? (Twitch's answer is kept in the edge cache for 10 minutes)
async function streamer(token) {
  if (!token || token.length > 200) return null;
  const key = new Request("https://yappi.uk/_cache/tok/" + (await sha(token)));
  const hit = await caches.default.match(key);
  if (hit) return hit.json();
  const r = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + token } });
  if (!r.ok) return null;
  const d = await r.json();
  if (!d.user_id) return null;
  const who = { login: String(d.login || "").toLowerCase(), user_id: d.user_id };
  await caches.default.put(key, new Response(JSON.stringify(who), { headers: { "content-type": "application/json", "cache-control": "max-age=600" } }));
  return who;
}

const err = (status, message, why) => json({ error: { message, type: why } }, status);

export async function onRequestPost({ request, env }) {
  if (!env.GROQ_API_KEY || !env.DB) return err(503, "Yappi AI isn't switched on yet", "off");
  const token = (request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim();
  const who = await streamer(token);
  if (!who) return err(401, "Twitch login expired, reconnect your channel in Yappi", "login");
  const isOwner = owners(env).includes(who.login);
  const rec = isOwner ? null : await getTester(env, who.login);
  if (!isOwner && (!rec || rec.status !== "approved")) return err(403, "Yappi AI is for approved testers for now", "tester");

  const b = await request.json().catch(() => null);
  if (!b || !Array.isArray(b.messages) || !b.messages.length) return err(400, "no messages", "bad");
  const body = { model: MODELS[b.model] ? b.model : DEFAULT_MODEL };
  for (const k of KEEP) if (b[k] !== undefined) body[k] = b[k];
  body.messages = b.messages.slice(-60).map(m => ({ role: ["system", "user", "assistant"].includes(m.role) ? m.role : "user",
                                                     content: String(m.content ?? "").slice(0, 24000) }));
  for (const k of ["max_tokens", "max_completion_tokens"]) if (body[k] !== undefined) body[k] = Math.min(2000, Math.max(1, +body[k] || 1));
  const search = Array.isArray(b.tools) && b.tools.some(t => t && t.type === "browser_search");
  if (search) {
    if (!body.model.startsWith("openai/gpt-oss")) body.model = "openai/gpt-oss-120b";
    body.tools = [{ type: "browser_search" }];
  } else delete body.tool_choice;

  const day = new Date().toISOString().slice(0, 10), now = new Date().toISOString();
  const acct = await env.DB.prepare("SELECT plan FROM accounts WHERE login = ?").bind(who.login).first();
  if (!acct) await env.DB.prepare("INSERT INTO accounts (login, user_id, plan, created, last_seen) VALUES (?, ?, ?, ?, ?)")
    .bind(who.login, who.user_id, isOwner ? "owner" : "free", now, now).run();
  const plan = PLANS[isOwner ? "owner" : (acct && acct.plan) || "free"] || PLANS.free;
  const [mine, site] = await env.DB.batch([
    env.DB.prepare("SELECT COALESCE(SUM(calls),0) AS calls, COALESCE(SUM(searches),0) AS searches FROM usage WHERE day = ? AND login = ?").bind(day, who.login),
    env.DB.prepare("SELECT COALESCE(SUM(usd),0) AS usd FROM usage WHERE day = ?").bind(day),
  ]);
  const used = mine.results[0], spent = site.results[0].usd;
  if (spent >= (parseFloat(env.SITE_USD) || 5)) return err(429, "Yappi AI is resting for today, back tomorrow", "site_limit");
  if (used.calls >= plan.calls) return err(429, `that's today's ${plan.calls} AI replies for this channel`, "daily_limit");
  if (search && used.searches >= plan.searches) return err(429, "no more web look-ups today", "search_limit");

  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST",
    headers: { Authorization: "Bearer " + env.GROQ_API_KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) return new Response(text, { status: r.status === 429 ? 503 : r.status, headers: { "content-type": "application/json" } });
  let data = {};
  try { data = JSON.parse(text); } catch (e) {}
  const u = data.usage || {}, price = MODELS[body.model];
  const tin = u.prompt_tokens || 0, tout = u.completion_tokens || 0;
  const usd = (tin * price[0] + tout * price[1]) / 1e6 + (search ? SEARCH_USD : 0);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO usage (day, login, model, calls, searches, tok_in, tok_out, usd) VALUES (?, ?, ?, 1, ?, ?, ?, ?)
                    ON CONFLICT(day, login, model) DO UPDATE SET calls = calls + 1, searches = searches + excluded.searches,
                    tok_in = tok_in + excluded.tok_in, tok_out = tok_out + excluded.tok_out, usd = usd + excluded.usd`)
      .bind(day, who.login, body.model, search ? 1 : 0, tin, tout, usd),
    env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE login = ?").bind(now, who.login),
  ]);
  return new Response(text, { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store",
    "x-yappi-left": String(plan.calls - used.calls - 1) } });
}
