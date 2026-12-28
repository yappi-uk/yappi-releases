// POST /api/ai/v1/chat/completions  (Authorization: Bearer <streamer's Twitch token>)
// Yappi AI (YAPD-13 / 27 / 29): the app's chat bot, look-ups and helpers talk to Groq through here,
// so streamers need no AI key or setup. OpenAI-compatible: the app sends the same body it would send to Groq.
// Only Yappi's own models and the web-search tool are allowed. Usage is counted in D1 (see ../../../../_yappiai.js).
// Watch the stream (YAPD-38): a message may carry ONE screenshot (image_url, a jpeg/png data URL). Those calls
// always go to the model that can see, and count as "looks" (model name + "+vision"), not as chat replies.
// Limits per channel a day by plan, plus a money limit per channel and for the whole site (see _yappiai.js).
// The app says what a call is for in x-yappi-job (reply, retry, check, chime...): only "reply" uses up a free AI reply.
import { json } from "../../../../_lib.js";
import { caller, usedToday, full, easy, EASY_MODEL, count, err, PRICES as MODELS, JOBS, FREE_JOBS } from "../../../../_yappiai.js";

const DEFAULT_MODEL = "qwen/qwen3.8-27b";
const VISION_MODEL = "qwen/qwen3.8-27b";       // Groq: takes images (each counts as about 2,048 input tokens)
const SEARCH_USD = 0.005;      // rough cost of one web search, so the spend guard counts it
const KEEP = ["messages", "temperature", "max_tokens", "max_completion_tokens", "reasoning_effort", "reasoning_format",
              "include_reasoning", "tool_choice", "response_format", "top_p", "stop"];
const EASY_LOOK = 480;         // seconds between looks once a Premium channel is past its normal amount
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// a message's content: plain text, or text + at most one screenshot. Returns [content, images]
function content(c, left) {
  if (!Array.isArray(c)) return [String(c ?? "").slice(0, 24000), 0];
  const out = []; let imgs = 0;
  for (const p of c.slice(0, 6)) {
    if (p && p.type === "text") out.push({ type: "text", text: String(p.text ?? "").slice(0, 8000) });
    else if (p && p.type === "image_url" && left - imgs > 0) {
      const url = String((p.image_url && p.image_url.url) || "");
      if (url.length <= 4_000_000 && IMG.test(url)) { out.push({ type: "image_url", image_url: { url } }); imgs++; }
    }
  }
  return [out.length ? out : "", imgs];
}

export async function onRequestPost({ request, env }) {
  if (!env.GROQ_API_KEY) return err(503, "Yappi AI isn't switched on yet", "off");
  const c = await caller(request, env);
  if (c.fail) return c.fail;
  const { who, plan, planName } = c, isFree = planName === "free";
  let job = String(request.headers.get("x-yappi-job") || "");
  if (!JOBS.includes(job)) job = "";

  const b = await request.json().catch(() => null);
  if (!b || !Array.isArray(b.messages) || !b.messages.length) return err(400, "no messages", "bad");
  const body = { model: MODELS[b.model] ? b.model : DEFAULT_MODEL };
  for (const k of KEEP) if (b[k] !== undefined) body[k] = b[k];
  let images = 0;
  body.messages = b.messages.slice(-60).map(m => {
    const [ct, n] = content(m.content, 1 - images); images += n;
    return { role: ["system", "user", "assistant"].includes(m.role) ? m.role : "user", content: ct };
  });
  for (const k of ["max_tokens", "max_completion_tokens"]) if (body[k] !== undefined) body[k] = Math.min(2000, Math.max(1, +body[k] || 1));
  const look = images > 0;
  if (look) body.model = VISION_MODEL;
  const search = !look && Array.isArray(b.tools) && b.tools.some(t => t && t.type === "browser_search");
  if (search) {
    if (!body.model.startsWith("openai/gpt-oss")) body.model = "openai/gpt-oss-120b";
    body.tools = [{ type: "browser_search" }];
  } else delete body.tool_choice;

  const used = await usedToday(env, who.login);
  const stop = full(c, used);
  if (stop) return stop;
  if (isFree && (look || search || !FREE_JOBS.includes(job))) return err(403, "this is part of Yappi Premium", "premium");
  if (isFree && job === "reply" && used.replies >= plan.replies) return err(429, `that's today's ${plan.replies} free AI replies`, "daily_limit");
  if (look && used.looks >= plan.looks) return err(429, `that's today's ${plan.looks} looks at the stream for this channel`, "look_limit");
  if (!look && used.calls >= plan.calls) return err(429, `that's today's ${plan.calls} AI replies for this channel`, "daily_limit");
  if (search && used.searches >= plan.searches) return err(429, "no more web look-ups today", "search_limit");

  const saver = easy(c, used);
  if (saver && look) {                                  // looks need the big model, so there are just fewer of them
    const k = new Request("https://yappi.uk/_cache/look/" + who.login);
    if (await caches.default.match(k)) return err(503, "checking the stream less often for the rest of today", "saver");
    await caches.default.put(k, new Response("1", { headers: { "cache-control": "max-age=" + EASY_LOOK } }));
  } else if (saver && body.model.startsWith("qwen/")) {
    body.model = EASY_MODEL; body.reasoning_effort = "low"; delete body.reasoning_format;
  }

  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST",
    headers: { Authorization: "Bearer " + env.GROQ_API_KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) return new Response(text, { status: r.status === 429 ? 503 : r.status, headers: { "content-type": "application/json" } });
  let data = {};
  try { data = JSON.parse(text); } catch (e) {}
  const u = data.usage || {}, price = MODELS[body.model];
  const tin = u.prompt_tokens || 0, tout = u.completion_tokens || 0;
  const usd = (tin * price[0] + tout * price[1]) / 1e6 + (search ? SEARCH_USD : 0);
  await count(env, who.login, body.model + (look ? "+vision" : job ? "+" + job : ""), { searches: search ? 1 : 0, tin, tout, usd });
  return new Response(text, { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", ...(saver ? { "x-yappi-saver": "1" } : {}),
    ...(isFree ? { "x-yappi-replies": String(Math.max(0, plan.replies - used.replies - (job === "reply" ? 1 : 0))) + "/" + plan.replies } : {}),
    "x-yappi-left": String(look ? plan.looks - used.looks - 1 : plan.calls - used.calls - 1) } });
}
