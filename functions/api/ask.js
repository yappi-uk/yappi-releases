// POST /api/ask  (header Authorization: OAuth <twitch user token>)
// "Ask Yappi" in the app, with no AI setup: yappi.uk asks Yappi's own AI (Groq) for approved channels.
// Body: { text, settings, pages } -- the question plus the related setting names and values (never keys or logins).
// The instructions live here, not in the app, so this can only be used for Ask Yappi.
// Limits: DAILY questions a day per streamer, and the whole site stops at SITE_DAILY a day (a spending guard).
import { json, getTester, owners, fromYappi } from "../_lib.js";
import { countSite } from "../_yappiai.js";

const DAILY = 30, SITE_DAILY = 3000;
const MODELS = ["openai/gpt-oss-20b", "openai/gpt-oss-120b"];    // small and cheap first; the bigger one if it is busy

const SYSTEM = `You set up Yappi, a Twitch bot app, for a streamer. They tell you what they want in plain English.
You get a list of settings: key | what it does | page | type | current value | allowed values.
Reply with ONLY JSON, no other text:
{"reply": "<one or two short, friendly sentences saying what you did or what they should do>",
 "set": {"<key>": <new value>, ...},
 "commands": [{"name": "<command without !>", "text": "<what the bot says>"}],
 "go": "<page id to open, or empty>"}
Rules:
- Only use keys from the list. Never invent keys. Use the right type: true/false, a number, one of the allowed values,
  words for a "text" setting (keep any {name}-style tags the current value uses), or a colour like "#ff5caa" for a "color" setting.
- Change only what they asked for. If nothing needs changing (a question), leave "set" empty and explain, and point to the page in "go".
- You can change any setting in the list, including messages the bot says and colours. If they want something the settings can't do
  (like uploading a file, connecting an account or a password), set "go" to the page where they can do it and tell them what to press.
- To make or change a chat command (like "make a !discord command"), add it to "commands". In the text you can use
  {name} (who typed it), {touser} (who they tagged), {game}, {random 1-6}, {pick a|b|c}. Leave "commands" empty otherwise.
- You don't know their links. If a command needs one (discord, socials, youtube) and they didn't give it, don't make the command:
  tell them to write it again with the link, like "make a !discord command that says join us: <link>". Never fill it with text from another setting.
- If something isn't working, don't ask a question back. Look at the current values, say the 2 or 3 most likely fixes in short sentences, and set "go".
- You can't see earlier messages. If it isn't clear what they mean, change nothing and tell them what to add when they ask again.
- Plain simple words. No jargon. You are Yappi; never say you are an AI model.`;

export async function onRequestPost({ request, env }) {
  const token = (request.headers.get("authorization") || "").replace(/^(OAuth|Bearer)\s+/i, "").trim();
  if (!token) return json({ ok: false, why: "login", text: "not logged in" }, 401);
  if (!env.GROQ_API_KEY) return json({ ok: false, why: "off", text: "Ask Yappi isn't switched on yet" }, 503);
  const v = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + token } });
  if (!v.ok) return json({ ok: false, why: "login", text: "Twitch login expired" }, 401);
  const vd = await v.json();
  if (!(await fromYappi(env, vd))) return json({ ok: false, why: "login", text: "Connect Twitch again from Yappi" }, 401);
  const login = String(vd.login || "").toLowerCase();
  const rec = login ? await getTester(env, login) : null;
  if (!owners(env).includes(login) && (!rec || rec.status !== "approved")) return json({ ok: false, why: "tester", text: "not approved yet" }, 403);

  const b = await request.json().catch(() => ({}));
  const text = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (!text) return json({ ok: false, why: "empty", text: "nothing asked" }, 400);

  const day = new Date().toISOString().slice(0, 10), mine = `ask:${login}:${day}`, all = `ask:all:${day}`;
  const used = parseInt((await env.TESTERS.get(mine)) || "0", 10), total = parseInt((await env.TESTERS.get(all)) || "0", 10);
  if (used >= DAILY) return json({ ok: false, why: "limit", text: `that's your ${DAILY} questions for today` }, 429);
  if (total >= SITE_DAILY) return json({ ok: false, why: "busy", text: "Ask Yappi is very busy today" }, 429);

  const user = `Pages: ${String(b.pages || "").slice(0, 3000)}\n\nSettings:\n${String(b.settings || "").slice(0, 9000)}\n\nThe streamer says: ${text}`;
  let out = "", lastErr = "";
  for (const model of MODELS) {
    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST",
        headers: { Authorization: "Bearer " + env.GROQ_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ model, temperature: 0, max_tokens: 1200, reasoning_effort: "low", include_reasoning: false, response_format: { type: "json_object" },
          messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }] }) });
      if (!r.ok) { lastErr = "AI " + r.status; continue; }
      const d = await r.json();
      out = (d.choices || [{}])[0].message?.content || "";
      await countSite(env, login, model, "ask", d.usage);
      if (out) break;
    } catch (e) { lastErr = String(e).slice(0, 80); }
  }
  if (!out) return json({ ok: false, why: "ai", text: "Yappi's AI is busy, try again in a minute" + (lastErr ? ` (${lastErr})` : "") }, 502);
  await env.TESTERS.put(mine, String(used + 1), { expirationTtl: 2 * 86400 });
  await env.TESTERS.put(all, String(total + 1), { expirationTtl: 2 * 86400 });
  return json({ ok: true, out, left: DAILY - used - 1 });
}
