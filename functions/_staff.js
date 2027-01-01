// Yappi bot tools for the team: slash commands, right-click (message) commands and timed jobs.
// Everything a member or mod sees first is private to them ("only you can see this"); posting publicly is always a button press.
// Needs: DISCORD_BOT_TOKEN, GUILD_ID, GROQ_API_KEY. Optional: GITHUB_TOKEN + GITHUB_REPO ("yappi-uk/Yappi") for the dev list.
import { jiraIssue } from "./_lib.js";
import { countSite } from "./_yappiai.js";
import { CORE, SECTIONS, webAsked } from "./_knowledge.js";

export const API = "https://discord.com/api/v10";
const MODEL = "openai/gpt-oss-120b";   // Groq shut down llama-3.3-70b-versatile in Aug 2026
const EPHEMERAL = 64;
const bot = env => ({ Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" });
const plain = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const day = 864e5;

// ---------------------------------------------------------------- the commands Discord shows
// type 1 = slash command, 3 = right-click a message > Apps. default_member_permissions "8192" (Manage Messages) = mods only.
export const COMMANDS = [
  { type: 1, name: "ask", description: "Ask Yappi a question about the app (only you see it, unless a mod picks someone to answer)",
    options: [{ type: 3, name: "question", description: "What do you want to know?", required: true, max_length: 500 },
              { type: 6, name: "for", description: "Mods: answer this person in the channel and tag them", required: false }] },
  { type: 3, name: "Ask Yappi" },
  { type: 3, name: "Translate" },
  { type: 3, name: "Answer this", default_member_permissions: "8192" },
  { type: 3, name: "Send to dev list", default_member_permissions: "8192" },
  { type: 3, name: "Read this log", default_member_permissions: "8192" },
  { type: 3, name: "Catch me up", default_member_permissions: "8192" },
  { type: 3, name: "Mark solved", default_member_permissions: "8192" },
  { type: 1, name: "history", description: "Everything about a member: access, notes, warnings", default_member_permissions: "8192",
    options: [{ type: 6, name: "member", description: "Who?", required: true }] },
  { type: 1, name: "note", description: "Add a note about a member that all mods can see", default_member_permissions: "8192",
    options: [{ type: 6, name: "member", description: "Who?", required: true },
              { type: 3, name: "note", description: "The note", required: true, max_length: 500 }] },
  { type: 1, name: "warn", description: "Draft a polite warning for a member (you check it before it's sent)", default_member_permissions: "8192",
    options: [{ type: 6, name: "member", description: "Who?", required: true },
              { type: 3, name: "reason", description: "What did they do?", required: true, max_length: 300 }] },
  { type: 1, name: "mystats", description: "Your Yappi stats: bugs reported and fixed, ideas posted (only you see it)" },
  { type: 1, name: "status", description: "Is Yappi working right now? Website, updates and AI" },
  { type: 1, name: "known", description: "Add a bug to the Known issues post, or take it off", default_member_permissions: "8192",
    options: [{ type: 7, name: "post", description: "The bug post", required: true, channel_types: [11] },
              { type: 5, name: "remove", description: "Take it off the list (fixed or not a bug)", required: false }] },
  { type: 1, name: "post", description: "Post something as Yappi, e.g. someone's idea from a DM (you write it in a box next)", default_member_permissions: "8192",
    options: [{ type: 7, name: "channel", description: "Where (a forum makes a new post)", required: true, channel_types: [0, 5, 15] },
              { type: 3, name: "title", description: "The post's title (needed for a forum)", required: false, max_length: 100 }] },
  { type: 3, name: "Reply as Yappi", default_member_permissions: "8" },
  { type: 1, name: "say", description: "Owner only: make Yappi say something or post a GIF here", default_member_permissions: "8",
    options: [{ type: 3, name: "message", description: "What Yappi says", required: false, max_length: 1800 },
              { type: 3, name: "gif", description: "A GIF: search words (like 'happy dance') or a link", required: false, max_length: 300 }] },
  { type: 1, name: "announce", description: "Turn bullet points into a finished announcement (you check it first)", default_member_permissions: "8192",
    options: [{ type: 3, name: "points", description: "What to announce, short notes are fine", required: true, max_length: 1500 }] },
];

export async function registerCommands(env) {
  const me = await (await fetch(`${API}/oauth2/applications/@me`, { headers: bot(env) })).json();
  if (!me.id) return { ok: false, why: "couldn't read the bot's app" };
  const r = await fetch(`${API}/applications/${me.id}/guilds/${env.GUILD_ID}/commands`, { method: "PUT", headers: bot(env), body: JSON.stringify(COMMANDS) });
  return { ok: r.ok, status: r.status, count: r.ok ? (await r.json()).length : 0, why: r.ok ? "" : (await r.text()).slice(0, 300) };
}

// ---------------------------------------------------------------- AI
export async function ai(env, system, user, { json = false, max = 500 } = {}) {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST", headers: { Authorization: "Bearer " + env.GROQ_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, temperature: 0.3, max_tokens: max + 600, reasoning_effort: "low", include_reasoning: false, ...(json ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "system", content: system }, { role: "user", content: String(user).slice(0, 12000) }] }),
  });
  if (!r.ok) throw new Error("AI " + r.status + " " + (await r.text()).slice(0, 200));
  const d = await r.json(), out = d.choices[0].message.content || "";
  await countSite(env, "(discord bot)", MODEL, "discord", d.usage);
  return json ? JSON.parse(out || "{}") : out.replace(/\b(claude|llama|groq|language model)\b/gi, "Yappi").trim();
}

function facts(text) {
  const WEB = webAsked(text); const words = new Set((String(text).toLowerCase().match(/[a-z0-9]{4,}/g) || []));
  const extra = SECTIONS.map(s => { const hay = (s.title + " " + s.text).toLowerCase(); let n = 0; for (const w of words) if (hay.includes(w)) n++; if (WEB && s.title === "Yappi on the web") n += 1000; return [n, s]; })
    .sort((a, b) => b[0] - a[0]).slice(0, 3).filter(x => x[0] > 0).map(x => `## ${x[1].title}\n${x[1].text}`).join("\n\n");
  return CORE + "\n\n" + extra;
}

const VOICE = `You are Yappi's helper in the Yappi Discord. Never say you are an AI model, Claude, Llama or Groq. Plain, warm, short: 2 to 6 short sentences or a few bullets, simple words, one emoji at most. Only use the facts given. If they don't cover it, say a mod will take a look. Never invent menus, buttons or features, never promise dates.`;

const GUIDE = "Guide pages (link the one that fits at the end, as a plain link): getting started https://yappi.uk/guide#start, "
  + "OBS https://yappi.uk/guide#obs, features https://yappi.uk/guide#features, stream editor https://yappi.uk/guide#editor, "
  + "alerts, goals and donations https://yappi.uk/guide#alerts, music and song requests https://yappi.uk/guide#music, "
  + "the chat bot and commands https://yappi.uk/guide#bot, viewers https://yappi.uk/guide#viewers, safety and filters "
  + "https://yappi.uk/guide#safety, Stream Deck https://yappi.uk/guide#deck, updates https://yappi.uk/guide#updates, "
  + "problems https://yappi.uk/guide#help. Those are all for the Windows app. For ANY question about the web version, a browser, the dashboard (yappi.uk/dash) or a Mac, link only the web guide instead: setting up https://yappi.uk/webguide, adding it to OBS https://yappi.uk/webguide#obs, alerts https://yappi.uk/webguide#alerts, moving and styling https://yappi.uk/webguide#place, music https://yappi.uk/webguide#music, commands https://yappi.uk/webguide#commands, mods https://yappi.uk/webguide#mods, problems https://yappi.uk/webguide#help. When someone asks how to set it up, give the real numbered steps (one line each), not just a link. For the Windows app only, also say they can ask Ask Yappi in the app (bottom right) to set it up for them when it's a setting.";

export async function answer(env, question, { forSomeone = false } = {}) {
  logQuestion(env, question).catch(() => {});
  const learned = await learnedFaq(env);
  const faq = learned.length ? "\n\n## Approved answers (from the mods)\n" + learned.map(f => `Q: ${f.q}\nA: ${f.a}`).join("\n\n") : "";
  const who = forSomeone ? "\nYou're answering a member's question in the channel. Their tag is added in front of your answer for you, "
    + "so never write a tag, @ or their name yourself and don't start with a greeting. Talk to them directly, "
    + "give the exact place in the app (like Settings › Switch from another bot) and short steps." : "";
  let text = await ai(env, VOICE + who + "\n" + GUIDE + "\n\nFacts about Yappi:\n" + facts(question) + faq, "Question:\n" + question);
  // never a made-up tag like <@you> or @user (real tags are added by the code, not the AI)
  text = String(text || "").replace(/<@!?[^>\d][^>]*>|<@!?>/g, "").replace(/(^|\s)@(you|user|username|them|member)\b/gi, "$1");
  if (forSomeone) text = text.replace(/^\s*(hey|hi|hello|yo)\b[\s!,.]*/i, "");
  return text.replace(/[ \t]{2,}/g, " ").trim();
}

// ---------------------------------------------------------------- FAQ builder (Discord only: never the website)
// the server owner (Ray), or OWNER_ID if set
async function ownerId(env) {
  if (env.OWNER_ID) return env.OWNER_ID;
  let id = await env.TESTERS.get("staff:owner");
  if (!id) {
    const r = await fetch(`${API}/guilds/${env.GUILD_ID}`, { headers: bot(env) });
    id = r.ok ? (await r.json()).owner_id : "";
    if (id) await env.TESTERS.put("staff:owner", id, { expirationTtl: 86400 });
  }
  return id;
}
export const learnedFaq = async env => JSON.parse((await env.TESTERS.get("faq:learned")) || "[]");
async function logQuestion(env, q) {
  q = String(q || "").trim().slice(0, 300);
  if (q.length > 8) await env.TESTERS.put("q:" + Date.now() + Math.random().toString(36).slice(2, 6), q, { expirationTtl: 30 * 86400 });
}
export async function removeFaq(env, n) {
  const list = await learnedFaq(env);
  list.splice(Number(n), 1);
  await env.TESTERS.put("faq:learned", JSON.stringify(list));
  return list;
}
// once a day: find questions asked 3+ times in 30 days and suggest one FAQ entry each in #ai-drafts
async function faqJob(env) {
  const today = new Date().toISOString().slice(0, 10);
  if (await env.TESTERS.get("faqjob:" + today)) return 0;
  await env.TESTERS.put("faqjob:" + today, "1", { expirationTtl: 3 * 86400 });
  const drafts = await channelByName(env, "ai-drafts");
  if (!drafts) return 0;
  const qs = [];
  let cursor;
  do { const page = await env.TESTERS.list({ prefix: "q:", cursor });
       for (const k of page.keys) { const v = await env.TESTERS.get(k.name); if (v) qs.push(v); if (qs.length >= 200) break; }
       cursor = page.list_complete || qs.length >= 200 ? null : page.cursor; } while (cursor);
  const help = await channelByName(env, "help");
  if (help) for (const t of (await activeThreads(env, help.id)).slice(0, 50)) qs.push(t.name);
  if (qs.length < 3) return 0;
  const have = (await learnedFaq(env)).map(f => f.q), skipped = JSON.parse((await env.TESTERS.get("faq:skipped")) || "[]");
  const d = await ai(env, `You find questions people keep asking about Yappi. Group questions that mean the same thing.
Only include a group asked 3 or more times. Leave out anything already covered by the "already have" or "skipped" lists.
Reply with ONLY JSON: {"groups":[{"question":"<one clear question>","count":<times asked>}]}. At most 3 groups.`,
    `Questions:\n${qs.map(q => "- " + q.replace(/\n/g, " ")).join("\n")}\n\nAlready have:\n${have.join("\n") || "none"}\n\nSkipped:\n${skipped.join("\n") || "none"}`,
    { json: true, max: 400 }).catch(() => ({ groups: [] }));
  let n = 0;
  for (const g of (d.groups || []).filter(g => g.count >= 3).slice(0, 3)) {
    const a = await ai(env, VOICE + "\n\nFacts about Yappi:\n" + facts(g.question), "Question:\n" + g.question).catch(() => "");
    if (!a) continue;
    const id = String(Date.now() + n);
    await env.TESTERS.put("faqdraft:" + id, JSON.stringify({ q: g.question, a }), { expirationTtl: 14 * 86400 });
    const own = await ownerId(env);
    await say(env, drafts.id, { ...(own ? { content: `<@${own}> FAQ idea for you 📚`, allowed_mentions: { users: [own] } } : {}), embeds: [{ title: "📚 FAQ idea: asked " + g.count + " times", color: 0x0ea5e9,
      fields: [{ name: "Question", value: g.question.slice(0, 1000) }, { name: "Answer", value: a.slice(0, 1000) }],
      footer: { text: "Only the server owner can press these. Add = Yappi uses this answer in Discord. Nothing goes on the website." } }],
      components: [{ type: 1, components: [{ type: 2, style: 3, label: "Add", custom_id: "faq_add:" + id },
                                           { type: 2, style: 1, label: "Edit answer", custom_id: "faq_edit:" + id },
                                           { type: 2, style: 2, label: "Skip", custom_id: "faq_skip:" + id }] }] });
    n++;
  }
  return n;
}

// ---------------------------------------------------------------- Discord helpers
export async function channels(env) {
  const cached = await env.TESTERS.get("staff:channels");
  if (cached) return JSON.parse(cached);
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/channels`, { headers: bot(env) });
  const list = r.ok ? (await r.json()).map(c => ({ id: c.id, name: c.name, type: c.type, tags: c.available_tags || [] })) : [];
  if (list.length) await env.TESTERS.put("staff:channels", JSON.stringify(list), { expirationTtl: 1800 });
  return list;
}
export async function channelByName(env, name) {
  const want = plain(name), list = await channels(env);
  return list.find(c => plain(c.name) === want) || list.find(c => plain(c.name).endsWith(want)) || null;
}
async function roleIds(env, names) {
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/roles`, { headers: bot(env) });
  const want = names.map(plain);
  return r.ok ? (await r.json()).filter(x => want.includes(plain(x.name))).map(x => x.id) : [];
}
export const staffRoleIds = env => roleIds(env, ["mod", "moderator", "moderators", "admin", "admins", "administrator", "adminstrator", "adminastrator"]);

// A message for #ai-drafts that pings the Mod and Admin roles, so someone checks it.
export async function withPing(env, body) {
  const ids = await staffRoleIds(env).catch(() => []);
  if (!Array.isArray(ids) || !ids.length) return body;
  return { ...body, content: (ids.map(id => `<@&${id}>`).join(" ") + " " + (body.content || "new draft to check 👀")).slice(0, 2000), allowed_mentions: { roles: ids } };
}
export async function say(env, channelId, body) {
  const r = await fetch(`${API}/channels/${channelId}/messages`, { method: "POST", headers: bot(env),
    body: JSON.stringify({ allowed_mentions: { parse: [] }, ...body }) });
  return r.ok ? r.json() : null;
}
async function messages(env, channelId, limit = 50) {
  const r = await fetch(`${API}/channels/${channelId}/messages?limit=${limit}`, { headers: bot(env) });
  return r.ok ? (await r.json()).reverse() : [];
}
const textOf = m => [m.content || "", ...(m.embeds || []).map(e => [e.title, e.description, ...(e.fields || []).map(f => f.name + ": " + f.value)].filter(Boolean).join("\n"))].join("\n").trim();
async function attachmentText(m) {
  const a = (m.attachments || []).find(x => /\.(txt|log|json)$/i.test(x.filename || "") || /^text\//.test(x.content_type || ""));
  if (!a || a.size > 2_000_000) return "";
  const r = await fetch(a.url);
  return r.ok ? (await r.text()) : "";
}

// ---------------------------------------------------------------- the log reader
const LOG_SYSTEM = `You read an activity log from the Yappi app (a Windows Twitch bot app) for the developer.
Reply with ONLY JSON: {"summary":"<2 short sentences: what went wrong, most likely cause>","version":"<Yappi version or ''>","area":"<the part of the app, e.g. alerts, OBS overlay, chat bot, AI, music, login, update>","fix":"<one line: what to try or check>","serious":true|false}.
Look at the errors and the last minutes before the report. If nothing looks wrong, say so.`;
export async function readLog(env, text, note = "") {
  const tail = text.length > 9000 ? text.slice(0, 2500) + "\n...\n" + text.slice(-6500) : text;
  return ai(env, LOG_SYSTEM, (note ? "Their message: " + note + "\n\n" : "") + "Log:\n" + tail, { json: true, max: 300 });
}
const logEmbed = (d, title = "🔎 Log summary") => ({ title, color: d.serious ? 0xef4444 : 0x8b5cf6,
  description: String(d.summary || "").slice(0, 1500),
  fields: [d.version && { name: "Version", value: String(d.version).slice(0, 50), inline: true },
           d.area && { name: "Area", value: String(d.area).slice(0, 50), inline: true },
           d.fix && { name: "Try", value: String(d.fix).slice(0, 500) }].filter(Boolean) });

// ---------------------------------------------------------------- QA write-up for Jira tickets (Mav's templates)
const QA_RULES = `Rules: use only facts in the report. Never invent steps, versions, platforms or behaviour; write "Not given" when something is missing. ` +
  `One action per step, plain verbs (Click, Open, Enter, Observe). Quote exact UI text in double quotes. Expected and actual results must be specific, never "works correctly". ` +
  `Keep the title under 100 characters. Never include tokens, passwords or keys.`;
async function qaTicket(env, item) {
  if (!env.GROQ_API_KEY) return null;
  const text = `${item.title}\n\n${item.body}`;
  if (item.kind === "idea") {
    const d = await ai(env, `You turn a Yappi app idea (Yappi is a desktop app that helps streamers set up and go live) into a Jira Story. ${QA_RULES} ` +
      `Title format: "Add [feature] to [area]". Reply with ONLY JSON: {"title":"","summary":"","user_story":"As a streamer, I want ..., so that ...","scope_in":[""],"scope_out":[""],"acceptance":["Given ..., when ..., then ..."],"questions":[""]}`,
      text, { json: true, max: 700 });
    return { title: d.title, sections: [
      { title: "Summary", items: [d.summary] }, { title: "User story", items: [d.user_story] },
      { title: "Scope", items: [].concat((d.scope_in || []).map(x => "In scope: " + x), (d.scope_out || []).map(x => "Out of scope: " + x)) },
      { title: "Acceptance criteria", items: d.acceptance, numbered: true },
      { title: "Assumptions to confirm", items: d.questions, numbered: true }] };
  }
  const d = await ai(env, `You turn a Yappi bug report (Yappi is a desktop app that helps streamers set up and go live) into a Jira Bug. ${QA_RULES} ` +
    `Title format: "[Area] - [what is wrong] when [condition]". Reply with ONLY JSON: {"title":"","prerequisite":[""],"steps":[""],"expected":"","actual":"",` +
    `"severity":"Critical|Major|Minor|Trivial","platform":"Twitch|YouTube|Kick|All|Not given","build":"","notes":[""]}`, text, { json: true, max: 700 });
  return { title: d.title, sections: [
    { title: "Pre-requisite", items: d.prerequisite, numbered: true }, { title: "Steps to reproduce", items: d.steps, numbered: true },
    { title: "Expected result", items: [d.expected] }, { title: "Actual result", items: [d.actual] },
    { title: "Details", items: [`Severity: ${d.severity || "Not given"}`, `Streaming platform: ${d.platform || "Not given"}`, `Build / version: ${d.build || "Not given"}`] },
    { title: "Notes", items: d.notes }] };
}

// ---------------------------------------------------------------- the dev list (GitHub issues, or kept on yappi.uk)
export async function devItem(env, { title, body, from, link, kind }) {
  const item = { title: String(title).slice(0, 120), body: String(body).slice(0, 6000), from: from || "", link: link || "", kind: kind || "bug", at: new Date().toISOString() };
  const t = await qaTicket(env, item).catch(() => null);       // written up in Mav's QA layout; the original text stays underneath
  const jira = await jiraIssue(env, { ...item, title: (t && t.title) || item.title, sections: t && t.sections,
                                      labels: [/app/i.test(item.from) ? "from-app" : "from-discord"] });   // a Jira ticket too, so it can be tracked there
  if (jira) { item.jira = jira.key; item.jira_url = jira.url; }
  let url = "";
  if (env.GITHUB_TOKEN && env.GITHUB_REPO) {
    const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, { method: "POST",
      headers: { Authorization: "Bearer " + env.GITHUB_TOKEN, "content-type": "application/json", "user-agent": "yappi-bot", accept: "application/vnd.github+json" },
      body: JSON.stringify({ title: item.title, labels: ["from-discord"],
        body: `${item.body}\n\n---\nFrom ${item.from}${item.link ? ` · [Discord](${item.link})` : ""}` }) }).catch(() => null);
    if (r && r.ok) url = (await r.json()).html_url;
  }
  item.url = url || item.jira_url || "";
  await env.TESTERS.put("dev:" + Date.now(), JSON.stringify(item), { expirationTtl: 180 * 86400 });
  return item;
}
export async function devList(env) {
  const out = [];
  const page = await env.TESTERS.list({ prefix: "dev:" });
  for (const k of page.keys.slice(-200)) { const v = await env.TESTERS.get(k.name); if (v) out.push({ key: k.name, ...JSON.parse(v) }); }
  return out;
}

// ---------------------------------------------------------------- answering a command or button
const ok = (content, extra = {}) => ({ type: 4, data: { flags: EPHEMERAL, content: String(content).slice(0, 2000), allowed_mentions: { parse: [] }, ...extra } });
const later = () => ({ type: 5, data: { flags: EPHEMERAL } });          // "Yappi is thinking…", answered below

async function followUp(env, i, data) {
  await fetch(`${API}/webhooks/${i.application_id}/${i.token}/messages/@original`, { method: "PATCH",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ allowed_mentions: { parse: [] }, ...data, content: String(data.content || "").slice(0, 2000) }) });
}
const msgLink = (i, m) => `https://discord.com/channels/${i.guild_id}/${m.channel_id || i.channel_id}/${m.id}`;
const optionsOf = i => Object.fromEntries((i.data.options || []).map(o => [o.name, o.value]));

// returns [reply, work] : reply goes straight back to Discord, work (if any) runs after it
export function handleCommand(env, i, isMod) {
  const name = i.data.name, who = (i.member && i.member.user) || i.user || {};
  const target = i.data.target_id && i.data.resolved && i.data.resolved.messages ? i.data.resolved.messages[i.data.target_id] : null;
  const o = optionsOf(i);
  const needMod = ["Answer this", "Send to dev list", "Read this log", "Catch me up", "Mark solved", "history", "note", "warn", "announce", "known", "post"];
  if (needMod.includes(name) && !isMod) return [ok("Only mods can use that.")];
  if (!env.GROQ_API_KEY && !["note", "history", "Mark solved", "mystats", "status", "known", "post"].includes(name)) return [ok("Yappi's AI isn't switched on yet.")];

  if (name === "ask" && !o.for && isMod && o.question) {      // "@someone how do I…" typed in the question works too
    const m = String(o.question).match(/<@!?(\d{5,25})>/);
    if (m) { o.for = m[1]; o.question = String(o.question).replace(/<@!?\d{5,25}>/g, " ").replace(/\s+/g, " ").trim(); }
  }
  if (name === "ask" && o.for) {            // a mod answering someone for everyone to see, with them tagged (v0.3.9)
    if (!isMod) return [ok("Only mods can answer for someone else. Leave out *for* to ask for yourself.")];
    const uid = String(o.for);
    return [{ type: 5 }, async () => {
      let text = await answer(env, o.question, { forSomeone: true }).catch(() => "");
      if (!text) text = "Sorry, I couldn't answer that right now. A mod will help you shortly 💜";
      await followUp(env, i, { content: `<@${uid}> ${text}`, allowed_mentions: { users: [uid] } });
    }];
  }
  if (name === "ask" || name === "Ask Yappi") {
    const q = name === "ask" ? o.question : textOf(target || {});
    return [later(), async () => followUp(env, i, { content: await answer(env, q).catch(() => "Sorry, I couldn't answer right now. Try again in a minute, or ask in #help.") })];
  }
  if (name === "Translate") {
    return [later(), async () => followUp(env, i, { content: await ai(env, "Translate the message into English. If it is already English, translate it into Spanish. Reply with only the translation.", textOf(target)).catch(() => "Couldn't translate right now.") })];
  }
  if (name === "Answer this") {
    return [later(), async () => {
      const text = await answer(env, textOf(target), { forSomeone: true }).catch(() => "");
      await env.TESTERS.put("ans:" + target.id, JSON.stringify({ text, channel: target.channel_id }), { expirationTtl: 86400 });
      await followUp(env, i, { content: text ? "**Draft reply** (only you can see this):\n\n" + text : "Couldn't make a draft right now.",
        components: text ? [{ type: 1, components: [
          { type: 2, style: 3, label: "Post as Yappi", custom_id: "ans_post:" + target.id },
          { type: 2, style: 1, label: "Edit and post", custom_id: "ans_edit:" + target.id }] }] : [] });
    }];
  }
  if (name === "Send to dev list") {
    return [later(), async () => {
      const raw = textOf(target), log = await attachmentText(target);
      let title = raw.split("\n")[0].slice(0, 100) || "Report from Discord", summary = "", kind = "bug";
      try {
        const d = await ai(env, `Turn a Discord message about the Yappi app into a developer to-do. Reply with ONLY JSON: {"title":"<short title>","steps":"<what happened and how to repeat it, as short lines>","kind":"bug"|"idea"|"question"}`,
                           raw + (log ? "\n\nLog (end):\n" + log.slice(-4000) : ""), { json: true, max: 400 });
        title = d.title || title; summary = d.steps || ""; kind = d.kind || kind;
      } catch (e) {}
      const author = (target.author && target.author.username) || "someone";
      const item = await devItem(env, { title, body: `${summary}\n\n> ${raw.slice(0, 1500).replace(/\n/g, "\n> ")}${log ? "\n\n(log attached in Discord)" : ""}`,
                                        from: author + " via " + (who.username || "a mod"), link: msgLink(i, target), kind });
      await followUp(env, i, { content: `📝 Added to the dev list: **${item.title}**` + (item.jira ? ` (${item.jira})` : "") + (item.url ? `\n${item.url}` : "\n(kept on yappi.uk)") });
    }];
  }
  if (name === "Read this log") {
    return [later(), async () => {
      const log = await attachmentText(target);
      if (!log) return followUp(env, i, { content: "That message has no .txt or .log file on it." });
      const d = await readLog(env, log, target.content).catch(() => null);
      await followUp(env, i, d ? { content: "", embeds: [logEmbed(d)] } : { content: "Couldn't read that log right now." });
    }];
  }
  if (name === "Catch me up") {
    return [later(), async () => {
      const list = await messages(env, target.channel_id, 80);
      const chat = list.map(m => `${(m.author && m.author.username) || "?"}: ${textOf(m).slice(0, 400)}`).join("\n");
      const s = await ai(env, "Summarise this Discord conversation for a busy moderator: what it's about, what was decided, what still needs a reply. 3 to 6 short bullets.", chat, { max: 400 }).catch(() => "Couldn't summarise right now.");
      await followUp(env, i, { content: "**Catch up** (last " + list.length + " messages):\n" + s });
    }];
  }
  if (name === "Mark solved") {
    return [later(), async () => {
      const r = await fetch(`${API}/channels/${target.channel_id}`, { headers: bot(env) });
      const th = r.ok ? await r.json() : {};
      const parent = (await channels(env)).find(c => c.id === th.parent_id);
      if (!parent || parent.type !== 15) return followUp(env, i, { content: "That only works on a forum post (#help, #bug-reports or #feature-ideas)." });
      const tag = parent.tags.find(t => ["solved", "fixed", "done"].includes(plain(t.name)));
      const tags = [...new Set([...(th.applied_tags || []).filter(t => !parent.tags.some(p => p.id === t && ["waiting", "open"].includes(plain(p.name)))), ...(tag ? [tag.id] : [])])].slice(0, 5);
      await fetch(`${API}/channels/${target.channel_id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ applied_tags: tags }) });
      await say(env, target.channel_id, { content: "✅ Marked as solved. Thanks! If it comes back, just reply here." });
      await fetch(`${API}/channels/${target.channel_id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ archived: true }) });
      await followUp(env, i, { content: "Done: tagged " + (tag ? `**${tag.name}**` : "(no Solved tag found)") + " and closed." });
    }];
  }
  if (name === "mystats") return [later(), async () => followUp(env, i, { content: await myStats(env, who.id) })];
  if (name === "status") return [later(), async () => followUp(env, i, { content: await statusText(env) })];
  if (name === "Reply as Yappi") {          // owner only: right-click a message › Apps › Reply as Yappi
    return [{ type: 9, data: { custom_id: "say_form:" + target.id + ":" + target.channel_id, title: "Reply as Yappi", components: [
      { type: 1, components: [{ type: 4, custom_id: "text", label: "What Yappi says (optional)", style: 2, max_length: 1800, required: false }] },
      { type: 1, components: [{ type: 4, custom_id: "gif", label: "GIF: search words or a link (optional)", style: 1, max_length: 300, required: false }] }] } }];
  }
  if (name === "say") {
    return [later(), async () => {
      if (!(await isOwner(env, i))) return followUp(env, i, { content: "Only the server owner can make Yappi talk." });
      const r = await yappiSays(env, i.channel_id, o.message, o.gif);
      await followUp(env, i, { content: r.ok ? "✅ Yappi said it." : r.why });
    }];
  }
  if (name === "post") {           // a mod writes it in a box; Yappi posts it (a forum gets a new post)
    const ch = (i.data.resolved && i.data.resolved.channels && i.data.resolved.channels[o.channel]) || { id: o.channel, type: 0 };
    if (ch.type === 15 && !o.title) return [ok("A forum post needs a title. Run /post again with one.")];
    return [modalBox("post_form:" + ch.id + ":" + (ch.type === 15 ? "f" : "t"), "Post as Yappi", "What Yappi posts",
      ""), async () => { await env.TESTERS.put("posttitle:" + ch.id + ":" + (who.id || ""), String(o.title || ""), { expirationTtl: 3600 }); }];
  }
  if (name === "known") {
    return [later(), async () => {
      const ch = (i.data.resolved && i.data.resolved.channels && i.data.resolved.channels[o.post]) || { id: o.post, name: "that post" };
      const list = await knownList(env);
      const rest = list.filter(k => k.id !== ch.id);
      if (!o.remove) rest.push({ id: ch.id, title: ch.name, at: new Date().toISOString() });
      await env.TESTERS.put("known:list", JSON.stringify(rest.slice(-25)));
      const where = await refreshKnown(env);
      await followUp(env, i, { content: (o.remove ? "🗑️ Taken off" : "📌 Added to") + " the Known issues post" + (where ? ` (${where})` : "") + "." });
    }];
  }
  if (name === "note") {
    return [later(), async () => {
      const key = "notes:" + o.member, list = JSON.parse((await env.TESTERS.get(key)) || "[]");
      list.push({ at: new Date().toISOString(), by: who.username || "", text: o.note });
      await env.TESTERS.put(key, JSON.stringify(list.slice(-50)));
      await followUp(env, i, { content: `📝 Note saved for <@${o.member}>. Mods see it with /history.` });
    }];
  }
  if (name === "history") {
    return [later(), async () => {
      const notes = JSON.parse((await env.TESTERS.get("notes:" + o.member)) || "[]");
      const warns = JSON.parse((await env.TESTERS.get("warns:" + o.member)) || "[]");
      let tester = null, cursor;
      do {                                               // testers are stored by Twitch name: find the one linked to this Discord id
        const page = await env.TESTERS.list({ prefix: "t:", cursor });
        for (const k of page.keys) { const v = JSON.parse((await env.TESTERS.get(k.name)) || "{}"); if (v.discord === o.member) { tester = v; break; } }
        cursor = tester || page.list_complete ? null : page.cursor;
      } while (cursor);
      const lines = [`**History for <@${o.member}>**`,
        tester ? `🧪 Yappi user: **${tester.login}** (${tester.premium ? "Premium" : "Free"}) · ${tester.status}${tester.version ? ` · on v${tester.version}` : ""}${tester.seen ? ` · last seen ${String(tester.seen).slice(0, 10)}` : ""}`
               : "🧪 Not linked to an application.",
        warns.length ? `⚠️ Warnings (${warns.length}):\n` + warns.slice(-5).map(w => `• ${w.at.slice(0, 10)} by ${w.by}: ${w.text}`).join("\n") : "⚠️ No warnings.",
        notes.length ? `📝 Notes (${notes.length}):\n` + notes.slice(-8).map(n => `• ${n.at.slice(0, 10)} ${n.by}: ${n.text}`).join("\n") : "📝 No notes."];
      await followUp(env, i, { content: lines.join("\n") });
    }];
  }
  if (name === "warn") {
    return [later(), async () => {
      const rules = await rulesText(env);
      const text = await ai(env, "Write a short, calm, friendly warning to a Discord member from the Yappi mod team, pointing to the server rule they broke. 2 or 3 sentences. No threats. Start with their mention placeholder {user}.",
                            `What they did: ${o.reason}\n\nServer rules:\n${rules}`, { max: 200 }).catch(() => "");
      await env.TESTERS.put("warndraft:" + i.id, JSON.stringify({ member: o.member, text, reason: o.reason, channel: i.channel_id }), { expirationTtl: 86400 });
      await followUp(env, i, { content: text ? "**Draft warning** (only you can see this):\n\n" + text.replace("{user}", `<@${o.member}>`) : "Couldn't draft it right now.",
        components: text ? [{ type: 1, components: [
          { type: 2, style: 4, label: "Post here and log it", custom_id: "warn_post:" + i.id },
          { type: 2, style: 2, label: "Just log it", custom_id: "warn_log:" + i.id }] }] : [] });
    }];
  }
  if (name === "announce") {
    return [later(), async () => {
      const text = await ai(env, "Write a Discord announcement for the Yappi community from these notes. Friendly, clear, short paragraphs or bullets, Discord markdown, a few emoji at most. No @everyone.", o.points, { max: 700 }).catch(() => "");
      await env.TESTERS.put("anndraft:" + i.id, JSON.stringify({ text }), { expirationTtl: 86400 });
      await followUp(env, i, { content: text ? "**Draft announcement** (only you can see this):\n\n" + text : "Couldn't draft it right now.",
        components: text ? [{ type: 1, components: [{ type: 2, style: 3, label: "Post in #announcements", custom_id: "ann_post:" + i.id },
                                                    { type: 2, style: 1, label: "Edit and post", custom_id: "ann_edit:" + i.id }] }] : [] });
    }];
  }
  return [ok("Unknown command.")];
}

async function rulesText(env) {
  const ch = await channelByName(env, "rules");
  if (!ch) return "(no rules channel found)";
  return (await messages(env, ch.id, 10)).map(textOf).join("\n").slice(0, 3000);
}

const modalBox = (id, title, label, value) => ({ type: 9, data: { custom_id: id, title, components: [{ type: 1, components: [
  { type: 4, custom_id: "text", label, style: 2, value: String(value || "").slice(0, 3900), max_length: 4000, required: true }] }] } });
// ---------------------------------------------------------------- Yappi talks / replies for the owner (just for fun)
async function isOwner(env, i) {
  const who = (i.member && i.member.user) || i.user || {};
  const owners = String(env.OWNERS || "").split(/[,\s]+/).filter(Boolean);
  return !!who.id && (String(who.id) === String(await ownerId(env)) || owners.includes(String(who.id)));
}
// a GIF from a link, or from search words (needs a free GIPHY_API_KEY in Cloudflare)
async function gifFor(env, q) {
  q = String(q || "").trim();
  if (!q) return { url: "" };
  if (/^https?:\/\//i.test(q)) return { url: q };
  if (!env.GIPHY_API_KEY) return { url: "", why: "GIF search isn't set up yet, paste a GIF link instead (in Discord's GIF picker: right-click a GIF › Copy link)." };
  const r = await fetch(`https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(env.GIPHY_API_KEY)}&q=${encodeURIComponent(q)}&limit=12&rating=pg-13`);
  const list = r.ok ? ((await r.json()).data || []) : [];
  const g = list[Math.floor(Math.random() * Math.min(list.length, 12))];
  const url = g && ((g.images && g.images.original && g.images.original.url) || g.url);
  return url ? { url: url.split("?")[0] } : { url: "", why: `No GIF found for "${q}".` };
}
async function yappiSays(env, channelId, text, gif, replyTo) {
  const g = await gifFor(env, gif);
  if (gif && !g.url) return { ok: false, why: g.why };
  const content = [String(text || "").trim(), g.url].filter(Boolean).join("\n").slice(0, 2000);
  if (!content) return { ok: false, why: "Nothing to say: add a message or a GIF." };
  const body = { content, allowed_mentions: { parse: [], replied_user: true } };
  if (replyTo) body.message_reference = { message_id: replyTo, fail_if_not_exists: false };
  const sent = await say(env, channelId, body);
  return sent ? { ok: true } : { ok: false, why: "Couldn't post there (the bot may not be allowed in that channel)." };
}

const boxText = i => ((((i.data.components || [])[0] || {}).components || [])[0] || {}).value || "";

// buttons and boxes from the commands above. Returns a reply, or null if it isn't one of ours.
export async function handleButton(env, i, isMod) {
  const cid = String((i.data && i.data.custom_id) || ""), [act, ref] = cid.split(":");
  if (!/^(ans_|warn_|ann_|fix_|faq_|idea_|dup_|post_|say_)/.test(act)) return null;
  const who = (i.member && i.member.user) || i.user || {};
  if (!isMod) return ok("Only mods can do that.");
  const done = line => ({ type: 7, data: { content: line, components: [], embeds: [], allowed_mentions: { parse: [] } } });

  if (act === "say_form") {
    if (!(await isOwner(env, i))) return ok("Only the server owner can make Yappi talk.");
    const field = id => { for (const row of i.data.components || []) for (const c of row.components || []) if (c.custom_id === id) return c.value || ""; return ""; };
    const r = await yappiSays(env, cid.split(":")[2] || i.channel_id, field("text"), field("gif"), ref);
    return ok(r.ok ? "✅ Yappi replied." : r.why);
  }
  if (act === "post_form") {
    const kind = cid.split(":")[2], text = boxText(i).slice(0, 2000);
    const title = (await env.TESTERS.get("posttitle:" + ref + ":" + (who.id || ""))) || "From the Yappi team";
    if (kind === "f") {
      const r = await fetch(`${API}/channels/${ref}/threads`, { method: "POST", headers: bot(env),
        body: JSON.stringify({ name: title.slice(0, 100), message: { content: text, allowed_mentions: { parse: [] } } }) });
      const t = r.ok ? await r.json() : null;
      return ok(t ? `✅ Posted as Yappi: <#${t.id}>` : "Couldn't post there (the bot may not be allowed in that forum).");
    }
    const sent = await say(env, ref, { content: text });
    return ok(sent ? `✅ Posted as Yappi in <#${ref}>.` : "Couldn't post there (the bot may not be allowed in that channel).");
  }
  if (act === "ans_post" || act === "ans_editform") {
    const st = JSON.parse((await env.TESTERS.get("ans:" + ref)) || "{}");
    const text = act === "ans_editform" ? boxText(i) : st.text;
    if (!text || !st.channel) return ok("That draft has run out, use Answer this again.");
    const sent = await say(env, st.channel, { content: text.slice(0, 2000), message_reference: { message_id: ref, fail_if_not_exists: false },
                                              allowed_mentions: { parse: [], replied_user: true } });      // the person who asked gets pinged
    return sent ? done("✅ Posted as Yappi.") : ok("Couldn't post there (the bot may not be allowed in that channel).");
  }
  if (act === "ans_edit") {
    const st = JSON.parse((await env.TESTERS.get("ans:" + ref)) || "{}");
    return modalBox("ans_editform:" + ref, "Edit Yappi's reply", "Reply (posted as Yappi)", st.text);
  }
  if (act === "ann_post" || act === "ann_editform") {
    const st = JSON.parse((await env.TESTERS.get("anndraft:" + ref)) || "{}");
    const text = act === "ann_editform" ? boxText(i) : st.text;
    const ch = await channelByName(env, "announcements");
    if (!text || !ch) return ok("Couldn't find the draft or #announcements.");
    const sent = await say(env, ch.id, { content: text.slice(0, 2000) });
    return sent ? done("📣 Posted in #announcements.") : ok("Couldn't post in #announcements.");
  }
  if (act === "ann_edit") {
    const st = JSON.parse((await env.TESTERS.get("anndraft:" + ref)) || "{}");
    return modalBox("ann_editform:" + ref, "Edit the announcement", "Announcement", st.text);
  }
  if (act.startsWith("faq_")) {
    if (String(who.id) !== String(await ownerId(env))) return ok("Only the server owner can add FAQ answers.");
    const st = JSON.parse((await env.TESTERS.get("faqdraft:" + ref)) || "{}");
    if (!st.q) return ok("That FAQ idea has run out.");
    if (act === "faq_edit") return modalBox("faq_editform:" + ref, "Edit the FAQ answer", "Answer", st.a);
    if (act === "faq_skip") {
      const sk = JSON.parse((await env.TESTERS.get("faq:skipped")) || "[]");
      sk.push(st.q); await env.TESTERS.put("faq:skipped", JSON.stringify(sk.slice(-100)));
      await env.TESTERS.delete("faqdraft:" + ref);
      return done("⏭️ FAQ idea skipped by " + (who.username || "a mod") + ": " + st.q.slice(0, 150));
    }
    const a = act === "faq_editform" ? boxText(i) : st.a;
    const list = await learnedFaq(env);
    list.push({ q: st.q, a: a.slice(0, 1500), by: who.username || "", at: new Date().toISOString() });
    await env.TESTERS.put("faq:learned", JSON.stringify(list.slice(-60)));
    await env.TESTERS.delete("faqdraft:" + ref);
    return done("📚 Added to Yappi's answers by " + (who.username || "a mod") + ": " + st.q.slice(0, 150));
  }
  if (act === "dup_skip") return { type: 7, data: { components: [], content: "⏭️ Not a duplicate (" + (who.username || "a mod") + ")", allowed_mentions: { parse: [] } } };
  if (act === "dup_post") {
    const st = JSON.parse((await env.TESTERS.get("dupdraft:" + ref)) || "{}");
    if (!st.text) return ok("That draft has run out.");
    if (!(await say(env, ref, { content: st.text }))) return ok("Couldn't post in that bug post (is it closed?).");
    await env.TESTERS.delete("dupdraft:" + ref);
    return { type: 7, data: { components: [], content: "✅ Posted by " + (who.username || "a mod"), allowed_mentions: { parse: [] } } };
  }
  if (act === "idea_keep") return { type: 7, data: { components: [], content: "🐞 Kept as a bug by " + (who.username || "a mod"), allowed_mentions: { parse: [] } } };
  if (act === "idea_move") {
    const ideas = await channelByName(env, "feature-ideas");
    const th = await (await fetch(`${API}/channels/${ref}`, { headers: bot(env) })).json().catch(() => ({}));
    const first = await starter(env, ref);
    if (!ideas || !th.id || !first) return ok("Couldn't find that post or #feature-ideas.");
    const by = th.owner_id && !(first.author && first.author.bot) ? `<@${th.owner_id}>` : "";   // app posts already say who sent them
    const r = await fetch(`${API}/channels/${ideas.id}/threads`, { method: "POST", headers: bot(env), body: JSON.stringify({
      name: String(th.name || "Idea").slice(0, 95), message: { content: (textOf(first) + (by ? `\n\nIdea from ${by}` : "")).slice(0, 1900), allowed_mentions: { parse: [] } } }) });
    if (!r.ok) return ok("Couldn't make the idea post (" + r.status + ").");
    const moved = await r.json();
    for (const e of ["%F0%9F%91%8D", "%F0%9F%91%8E"]) await fetch(`${API}/channels/${moved.id}/messages/${moved.id}/reactions/${e}/@me`, { method: "PUT", headers: bot(env) });
    await say(env, ref, { content: `➡️ Moved to ${threadLink(env, moved.id)} so people can vote on it. Closing this one.` });
    await fetch(`${API}/channels/${ref}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ archived: true, locked: true }) });
    return { type: 7, data: { components: [], content: `➡️ Moved to #feature-ideas by ${who.username || "a mod"}: ${threadLink(env, moved.id)}`, allowed_mentions: { parse: [] } } };
  }
  if (act === "fix_skip") return { type: 7, data: { components: [], content: "⏭️ Skipped by " + (who.username || "a mod"), allowed_mentions: { parse: [] } } };
  if (act === "fix_post") {
    const st = JSON.parse((await env.TESTERS.get("fix:" + ref)) || "{}");
    if (!st.text) return ok("That draft has run out.");
    const th = await (await fetch(`${API}/channels/${ref}`, { headers: bot(env) })).json().catch(() => ({}));
    const reporter = th.id ? await reporterId(env, th) : null;     // tagged in the post so they get a notification (the bot never DMs)
    const sent = await say(env, ref, reporter ? { content: `<@${reporter}> ` + st.text, allowed_mentions: { users: [reporter] } } : { content: st.text });
    if (!sent) return ok("Couldn't post in that bug post (is it closed?).");
    const bugs = await channelByName(env, "bug-reports"), tag = bugs && bugs.tags.find(t => ["fixed", "solved", "done"].includes(plain(t.name)));
    if (tag) await fetch(`${API}/channels/${ref}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ applied_tags: swapTags(bugs, th.applied_tags, tag.id) }) });
    await askLater(env, ref, reporter, st.version);
    const known = await knownList(env);
    if (known.some(k => k.id === ref)) { await env.TESTERS.put("known:list", JSON.stringify(known.filter(k => k.id !== ref))); await refreshKnown(env); }
    return { type: 7, data: { components: [], content: "✅ Posted and tagged by " + (who.username || "a mod"), allowed_mentions: { parse: [] } } };
  }
  if (act === "warn_post" || act === "warn_log") {
    const st = JSON.parse((await env.TESTERS.get("warndraft:" + ref)) || "{}");
    if (!st.member) return ok("That draft has run out, use /warn again.");
    const key = "warns:" + st.member, list = JSON.parse((await env.TESTERS.get(key)) || "[]");
    list.push({ at: new Date().toISOString(), by: who.username || "", text: st.reason });
    await env.TESTERS.put(key, JSON.stringify(list.slice(-50)));
    if (act === "warn_post") await say(env, st.channel, { content: st.text.replace("{user}", `<@${st.member}>`), allowed_mentions: { users: [st.member] } });
    return done(act === "warn_post" ? "⚠️ Warning posted and logged." : "📝 Warning logged (not posted).");
  }
  return ok("Unknown button.");
}

// ---------------------------------------------------------------- timed jobs (every 5 minutes, from the support timer)
// 1) read each new log in #app-feedback and reply with a summary
async function logJob(env) {
  const ch = await channelByName(env, "app-feedback");
  if (!ch) return 0;
  let n = 0;
  const threads = ch.type === 15 ? await activeThreads(env, ch.id) : [{ id: ch.id }];
  for (const t of threads.slice(0, 15)) {
    for (const m of (await messages(env, t.id, 10))) {
      if (n >= 3 || !(m.attachments || []).length || await env.TESTERS.get("logread:" + m.id)) continue;
      await env.TESTERS.put("logread:" + m.id, "1", { expirationTtl: 30 * 86400 });
      const log = await attachmentText(m);
      if (!log) continue;
      const d = await readLog(env, log, m.content).catch(() => null);
      if (d) { await say(env, t.id, { embeds: [logEmbed(d)], message_reference: { message_id: m.id, fail_if_not_exists: false } }); n++; }
    }
  }
  return n;
}
async function activeThreads(env, parentId) {
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/threads/active`, { headers: bot(env) });
  return r.ok ? ((await r.json()).threads || []).filter(t => !parentId || t.parent_id === parentId) : [];
}

// 2) #help posts with no answer for 6 hours: ping the mods once, in #ai-drafts
async function unansweredJob(env) {
  const help = await channelByName(env, "help"), drafts = await channelByName(env, "ai-drafts");
  if (!help || !drafts) return 0;
  const old = (await activeThreads(env, help.id)).filter(t => Date.now() - Date.parse(t.thread_metadata.create_timestamp || 0) > 6 * 36e5
                                                                && Date.now() - Date.parse(t.thread_metadata.create_timestamp || 0) < 3 * day);
  const lonely = [];
  for (const t of old) {
    if (await env.TESTERS.get("nudged:" + t.id)) continue;
    const msgs = await messages(env, t.id, 20);
    if (msgs.some(m => m.author && m.author.id !== t.owner_id)) continue;     // someone answered
    await env.TESTERS.put("nudged:" + t.id, "1", { expirationTtl: 30 * 86400 });
    lonely.push(t);
  }
  if (!lonely.length) return 0;
  const ping = await staffRoleIds(env);
  await say(env, drafts.id, { content: `${ping.map(id => `<@&${id}>`).join(" ")} ⏰ No reply for 6+ hours in #help:\n` +
    lonely.map(t => `• [${t.name}](https://discord.com/channels/${env.GUILD_ID}/${t.id})`).join("\n"), allowed_mentions: { roles: ping } });
  return lonely.length;
}

// 3) once a day (9am UK): what needs attention
async function dailyJob(env) {
  const now = new Date(), uk = new Date(now.toLocaleString("en-US", { timeZone: "Europe/London" }));
  const today = uk.toISOString().slice(0, 10);
  if (uk.getHours() < 9 || (await env.TESTERS.get("daily:" + today))) return false;
  await env.TESTERS.put("daily:" + today, "1", { expirationTtl: 3 * 86400 });
  const drafts = await channelByName(env, "ai-drafts");
  if (!drafts) return false;
  let pending = 0, cursor;
  do { const page = await env.TESTERS.list({ prefix: "t:", cursor }); pending += page.keys.filter(k => (k.metadata || {}).status === "pending").length;
       cursor = page.list_complete ? null : page.cursor; } while (cursor);
  const count = async name => { const c = await channelByName(env, name); return c ? (await activeThreads(env, c.id)).filter(t => Date.now() - Date.parse(t.thread_metadata.create_timestamp || 0) < day).length : 0; };
  const [help, bugs, ideas] = [await count("help"), await count("bug-reports"), await count("feature-ideas")];
  const dev = (await devList(env)).filter(d => Date.now() - Date.parse(d.at) < day).length;
  await say(env, drafts.id, { embeds: [{ title: "☀️ Good morning: what needs attention", color: 0x8b5cf6, fields: [
    { name: "⏳ Applications waiting", value: String(pending), inline: true },
    { name: "❓ New in #help", value: String(help), inline: true },
    { name: "🐞 New bugs", value: String(bugs), inline: true },
    { name: "💡 New ideas", value: String(ideas), inline: true },
    { name: "📝 Added to the dev list", value: String(dev), inline: true }],
    footer: { text: "Last 24 hours" } }] });
  return true;
}

// Each run does one group of jobs, in turn, to stay under Cloudflare's 50-requests-per-run limit.
// (Every job also has its own clock, so nothing runs twice.) Pass all=true to run everything (tests).
const GROUPS = [
  [["logs", env => env.GROQ_API_KEY ? logJob(env) : 0], ["unanswered", unansweredJob], ["daily", dailyJob]],
  [["newPosts", newPostsJob], ["welcome", welcomeJob]],
  [["checklist", checklistJob], ["faq", env => env.GROQ_API_KEY ? faqJob(env) : 0], ["quiet", quietJob]],
  [["weekly", weeklyJob], ["tidy", tidyJob], ["confirm", confirmJob]],
];
export async function staffTick(env, all = false) {
  if (!env.DISCORD_BOT_TOKEN || !env.GUILD_ID) return { ok: false, why: "bot not set up" };
  const turn = Math.floor(Date.now() / 300000) % GROUPS.length;   // from the clock (runs every 5 min): no save needed
  const out = { turn };
  for (const [k, job] of all ? GROUPS.flat() : GROUPS[turn]) {
    try { out[k] = await job(env); } catch (e) { out[k] = "error " + e; }
  }
  return out;
}

// ---------------------------------------------------------------- "fixed in vX" after an update
// Called by Post to Discord with the release notes. Drafts a reply for each open bug post the update fixes; a mod presses Post.
export async function fixedDrafts(env, version, notes) {
  const bugs = await channelByName(env, "bug-reports"), drafts = await channelByName(env, "ai-drafts");
  if (!bugs || !drafts || !env.GROQ_API_KEY) return { ok: false, why: "not set up" };
  const open = (await activeThreads(env, bugs.id)).slice(0, 40);
  if (!open.length) return { ok: true, matched: 0 };
  const posts = [];
  for (const t of open) { const first = (await messages(env, t.id, 1))[0]; posts.push({ id: t.id, title: t.name, text: first ? textOf(first).slice(0, 300) : "" }); }
  const d = await ai(env, `You match bug reports to the fixes in a Yappi app update. Only match when the fix clearly covers the bug.
Reply with ONLY JSON: {"fixed":[{"id":"<post id>","fix":"<the release note line that fixes it>"}]}`,
    `Update v${version} release notes:\n${String(notes).slice(0, 5000)}\n\nOpen bug posts:\n` + posts.map(p => `${p.id} | ${p.title} | ${p.text}`).join("\n"), { json: true, max: 800 }).catch(() => ({ fixed: [] }));
  let n = 0;
  for (const f of (d.fixed || []).slice(0, 15)) {
    const p = posts.find(x => x.id === f.id);
    if (!p || await env.TESTERS.get("fixed:" + p.id + ":" + version)) continue;
    const text = `This should be fixed in **v${version}** 🎉 (${String(f.fix).slice(0, 200)}). Yappi updates itself, so press Update now when it pops up. Could you check and reply here if it still happens? Thanks for reporting it!`;
    await env.TESTERS.put("fix:" + p.id, JSON.stringify({ text, version, title: p.title }), { expirationTtl: 14 * 86400 });
    await env.TESTERS.put("fixed:" + p.id + ":" + version, "1", { expirationTtl: 90 * 86400 });
    const th = open.find(x => x.id === p.id) || {}, fixedTag = bugs.tags.find(t => plain(t.name) === "fixed");
    if (fixedTag && tagNames(bugs, th).includes("fixcoming"))        // a mod already said a fix is coming: swap the tag now
      await fetch(`${API}/channels/${p.id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ applied_tags: swapTags(bugs, th.applied_tags, fixedTag.id) }) });
    const fixMsg = { embeds: [{ title: "🛠️ Fixed in v" + version + "? " + p.title.slice(0, 180), url: `https://discord.com/channels/${env.GUILD_ID}/${p.id}`, color: 0x22c55e, description: text }],
      components: [{ type: 1, components: [{ type: 2, style: 3, label: "Post and tag Fixed", custom_id: "fix_post:" + p.id },
                                           { type: 2, style: 2, label: "Skip", custom_id: "fix_skip:" + p.id }] }] };
    await say(env, drafts.id, n === 0 ? await withPing(env, { ...fixMsg, content: "fixed-in replies to check 🛠️" }) : fixMsg);
    n++;
  }
  return { ok: true, matched: n };
}

// ---------------------------------------------------------------- application pre-check (public Twitch info, no login needed)
export async function twitchFacts(login) {
  const get = async p => { try { const r = await fetch(`https://decapi.me/twitch/${p}/${encodeURIComponent(login)}`, { headers: { "user-agent": "yappi-bot" } });
                                 return r.ok ? (await r.text()).trim() : ""; } catch (e) { return ""; } };
  const [age, followers] = await Promise.all([get("accountage"), get("followcount")]);
  const bad = s => !s || /error|not found|no user|invalid/i.test(s);
  return { age: bad(age) ? "" : age, followers: bad(followers) ? "" : followers };
}

// ================================================================ more helpers for mods, testers and Ray
async function archivedThreads(env, parentId, limit = 50) {
  const r = await fetch(`${API}/channels/${parentId}/threads/archived/public?limit=${limit}`, { headers: bot(env) });
  return r.ok ? ((await r.json()).threads || []) : [];
}
const created = t => Date.parse((t.thread_metadata || {}).create_timestamp || 0) || 0;
async function forumThreads(env, name, days = 30) {
  const ch = await channelByName(env, name);
  if (!ch) return { ch: null, threads: [] };
  const seen = new Set(), all = [];
  for (const t of [...await activeThreads(env, ch.id), ...await archivedThreads(env, ch.id)])
    if (!seen.has(t.id) && Date.now() - created(t) < days * day) { seen.add(t.id); all.push(t); }
  return { ch, threads: all };
}
const tagNames = (ch, t) => (t.applied_tags || []).map(id => (ch.tags.find(x => x.id === id) || {}).name || "").map(plain);
const isDone = (ch, t) => tagNames(ch, t).some(n => ["solved", "fixed", "done"].includes(n));
const threadLink = (env, id) => `https://discord.com/channels/${env.GUILD_ID}/${id}`;
async function starter(env, threadId) {
  const r = await fetch(`${API}/channels/${threadId}/messages/${threadId}`, { headers: bot(env) });
  return r.ok ? r.json() : null;
}

// ---------------------------------------------------------------- new forum posts: auto-tags, duplicate finder, idea votes
async function newPostsJob(env) {
  const out = { tagged: 0, dupes: 0, ideas: 0 };
  const all = await activeThreads(env), drafts = await channelByName(env, "ai-drafts");
  if (!(await env.TESTERS.get("newposts:init"))) {          // first run: posts made before the bot went live are left alone
    for (const t of all) await env.TESTERS.put("seen:" + t.id, "1", { expirationTtl: 14 * 86400 });
    await env.TESTERS.put("newposts:init", new Date().toISOString());
    return { ...out, firstRun: all.length };
  }
  let budget = 3;                                                     // at most 3 new posts per run
  for (const name of ["help", "bug-reports", "feature-ideas"]) {
    const ch = await channelByName(env, name);
    if (!ch) continue;
    for (const t of all.filter(t => t.parent_id === ch.id && Date.now() - created(t) < 2 * day)) {
      if (budget <= 0 || await env.TESTERS.get("seen:" + t.id)) continue;
      budget--;
      await env.TESTERS.put("seen:" + t.id, "1", { expirationTtl: 14 * 86400 });
      const first = await starter(env, t.id), text = (t.name + "\n" + (first ? textOf(first) : "")).slice(0, 1200);
      // auto-tags: only when the poster picked none
      const pickable = ch.tags.filter(x => !["solved", "fixed", "done", "waiting", "open", "known", "confirmed"].includes(plain(x.name)));
      if (env.GROQ_API_KEY && !(t.applied_tags || []).length && pickable.length) {
        const d = await ai(env, `Pick the 1 or 2 best tags for this Discord forum post about the Yappi app. Only use these tag names: ${pickable.map(x => x.name).join(", ")}.
Reply with ONLY JSON: {"tags":["<tag name>"]}`, text, { json: true, max: 60 }).catch(() => ({}));
        const ids = (d.tags || []).map(n => (pickable.find(x => plain(x.name) === plain(n)) || {}).id).filter(Boolean).slice(0, 2);
        if (ids.length) { await fetch(`${API}/channels/${t.id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ applied_tags: ids }) }); out.tagged++; }
      }
      // bug posts: is it really an idea? and is it a duplicate?
      if (name === "bug-reports" && env.GROQ_API_KEY) {
        const others = (await forumThreads(env, "bug-reports", 60)).threads.filter(x => x.id !== t.id).slice(0, 60);
        const d = await ai(env, `A post in a bug-report forum for the Yappi streaming app.
1) kind: "bug" if something is broken or not working as it should, "idea" if it asks for something new or a change (a feature request), "question" if it asks how to do something.
2) match: if it is a bug and clearly the same problem as one of the OLD posts, that post's id, else empty.
Reply with ONLY JSON: {"kind":"bug"|"idea"|"question","match":"<old post id or empty>"}`,
          `NEW: ${text}\n\nOLD:\n` + (others.map(x => `${x.id} | ${x.name}`).join("\n") || "none"), { json: true, max: 80 }).catch(() => ({}));
        if (d.kind === "idea") {
          if (drafts) await say(env, drafts.id, await withPing(env, { content: `💡 Looks like an idea, not a bug: [${t.name}](${threadLink(env, t.id)})`,
            components: [{ type: 1, components: [{ type: 2, style: 1, label: "Move to #feature-ideas", custom_id: "idea_move:" + t.id },
                                                 { type: 2, style: 2, label: "It's a bug, leave it", custom_id: "idea_keep:" + t.id }] }] }));
          out.ideasFound = (out.ideasFound || 0) + 1;
        }
        const m = d.kind !== "idea" && others.find(x => x.id === String(d.match || ""));
        {
          if (m) {
            const text = `👋 This looks like the same bug as **${m.name}**: ${threadLink(env, m.id)}\nPlease add your details there too, it helps us fix it faster.`;
            await env.TESTERS.put("dupdraft:" + t.id, JSON.stringify({ text }), { expirationTtl: 14 * 86400 });
            if (drafts) await say(env, drafts.id, await withPing(env, { content: `🔁 Possible duplicate: [${t.name}](${threadLink(env, t.id)}) ↔ [${m.name}](${threadLink(env, m.id)})`,
              components: [{ type: 1, components: [{ type: 2, style: 1, label: "Post this in the new post", custom_id: "dup_post:" + t.id },
                                                   { type: 2, style: 2, label: "Not a duplicate", custom_id: "dup_skip:" + t.id }] }] }));
            out.dupes++;
          }
        }
      }
      // idea voting
      if (name === "feature-ideas") {
        for (const e of ["%F0%9F%91%8D", "%F0%9F%91%8E"]) await fetch(`${API}/channels/${t.id}/messages/${t.id}/reactions/${e}/@me`, { method: "PUT", headers: bot(env) });
        out.ideas++;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- tester checklist tally (kept up to date in #ai-drafts)
async function checklistJob(env) {
  const chat = await channelByName(env, "tester-chat"), drafts = await channelByName(env, "ai-drafts");
  if (!chat || !drafts || !env.GROQ_API_KEY) return 0;
  const post = (await messages(env, chat.id, 30)).find(m => ((m.embeds || [])[0] || {}).title && m.embeds[0].title.startsWith("🧪 Tester checklist"));
  if (!post || !post.thread) return 0;
  const replies = (await messages(env, post.id, 100)).filter(m => m.author && !m.author.bot && textOf(m)).reverse();
  const sig = replies.length + ":" + (replies.length ? replies[replies.length - 1].id : "");
  if (!replies.length || (await env.TESTERS.get("tally:sig:" + post.id)) === sig) return 0;
  const items = String(post.embeds[0].description || "").split("\n").filter(l => /^\d+\. /.test(l));
  const d = await ai(env, `Testers replied to a numbered checklist with the item number and ✅ or ❌ ("all ✅" means every item passed).
Reply with ONLY JSON: {"items":[{"n":<item number>,"ok":["<name>"],"bad":[{"name":"<name>","note":"<few words>"}]}]}`,
    "Checklist:\n" + items.join("\n") + "\n\nReplies:\n" + replies.map(m => `${m.author.username}: ${textOf(m).slice(0, 300)}`).join("\n"), { json: true, max: 1200 });
  const byN = Object.fromEntries((d.items || []).map(x => [Number(x.n), x]));
  const lines = items.map(l => {
    const n = Number(l.split(".")[0]), x = byN[n] || {}, ok = (x.ok || []).length, bad = x.bad || [];
    const label = l.replace(/^\d+\.\s*/, "").replace(/\*\*/g, "").slice(0, 60);
    if (!ok && !bad.length) return `${n}. ${label}: *not tested yet*`;
    return `${n}. ${label}: ${ok} ✅` + (bad.length ? ` · ${bad.length} ❌ (${bad.map(b => b.name + (b.note ? ": " + b.note : "")).join("; ").slice(0, 200)})` : "");
  });
  const embed = { title: "📊 " + post.embeds[0].title.replace("🧪 ", "") + " results", url: `https://discord.com/channels/${env.GUILD_ID}/${post.id}`,
    color: lines.some(l => l.includes("❌")) ? 0xf59e0b : 0x22c55e, description: lines.join("\n").slice(0, 4000),
    footer: { text: `${new Set(replies.map(m => m.author.id)).size} testers replied · updates by itself` } };
  const old = await env.TESTERS.get("tally:msg:" + post.id);
  let r = old ? await fetch(`${API}/channels/${drafts.id}/messages/${old}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ embeds: [embed] }) }) : null;
  if (!r || !r.ok) { const m = await say(env, drafts.id, { embeds: [embed] }); if (m) await env.TESTERS.put("tally:msg:" + post.id, m.id, { expirationTtl: 90 * 86400 }); }
  await env.TESTERS.put("tally:sig:" + post.id, sig, { expirationTtl: 90 * 86400 });
  return replies.length;
}

// ---------------------------------------------------------------- Known issues post (pinned in #help), changed with /known
export const knownList = async env => JSON.parse((await env.TESTERS.get("known:list")) || "[]");
export async function refreshKnown(env) {
  const help = await channelByName(env, "help");
  if (!help) return "no #help found";
  const list = await knownList(env);
  const content = "**Bugs we know about and are fixing.** No need to report these again, thank you 🙏\n\n" +
    (list.length ? list.map(k => `⚠️ ${k.title}: ${threadLink(env, k.id)}`).join("\n") : "Nothing right now 🎉") +
    "\n\nSomething else wrong? Make a post in #bug-reports, or use Send feedback in the app.";
  const id = await env.TESTERS.get("known:post");
  if (id) {
    const r = await fetch(`${API}/channels/${id}/messages/${id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ content }) });
    if (r.ok) return "";
  }
  const r = await fetch(`${API}/channels/${help.id}/threads`, { method: "POST", headers: bot(env),
    body: JSON.stringify({ name: "📌 Known issues", message: { content } }) });
  if (!r.ok) return "couldn't make the post in #help: " + r.status;
  const t = await r.json();
  await env.TESTERS.put("known:post", t.id);
  await fetch(`${API}/channels/${t.id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ flags: 2 }) });   // pin it to the top
  return "";
}

// ---------------------------------------------------------------- Monday 9am: weekly report + top ideas (#ai-drafts)
async function weeklyJob(env) {
  const uk = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/London" }));
  const today = uk.toISOString().slice(0, 10);
  if (uk.getDay() !== 1 || uk.getHours() < 9 || (await env.TESTERS.get("weekly:" + today))) return false;
  await env.TESTERS.put("weekly:" + today, "1", { expirationTtl: 8 * 86400 });
  const drafts = await channelByName(env, "ai-drafts");
  if (!drafts) return false;
  const week = t => Date.now() - created(t) < 7 * day;
  const help = await forumThreads(env, "help", 7), bugs = await forumThreads(env, "bug-reports", 7), ideas = await forumThreads(env, "feature-ideas", 90);
  const h = help.threads.filter(week), b = bugs.threads.filter(week);
  let apps = 0, approved = 0, cursor;
  do { const page = await env.TESTERS.list({ prefix: "t:", cursor });
       for (const k of page.keys) { const m = k.metadata || {}; if (m.applied && Date.now() - Date.parse(m.applied) < 7 * day) { apps++; if (m.status === "approved") approved++; } }
       cursor = page.list_complete ? null : page.cursor; } while (cursor);
  // top ideas by 👍
  const votes = [];
  for (const t of ideas.threads.slice(0, 25)) {
    const m = await starter(env, t.id);
    const up = ((m && m.reactions) || []).find(r => r.emoji && r.emoji.name === "👍"), down = ((m && m.reactions) || []).find(r => r.emoji && r.emoji.name === "👎");
    votes.push({ t, up: up ? up.count - (up.me ? 1 : 0) : 0, down: down ? down.count - (down.me ? 1 : 0) : 0 });
  }
  const top = votes.filter(v => v.up > 0).sort((a, c) => (c.up - c.down) - (a.up - a.down)).slice(0, 5);
  let trend = "";
  if (env.GROQ_API_KEY && h.length + b.length) trend = await ai(env, "From these Discord post titles about the Yappi app, name the 1 to 3 most common problems in one short line each. No intro.",
    [...h, ...b].map(t => t.name).join("\n"), { max: 150 }).catch(() => "");
  await say(env, drafts.id, { embeds: [{ title: "🗓️ Your week in the Yappi Discord", color: 0x8b5cf6, fields: [
    { name: "❓ Help posts", value: `${h.length} new · ${h.filter(t => isDone(help.ch, t)).length} solved`, inline: true },
    { name: "🐞 Bugs", value: `${b.length} new · ${b.filter(t => isDone(bugs.ch, t)).length} fixed`, inline: true },
    { name: "🧪 Applications", value: `${apps} new · ${approved} approved`, inline: true },
    trend && { name: "🔥 Most common problems", value: trend.slice(0, 1000) },
    { name: "💡 Top ideas", value: top.length ? top.map((v, n) => `${n + 1}. [${v.t.name}](${threadLink(env, v.t.id)}) (${v.up} 👍${v.down ? ` ${v.down} 👎` : ""})`).join("\n").slice(0, 1000) : "No votes yet" },
  ].filter(Boolean), footer: { text: "Every Monday" } }] });
  return true;
}

// ---------------------------------------------------------------- testers quiet for 2 weeks: listed for the mods in #ai-drafts (max 5 a day)
async function quietJob(env) {
  const today = new Date().toISOString().slice(0, 10);
  if (await env.TESTERS.get("quietjob:" + today)) return 0;
  await env.TESTERS.put("quietjob:" + today, "1", { expirationTtl: 3 * 86400 });
  let sent = 0, cursor;
  const quiet = [];
  do {
    const page = await env.TESTERS.list({ prefix: "t:", cursor });
    for (const k of page.keys) {
      const m = k.metadata || {};
      if (sent >= 5 || m.status !== "approved" || !m.seen || Date.now() - Date.parse(m.seen) < 14 * day) continue;
      const login = k.name.slice(2);
      if (await env.TESTERS.get("quiet:" + login)) continue;
      const rec = JSON.parse((await env.TESTERS.get(k.name)) || "{}");
      if (!rec.discord) continue;
      await env.TESTERS.put("quiet:" + login, "1", { expirationTtl: 60 * 86400 });
      quiet.push(`• **${login}** (<@${rec.discord}>), last seen ${String(m.seen).slice(0, 10)}`);
      sent++;
    }
    cursor = page.list_complete || sent >= 5 ? null : page.cursor;
  } while (cursor);
  const drafts = quiet.length && await channelByName(env, "ai-drafts");     // tell the mods; the bot never DMs testers
  if (drafts) await say(env, drafts.id, { content: "😴 People who haven't opened Yappi for 2+ weeks (maybe say hi in #tester-chat):\n" + quiet.join("\n"), allowed_mentions: { parse: [] } });
  return sent;
}

// ---------------------------------------------------------------- welcome new members (needs "Server Members Intent" on the bot)
async function welcomeJob(env) {
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/members?limit=1000`, { headers: bot(env) });
  if (!r.ok) return "off (turn on Server Members Intent)";
  const got = await r.json().catch(() => []);
  const list = (Array.isArray(got) ? got : []).filter(m => m.user && !m.user.bot);
  const newest = Math.max(0, ...list.map(m => Date.parse(m.joined_at) || 0));
  const last = Number((await env.TESTERS.get("welcome:last")) || 0);
  await env.TESTERS.put("welcome:last", String(Math.max(last, newest)));
  if (!last) return 0;                                                // first run: just remember where we are
  const fresh = list.filter(m => (Date.parse(m.joined_at) || 0) > last).slice(0, 20);
  if (!fresh.length) return 0;
  const ch = (await channelByName(env, "welcome")) || (await channelByName(env, "general")) || (await channelByName(env, "chat"));
  if (!ch) return 0;
  const go = async n => { const c = await channelByName(env, n); return c ? `<#${c.id}>` : "#" + n; };
  await say(env, ch.id, { content: `Welcome ${fresh.map(m => `<@${m.user.id}>`).join(", ")} 👋 Get Yappi in ${await go("get-yappi")}, ask anything in ${await go("help")} or type /ask.`,
    allowed_mentions: { users: fresh.map(m => m.user.id) } });
  return fresh.length;
}

// ---------------------------------------------------------------- /mystats
export async function testerFor(env, userId) {
  const known = await env.TESTERS.get("d2t:" + userId);
  if (known) return JSON.parse((await env.TESTERS.get("t:" + known)) || "null");
  let cursor;
  do { const page = await env.TESTERS.list({ prefix: "t:", cursor });
       for (const k of page.keys) { if ((k.metadata || {}).status !== "approved") continue;
         const rec = JSON.parse((await env.TESTERS.get(k.name)) || "{}");
         if (rec.discord === userId) { await env.TESTERS.put("d2t:" + userId, rec.login); return rec; } }
       cursor = page.list_complete ? null : page.cursor; } while (cursor);
  return null;
}
async function myStats(env, userId) {
  const rec = await testerFor(env, userId);
  const bugs = await forumThreads(env, "bug-reports", 365), ideas = await forumThreads(env, "feature-ideas", 365);
  const mine = bugs.threads.filter(t => t.owner_id === userId), myIdeas = ideas.threads.filter(t => t.owner_id === userId);
  const lines = [];
  if (rec) {
    lines.push(`🧪 **${rec.login}**, Yappi ${rec.premium ? "Premium" : "Free"}`);
  } else lines.push("I couldn't find your Yappi account. Press **Get my role** in #get-yappi with the Twitch name you applied with.");
  lines.push(`🐞 ${mine.length} bug${mine.length === 1 ? "" : "s"} reported · ${mine.filter(t => isDone(bugs.ch, t)).length} fixed`);
  lines.push(`💡 ${myIdeas.length} idea${myIdeas.length === 1 ? "" : "s"} posted`);
  if (rec && mine.length) lines.push("Thanks for helping make Yappi better 💜");
  return lines.join("\n");
}

// ---------------------------------------------------------------- /status
async function statusText(env) {
  const cached = await env.TESTERS.get("status:cache");
  if (cached) return cached;
  const check = async (url, opt = {}) => { try { const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(6000) }); return r.ok ? r : null; } catch (e) { return null; } };
  const [site, man, groq] = await Promise.all([check("https://yappi.uk/"), check("https://yappi.uk/latest.json"),
    env.GROQ_API_KEY ? check("https://api.groq.com/openai/v1/models", { headers: { Authorization: "Bearer " + env.GROQ_API_KEY } }) : null]);
  let ver = "";
  try { ver = man ? (await man.json()).version || "" : ""; } catch (e) {}
  const text = [`${site ? "✅" : "❌"} Website`, `${man ? "✅" : "❌"} Updates${ver ? ` (latest **v${ver}**)` : ""}`,
    `${groq ? "✅" : "⚠️"} AI answers in Discord`, "✅ Yappi bot (you're talking to it)"].join("\n") +
    (site && man ? "\n\nAll good! If Yappi still isn't working for you, post in #help." : "\n\nSomething's down. We're on it, no need to report it 🙏");
  await env.TESTERS.put("status:cache", text, { expirationTtl: 120 });
  return text;
}

// ---------------------------------------------------------------- forum tidy-up (from the admin page): list open posts, close the ones that are done
export async function forumReview(env, names = ["help", "bug-reports", "feature-ideas"]) {
  const out = [];
  for (const name of names) {
    const ch = await channelByName(env, name);
    if (!ch) continue;
    for (const t of await activeThreads(env, ch.id)) {
      const msgs = await messages(env, t.id, 15);
      out.push({ forum: name, forumTags: ch.tags.map(x => x.name), id: t.id, name: t.name, tags: tagNames(ch, t), owner: t.owner_id, count: t.message_count,
        created: (t.thread_metadata || {}).create_timestamp,
        msgs: msgs.map(m => ({ who: (m.author || {}).username, bot: !!(m.author || {}).bot, at: m.timestamp, text: textOf(m).slice(0, 300) })) });
    }
  }
  return out;
}
export async function closePosts(env, ids, note, tag) {   // tag: set the post's tag to this one (e.g. "Fixed") before closing
  const done = [], forums = {};
  for (const id of (ids || []).map(x => String(x).replace(/\D/g, "")).filter(Boolean).slice(0, 10)) {   // up to 5 calls each: stay under the 50-call limit
    if (note) await say(env, id, { content: String(note).slice(0, 500), allowed_mentions: { parse: [] } });
    const body = { archived: true };
    if (tag) {
      const t = await (await fetch(`${API}/channels/${id}`, { headers: bot(env) })).json().catch(() => ({}));
      if (t.parent_id && !forums[t.parent_id]) forums[t.parent_id] = await (await fetch(`${API}/channels/${t.parent_id}`, { headers: bot(env) })).json().catch(() => ({}));
      const want = ((forums[t.parent_id] || {}).available_tags || []).find(x => plain(x.name) === plain(tag));
      if (want) {                         // an archived post can't change tags: open it, set the tag, then close it below
        if ((t.thread_metadata || {}).archived)
          await fetch(`${API}/channels/${id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ archived: false }) });
        body.applied_tags = [want.id];
      }
    }
    const r = await fetch(`${API}/channels/${id}`, { method: "PATCH", headers: { ...bot(env), "X-Audit-Log-Reason": "Tidy-up: nothing left to do" },
      body: JSON.stringify(body) });
    done.push({ id, ok: r.ok, status: r.status, tagged: !!body.applied_tags });
  }
  return done;
}


// ---------------------------------------------------------------- keeping the forums tidy
// Fixed replaces Fix coming (and any other "waiting" kind of tag).
function swapTags(ch, applied, newId) {
  const drop = new Set(["fixcoming", "waiting", "open", "confirmed", "cantreproduce"]);
  const keep = (applied || []).filter(id => !drop.has(plain((ch.tags.find(t => t.id === id) || {}).name)));
  return [...new Set([...keep, newId])].slice(0, 5);
}
// Who reported it: the person who made the post, or for bug reports sent from the app (posted by Yappi), the "(Discord: name)" in the first message.
async function reporterId(env, t) {
  if (t.owner_id && !(await isBotUser(env, t))) return t.owner_id;
  const first = await starter(env, t.id), m = /Discord:\s*([^)\s]+)\)/i.exec(first ? textOf(first) : "");
  if (!m) return null;
  const name = m[1].toLowerCase();
  const hit = (await messages(env, t.id, 50)).find(x => x.author && !x.author.bot && String(x.author.username).toLowerCase() === name);
  return hit ? hit.author.id : null;
}
async function isBotUser(env, t) {
  const first = await starter(env, t.id);
  return !!(first && first.author && (first.author.bot || first.webhook_id));
}
// Two days after a fix goes out, ask the reporter if it's sorted.
async function askLater(env, threadId, ownerId, version) {
  if (!ownerId) return;
  await env.TESTERS.put("confirm:" + threadId, JSON.stringify({ owner: ownerId, version: version || "", due: Date.now() + 2 * day }), { expirationTtl: 30 * 86400 });
}
const SORTED = /(\bsorted\b|\bfixed\b|\bsolved\b|\bresolved\b|works? (now|fine|perfectly)|working (now|fine)|all good|✅)/i;
const NOT_SORTED = /\b(not|isn'?t|still|again|nope|doesn'?t|didn'?t|hasn'?t|never|broke)\b/i;
const saysSorted = t => SORTED.test(t) && !NOT_SORTED.test(t);
const msgTime = id => Number((BigInt(id) >> 22n) + 1420070400000n);
async function closeThread(env, ch, t, tagName, note) {
  const tag = tagName && ch.tags.find(x => plain(x.name) === tagName);
  if (note) await say(env, t.id, { content: note, allowed_mentions: { parse: [] } });
  await fetch(`${API}/channels/${t.id}`, { method: "PATCH", headers: { ...bot(env), "X-Audit-Log-Reason": "Done: closed by Yappi" },
    body: JSON.stringify({ archived: true, ...(tag ? { applied_tags: swapTags(ch, t.applied_tags, tag.id) } : {}) }) });
  await env.TESTERS.delete("confirm:" + t.id);
}
// Closes posts that are done: the person who reported it said it's sorted, or it's marked fixed/solved/done and quiet for 3 days.
async function tidyJob(env) {
  let n = 0, looks = 6;                                     // posts checked per run (each costs a few calls; 50-call limit)
  const all = await (await fetch(`${API}/guilds/${env.GUILD_ID}/threads/active`, { headers: bot(env) })).json().catch(() => ({}));
  for (const [name, doneTag] of [["bug-reports", "fixed"], ["help", "solved"], ["feature-ideas", "done"]]) {
    const ch = await channelByName(env, name);
    if (!ch) continue;
    for (const t of (all.threads || []).filter(x => x.parent_id === ch.id)) {
      const done = tagNames(ch, t).some(x => ["fixed", "solved", "done"].includes(x));
      if (done && t.last_message_id && Date.now() - msgTime(t.last_message_id) > 3 * day) { await closeThread(env, ch, t, "", ""); n++; continue; }
      if (!t.last_message_id || (await env.TESTERS.get("tidyseen:" + t.id)) === t.last_message_id) continue;   // nothing new
      if (looks-- <= 0) continue;
      await env.TESTERS.put("tidyseen:" + t.id, t.last_message_id, { expirationTtl: 30 * 86400 });
      const msgs = await messages(env, t.id, 2), m = msgs[msgs.length - 1];
      if (msgs.length < 2 || !m || !m.author || m.author.bot || !saysSorted(textOf(m))) continue;
      if (m.author.id !== await reporterId(env, t)) continue;                  // only the person who reported it can say it's sorted
      await closeThread(env, ch, t, doneTag, "Glad it's sorted! 🎉 Closing this one. Reply here if it comes back and it'll reopen.");
      n++;
    }
  }
  return n;
}
// Two days after a fix, asks the reporter whether it's sorted (buttons only they can press).
async function confirmJob(env) {
  const list = await env.TESTERS.list({ prefix: "confirm:" });
  let n = 0;
  for (const k of list.keys.slice(0, 12)) {
    const c = JSON.parse((await env.TESTERS.get(k.name)) || "null"), id = k.name.slice(8);
    if (!c || c.asked || Date.now() < c.due) continue;
    const t = await (await fetch(`${API}/channels/${id}`, { headers: bot(env) })).json().catch(() => ({}));
    if (!t.id || (t.thread_metadata || {}).archived) { await env.TESTERS.delete(k.name); continue; }
    await say(env, id, { content: `<@${c.owner}> quick check: is this sorted now${c.version ? " in **v" + c.version + "**" : ""}?`,
      allowed_mentions: { users: [c.owner] },
      components: [{ type: 1, components: [{ type: 2, style: 3, label: "Yes, it's sorted", emoji: { name: "✅" }, custom_id: "conf_yes:" + id },
                                           { type: 2, style: 2, label: "Still happening", custom_id: "conf_no:" + id }] }] });
    c.asked = Date.now();
    await env.TESTERS.put(k.name, JSON.stringify(c), { expirationTtl: 30 * 86400 });
    n++;
  }
  return n;
}
// The reporter's answer. Returns [reply, work to do after replying].
export async function confirmButton(env, i) {
  const [act, id] = String((i.data && i.data.custom_id) || "").split(":");
  const who = (i.member && i.member.user) || i.user || {};
  const c = JSON.parse((await env.TESTERS.get("confirm:" + id)) || "null");
  if (!c) return [{ type: 7, data: { components: [], content: "This check has run out. Just reply here if it's still happening.", allowed_mentions: { parse: [] } } }, null];
  if (who.id !== c.owner) return [ok("Only the person who reported this can answer, thanks!"), null];
  const ch = await channelByName(env, "bug-reports");
  const t = await (await fetch(`${API}/channels/${id}`, { headers: bot(env) })).json().catch(() => ({}));
  if (!ch || !t.id) return [ok("This post can't be found any more."), null];
  if (act === "conf_no") {
    await env.TESTERS.delete("confirm:" + id);
    const fixed = ch.tags.find(x => plain(x.name) === "fixed");
    return [{ type: 7, data: { components: [], content: "Thanks for letting us know 🙏 Ray will take another look. Add any details below (what you did, a screenshot or your log).", allowed_mentions: { parse: [] } } },
      async () => {
        await fetch(`${API}/channels/${id}`, { method: "PATCH", headers: bot(env), body: JSON.stringify({ applied_tags: (t.applied_tags || []).filter(x => !fixed || x !== fixed.id) }) });
        const drafts = await channelByName(env, "ai-drafts");
        if (drafts) await say(env, drafts.id, await withPing(env, { content: `🔁 Still happening after the fix: [${String(t.name || "a bug post").slice(0, 150)}](${threadLink(env, id)})` }));
      }];
  }
  return [{ type: 7, data: { components: [], content: "✅ Sorted, thanks for checking! Closing this one. Reply here if it ever comes back.", allowed_mentions: { parse: [] } } },
    () => closeThread(env, ch, t, "fixed", "")];
}
