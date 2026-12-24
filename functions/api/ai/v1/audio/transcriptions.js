// POST /api/ai/v1/audio/transcriptions  (Authorization: Bearer <streamer's Twitch token>)
// Yappi's hearing (YAPD-37): Listen to the stream and Voice control send short clips here instead of running
// Whisper on the streamer's PC. OpenAI-compatible multipart form: file (wav), and optional prompt / language.
// Groq Whisper Large v3 Turbo: $0.04 per hour of audio, at least 10 seconds billed per clip.
// Nothing is stored: the clip goes to Groq and the text comes straight back. Usage is counted as model "whisper-…".
import { json } from "../../../../_lib.js";
import { caller, usedToday, siteFull, channelFull, count, err } from "../../../../_yappiai.js";

const MODEL = "whisper-large-v3-turbo";
const USD_PER_SEC = 0.04 / 3600;
const MAX_BYTES = 2_000_000;          // about a minute of 16 kHz mono audio: plenty for one clip

export async function onRequestPost({ request, env }) {
  if (!env.GROQ_API_KEY) return err(503, "Yappi AI isn't switched on yet", "off");
  const c = await caller(request, env);
  if (c.fail) return c.fail;
  const { who, plan, planName } = c;

  const form = await request.formData().catch(() => null);
  const file = form && form.get("file");
  if (!file || typeof file === "string" || !file.size) return err(400, "no audio", "bad");
  if (file.size > MAX_BYTES) return err(413, "that clip is too long", "too_long");

  const used = await usedToday(env, who.login);
  if (siteFull(env, used)) return err(429, "Yappi AI is resting for today, back tomorrow", "site_limit");
  if (channelFull(env, used, planName)) return err(429, "that's today's Yappi AI for this channel, back tomorrow", "channel_limit");
  if (used.hear >= plan.hear) return err(429, "that's today's listening for this channel", "hear_limit");

  const out = new FormData();
  out.append("file", file, "clip.wav");
  out.append("model", MODEL);
  out.append("response_format", "json");
  out.append("language", String(form.get("language") || "en").slice(0, 5));
  const prompt = form.get("prompt");
  if (prompt) out.append("prompt", String(prompt).slice(0, 800));
  const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST",
    headers: { Authorization: "Bearer " + env.GROQ_API_KEY }, body: out });
  const text = await r.text();
  if (!r.ok) return new Response(text, { status: r.status === 429 ? 503 : r.status, headers: { "content-type": "application/json" } });

  const secs = Math.max(1, Math.round((file.size - 44) / 32000));     // 16 kHz, 16-bit, mono wav
  await count(env, who.login, MODEL, { tin: secs, usd: Math.max(10, secs) * USD_PER_SEC });
  return new Response(text, { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

export const onRequestGet = () => json({ ok: true, model: MODEL });
