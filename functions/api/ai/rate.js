// POST /api/ai/rate  (Authorization: Bearer <streamer's Twitch token>)   {good: true|false, reply, context: [lines], model}
// Thumbs up / down on a bot reply in the app (YAPD-33). Kept so I can see which replies land and which don't.
// Only rated replies are stored (with the few chat lines before them), never the whole chat.
import { json } from "../../_lib.js";
import { caller, err } from "../../_yappiai.js";

export async function onRequestPost({ request, env }) {
  const c = await caller(request, env);
  if (c.fail) return c.fail;
  const b = await request.json().catch(() => null);
  if (!b || typeof b.good !== "boolean" || !b.reply) return err(400, "bad rating", "bad");
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, login TEXT,
    good INTEGER, reply TEXT, context TEXT, model TEXT)`).run();
  const ctx = (Array.isArray(b.context) ? b.context : []).slice(-8).map(l => String(l).slice(0, 300)).join("\n");
  await env.DB.prepare("INSERT INTO ratings (at, login, good, reply, context, model) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(new Date().toISOString(), c.who.login, b.good ? 1 : 0, String(b.reply).slice(0, 500), ctx, String(b.model || "").slice(0, 60)).run();
  return json({ ok: true });
}
