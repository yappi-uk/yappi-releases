// Yappi's Discord helper: drafts replies to new #help, #bug-reports and #feature-ideas posts.
// A mod approves each draft (Post / Edit / Skip) before Yappi replies in the thread.
// Vars: GROQ_API_KEY (secret), SUPPORT_FORUMS = "id,id,id", DRAFT_CHANNEL_ID, GUILD_ID, DISCORD_BOT_TOKEN.
import { CORE, SECTIONS, webAsked } from "./_knowledge.js";
import { countSite } from "./_yappiai.js";
import { staffTick, channelByName, withPing } from "./_staff.js";

const API = "https://discord.com/api/v10";
const MODEL = "openai/gpt-oss-120b";   // Groq shut down llama-3.3-70b-versatile in Aug 2026

const PERSONA = `You are Yappi, the friendly helper in the Yappi Discord server. Yappi is a Windows app for Twitch streamers.
You reply to posts in the help, bug report and feature idea forums.
Rules:
- You are Yappi. Never say you are an AI model, a language model, Claude, Llama, Groq or anything else. If asked, you're "Yappi's helper".
- Short, warm and plain. 2 to 6 short sentences or a few bullet points. Simple words, no jargon. One emoji at most.
- Only use the facts given to you about Yappi. If you don't know, say a mod will take a look. Never invent menus, buttons or features.
- Bug reports: thank them, give a fix if the facts have one, otherwise ask for what's missing (their Yappi version from the bottom of the left menu, what they did, what happened, a screenshot) and say the team will look into it.
- Feature ideas: thank them, say what Yappi already does that's close (if anything), and that the team reads every idea.
- Questions about the web version, a browser, the dashboard or a Mac: give the real steps and link https://yappi.uk/webguide, never the Windows app guide.
- Never promise dates or that something will be added.
Reply with ONLY JSON: {"reply": "<your message>", "confident": true or false, "kind": "help" | "bug" | "idea"}`;

const bot = env => ({ Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" });

function pickSections(text) {
  const WEB = webAsked(text); const words = new Set((text.toLowerCase().match(/[a-z0-9]{4,}/g) || []));
  return SECTIONS.map(s => {
    const hay = (s.title + " " + s.text).toLowerCase();
    let n = 0; for (const w of words) if (hay.includes(w)) n++;
    if (WEB && s.title === "Yappi on the web") n += 1000; return [n, s];
  }).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(x => x[0] > 0).map(x => `## ${x[1].title}\n${x[1].text}`).join("\n\n");
}

export async function draftReply(env, title, body) {
  const facts = CORE + "\n\n" + pickSections(title + " " + body);
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.GROQ_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL, temperature: 0.3, max_tokens: 1100, reasoning_effort: "low", include_reasoning: false, response_format: { type: "json_object" },
      messages: [{ role: "system", content: PERSONA + "\n\nFacts about Yappi:\n" + facts },
                 { role: "user", content: `Post title: ${title}\n\nPost:\n${body.slice(0, 3000)}` }],
    }),
  });
  if (!r.ok) throw new Error("AI " + r.status + " " + (await r.text()).slice(0, 200));
  const d = await r.json();
  await countSite(env, "(discord bot)", MODEL, "discord", d.usage);
  const out = JSON.parse(d.choices[0].message.content || "{}");
  return { reply: String(out.reply || "").replace(/\b(claude|llama|groq|language model)\b/gi, "Yappi").slice(0, 1900),
           confident: !!out.confident, kind: out.kind || "help" };
}

export function draftButtons(threadId) {
  return [{ type: 1, components: [
    { type: 2, style: 3, label: "Post", custom_id: "sup_post:" + threadId },
    { type: 2, style: 1, label: "Edit and post", custom_id: "sup_edit:" + threadId },
    { type: 2, style: 2, label: "Skip", custom_id: "sup_skip:" + threadId },
  ] }];
}

// called every few minutes: find new forum posts and draft a reply for each
export async function tick(env) {
  const staff = await staffTick(env).catch(e => ({ error: String(e) }));      // log reader, unanswered #help, morning summary
  // the forums and the drafts channel: from the settings if set, else found by name
  let forums = String(env.SUPPORT_FORUMS || "").split(",").map(x => x.trim()).filter(Boolean);
  if (!forums.length) forums = (await Promise.all(["help", "bug-reports", "feature-ideas"].map(n => channelByName(env, n)))).map(c => c && c.id).filter(Boolean);
  if (!env.DRAFT_CHANNEL_ID) { const d = await channelByName(env, "ai-drafts"); if (d) env = { ...env, DRAFT_CHANNEL_ID: d.id }; }
  if (forums.length < 3 || !env.DRAFT_CHANNEL_ID || !env.GROQ_API_KEY) return { ok: false, why: "not set up", staff };
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/threads/active`, { headers: bot(env) });
  if (!r.ok) return { ok: false, why: "threads " + r.status };
  const { threads = [] } = await r.json();
  const fresh = threads.filter(t => forums.includes(t.parent_id) && Date.now() - Date.parse(t.thread_metadata.create_timestamp || 0) < 2 * 864e5);
  let made = 0;
  for (const t of fresh) {
    if (made >= 4) break;                                   // a few per run keeps us well inside the free AI limits
    if (await env.TESTERS.get("sup:" + t.id)) continue;
    await env.TESTERS.put("sup:" + t.id, JSON.stringify({ status: "working" }), { expirationTtl: 60 * 60 * 24 * 30 });
    try {
      const m = await (await fetch(`${API}/channels/${t.id}/messages/${t.id}`, { headers: bot(env) })).json();   // the post itself
      const body = [m.content || "", ...(m.embeds || []).map(e => [e.title, e.description, ...(e.fields || []).map(f => f.name + ": " + f.value)].filter(Boolean).join("\n"))].join("\n").trim();
      const d = await draftReply(env, t.name, body || "(no text)");
      const forumName = { [forums[0]]: "help", [forums[1]]: "bug", [forums[2]]: "idea" }[t.parent_id] || d.kind;
      const msg = await (await fetch(`${API}/channels/${env.DRAFT_CHANNEL_ID}/messages`, { method: "POST", headers: bot(env), body: JSON.stringify(await withPing(env, {
        embeds: [
          { title: "📝 " + t.name.slice(0, 200), url: `https://discord.com/channels/${env.GUILD_ID}/${t.id}`, color: 0x8b5cf6,
            description: (body || "(no text)").slice(0, 900), footer: { text: { help: "#help", bug: "#bug-reports", idea: "#feature-ideas" }[forumName] || "forum" } },
          { title: d.confident ? "🤖 Yappi's draft reply" : "🤖 Yappi's draft reply (not sure, check it)", color: d.confident ? 0x22c55e : 0xf5b83d,
            description: d.reply || "(no draft)" },
        ],
        components: draftButtons(t.id), content: "new reply to check 📝",
      })) })).json();
      await env.TESTERS.put("sup:" + t.id, JSON.stringify({ status: "drafted", reply: d.reply, draft: msg.id }), { expirationTtl: 60 * 60 * 24 * 30 });
      made++;
    } catch (e) {
      await env.TESTERS.put("sup:" + t.id, JSON.stringify({ status: "error", why: String(e).slice(0, 200) }), { expirationTtl: 60 * 60 * 6 });
    }
  }
  return { ok: true, checked: fresh.length, drafted: made, staff };
}

export async function postReply(env, threadId, text) {
  const r = await fetch(`${API}/channels/${threadId}/messages`, { method: "POST", headers: bot(env),
    body: JSON.stringify({ content: text.slice(0, 2000), allowed_mentions: { parse: [] } }) });
  return r.ok;
}
