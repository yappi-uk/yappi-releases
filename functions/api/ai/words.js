// /api/ai/words  (Authorization: Bearer <streamer's Twitch token>)
// Words chat teaches the bot ("manu" = "Manchester United"). Kept in D1 table words(term, channel, meaning, status, by, added).
//   GET  -> { words: [{term, meaning}] }  this channel's own words + the ones Ray approved for every channel (channel "*")
//   POST { term, meaning, by } -> saves it for this channel straight away, and suggests it for every channel
//        (channel "*", status "pending") until Ray approves it on the admin page. Never live everywhere without approval.
import { json, getTester, owners, fromYappi } from "../../_lib.js";

async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function streamer(token, env) {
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
async function who(request, env) {
  const w = await streamer((request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim(), env);
  if (!w) return null;
  if (owners(env).includes(w.login)) return w;
  const rec = await getTester(env, w.login);
  return rec && rec.status === "approved" ? w : null;
}
export const cleanTerm = s => String(s || "").toLowerCase().replace(/[^a-z0-9 '&.-]/g, "").replace(/\s+/g, " ").trim().slice(0, 30);
export const cleanMeaning = s => String(s || "").replace(/[\r\n<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ words: [] });
  const w = await who(request, env);
  if (!w) return json({ words: [] }, 401);
  if (new URL(request.url).searchParams.get("mine")) {       // the streamer's own list, to edit in the app
    const m = await env.DB.prepare("SELECT term, meaning, by, added FROM words WHERE channel = ? ORDER BY added DESC LIMIT 300").bind(w.login).all();
    return json({ words: m.results });
  }
  const r = await env.DB.prepare("SELECT term, meaning, channel FROM words WHERE status = 'live' AND channel IN ('*', ?) ORDER BY channel = '*'")
    .bind(w.login).all();
  const seen = new Set(), words = [];
  for (const x of r.results) if (!seen.has(x.term)) { seen.add(x.term); words.push({ term: x.term, meaning: x.meaning }); }   // the channel's own wins
  return json({ words: words.slice(0, 300) });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false }, 503);
  const w = await who(request, env);
  if (!w) return json({ ok: false }, 401);
  const b = await request.json().catch(() => ({}));
  const term = cleanTerm(b.term), meaning = cleanMeaning(b.meaning), by = String(b.by || "").toLowerCase().slice(0, 25);
  if (term.length < 2 || meaning.length < 2 || term === meaning.toLowerCase()) return json({ ok: false, why: "bad" }, 400);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM words WHERE channel = ? AND added > ?")
    .bind(w.login, new Date(Date.now() - 86400000).toISOString()).first();
  if (n && n.n >= 50) return json({ ok: false, why: "limit" }, 429);          // 50 new words a day per channel is plenty
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO words (term, channel, meaning, status, by, added) VALUES (?, ?, ?, 'live', ?, ?)
                    ON CONFLICT(term, channel) DO UPDATE SET meaning = excluded.meaning, by = excluded.by, added = excluded.added`)
      .bind(term, w.login, meaning, by, now),
    env.DB.prepare(`INSERT INTO words (term, channel, meaning, status, by, added) VALUES (?, '*', ?, 'pending', ?, ?)
                    ON CONFLICT(term, channel) DO NOTHING`).bind(term, meaning, `${by} in ${w.login}`, now),
  ]);
  return json({ ok: true });
}

// DELETE { term } -> removes it from this channel only (the streamer's own list)
export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json({ ok: false }, 503);
  const w = await who(request, env);
  if (!w) return json({ ok: false }, 401);
  const b = await request.json().catch(() => ({}));
  await env.DB.prepare("DELETE FROM words WHERE term = ? AND channel = ?").bind(cleanTerm(b.term), w.login).run();
  return json({ ok: true });
}
