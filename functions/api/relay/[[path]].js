// Posts to the Yappi Discord as the Yappi bot, so neither the app nor the build scripts need webhook links.
//   POST  /api/relay/<channel>                 new message (or a new forum post when the body has thread_name)
//   PATCH /api/relay/<channel>/messages/<id>   edit a message (admin key only)
//   DELETE /api/relay/<channel>/messages/<id>  delete one of the bot's messages (admin key only)
//   POST  /api/relay/<channel>/messages/<id>/threads   start a reply thread under a message (admin key only)
// Bodies use the same shape as a Discord webhook (JSON, or multipart with payload_json + files[0]).
// Channels are found by name in the server, e.g. "download" matches "📥-download".
// The app may only post to the feedback channels (rate-limited, no pings). Anything else needs the admin key.
import { json, sameKey, limited, getTester, owners, fromYappi } from "../../_lib.js";
import { devItem } from "../../_staff.js";

const API = "https://discord.com/api/v10";
const PUBLIC = { bugs: "bug-reports", ideas: "feature-ideas", help: "help", feedback: "app-feedback" };   // app logs go to the staff-only channel
const ADMIN = { download: "download", announcements: "announcements", checklist: "tester-chat", ...PUBLIC };

const plain = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

async function channelId(env, name) {
  const want = plain(name);
  let list = null;
  const cached = await env.TESTERS.get("relay:channels");
  if (cached) list = JSON.parse(cached);
  const find = l => (l.find(c => plain(c.name) === want) || l.find(c => plain(c.name).endsWith(want)) || {}).id;
  let id = list && find(list);
  if (!id) {                                  // new channel or first use: ask Discord
    const r = await fetch(`${API}/guilds/${env.GUILD_ID}/channels`, { headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } });
    if (!r.ok) return null;
    list = (await r.json()).filter(c => [0, 5, 15].includes(c.type)).map(c => ({ id: c.id, name: c.name, type: c.type }));
    await env.TESTERS.put("relay:channels", JSON.stringify(list), { expirationTtl: 3600 });
    id = find(list);
  }
  return id ? { id, forum: (list.find(c => c.id === id) || {}).type === 15 } : null;
}

async function readBody(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    return { payload: JSON.parse(form.get("payload_json") || "{}"), file: form.get("files[0]") };
  }
  return { payload: await request.json(), file: null };
}

function clean(p, admin) {
  const out = {};
  for (const k of ["content", "embeds", "attachments", "components"]) if (p[k] !== undefined) out[k] = p[k];
  if (!admin) { delete out.components; if (out.content) out.content = String(out.content).slice(0, 1900); }
  out.allowed_mentions = admin && p.allowed_mentions ? p.allowed_mentions : { parse: [] };
  return out;
}

async function send(env, method, path, body, file) {
  const headers = { Authorization: "Bot " + env.DISCORD_BOT_TOKEN };
  let data;
  if (file) {
    data = new FormData();
    data.append("payload_json", JSON.stringify(body));
    data.append("files[0]", file, file.name || "file");
  } else {
    headers["content-type"] = "application/json";
    data = JSON.stringify(body);
  }
  return fetch(API + path, { method, headers, body: data });
}

function reportText(m) {                     // the words of a report: its text plus each embed's title, text and fields
  const out = [m.content || ""];
  for (const e of m.embeds || []) {
    if (e.title) out.push(e.title);
    if (e.description) out.push(e.description);
    for (const f of e.fields || []) out.push(`${f.name}: ${f.value}`);
  }
  return out.filter(Boolean).join("\n").slice(0, 6000);
}

async function listChannels(env) {
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/channels`, { headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } });
  return r.ok ? (await r.json()).filter(c => [0, 5, 15].includes(c.type)).map(c => c.name) : ["(the bot couldn't read the server: " + r.status + ")"];
}

export async function onRequestGet({ request, env }) {      // admin: which channels can the bot see?
  if (!env.ADMIN_KEY || !sameKey(request.headers.get("x-admin-key") || "", env.ADMIN_KEY)) return json({ ok: false }, 403);
  return json({ ok: true, channels: await listChannels(env) });
}

// who is sending from the app: the streamer's Twitch login, and they must be an approved tester (v0.3.10).
// Apps older than 0.3.10 send no login: they can still post until RELAY_OPEN_UNTIL (default 20 Jan 2027), but only 4 an hour.
async function sender(env, request) {
  const tok = (request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim();
  if (!tok) return Date.now() < Date.parse(env.RELAY_OPEN_UNTIL || "2027-01-20") ? { login: "", old: true } : null;
  if (tok.length > 200) return null;
  const v = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + tok } });
  if (!v.ok) return null;
  const d = await v.json();
  const login = String(d.login || "").toLowerCase();
  if (!login || !(await fromYappi(env, d))) return null;
  if (owners(env).includes(login)) return { login };
  const rec = await getTester(env, login);
  return rec && rec.status === "approved" ? { login } : null;
}

async function handle({ request, env, params, waitUntil }) {
  const parts = [].concat(params.path || []);
  const name = parts[0] || "";
  const admin = !!env.ADMIN_KEY && sameKey(request.headers.get("x-admin-key") || "", env.ADMIN_KEY);
  const map = admin ? ADMIN : PUBLIC;
  if (!map[name]) return json({ ok: false, error: "unknown channel" }, 404);
  if (!env.DISCORD_BOT_TOKEN || !env.GUILD_ID) return json({ ok: false, error: "bot not set up" }, 500);
  if (!admin && (request.method !== "POST" || parts.length > 1)) return json({ ok: false }, 403);
  if (!admin && await limited(env, request, "relay", 12)) return json({ ok: false, error: "too many, try later" }, 429);
  const from = admin ? { login: "" } : await sender(env, request);
  if (!from) return json({ ok: false, error: "Connect Twitch in Yappi first, then send it again" }, 401);
  if (from.old && await limited(env, request, "relay_old", 4)) return json({ ok: false, error: "too many, try later" }, 429);

  const ch = await channelId(env, map[name]);
  if (!ch) return json({ ok: false, error: "channel not found: " + map[name], ...(admin ? { channels: await listChannels(env) } : {}) }, 404);
  const msgId = parts[1] === "messages" && /^\d+$/.test(parts[2] || "") ? parts[2] : "";
  if (request.method === "DELETE" && msgId) {
    const r = await fetch(`${API}/channels/${ch.id}/messages/${msgId}`, { method: "DELETE", headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } });
    return json({ ok: r.ok }, r.ok ? 200 : r.status);
  }
  const { payload, file } = await readBody(request);
  if (request.method === "POST" && msgId && parts[3] === "threads") {
    const r = await send(env, "POST", `/channels/${ch.id}/messages/${msgId}/threads`,
                         { name: String(payload.name || "Replies").slice(0, 95), auto_archive_duration: 10080 }, null);
    return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
  }
  if (!admin && file && file.size > 400000) return json({ ok: false, error: "file too big" }, 413);
  const msg = clean(payload, admin);
  if (admin && payload.ping_role && request.method === "POST") {    // e.g. "Tester": mention that role by name
    const rr = await fetch(`${API}/guilds/${env.GUILD_ID}/roles`, { headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } });
    const role = rr.ok ? (await rr.json()).find(r => plain(r.name) === plain(payload.ping_role)) : null;
    if (role) {
      msg.content = `<@&${role.id}> ` + (msg.content || "");
      msg.allowed_mentions = { roles: [role.id] };
    }
  }

  let r;
  if (request.method === "PATCH" && parts[1] === "messages" && /^\d+$/.test(parts[2] || "")) {
    r = await send(env, "PATCH", `/channels/${ch.id}/messages/${parts[2]}`, msg, file);
  } else if (ch.forum) {                     // a forum: each send is its own post
    const title = String(payload.thread_name || "Yappi").slice(0, 95);
    r = await send(env, "POST", `/channels/${ch.id}/threads`, { name: title, message: msg }, file);
    if (r.ok) {                               // answer like a webhook does: the message, with the post as its channel
      const t = await r.json();
      if (request.method === "POST" && (name === "bugs" || name === "ideas")) {    // bugs and ideas also go on the dev list and into Jira
        const link = env.GUILD_ID ? `https://discord.com/channels/${env.GUILD_ID}/${t.id}` : "";
        const job = devItem(env, { title, body: reportText(msg), from: from.login ? `Yappi app (${from.login})` : "Yappi app", link, kind: name === "ideas" ? "idea" : "bug" }).catch(() => null);
        if (waitUntil) waitUntil(job); else await job;
      }
      return json(Object.assign({}, t.message || {}, { channel_id: t.id }));
    }
  } else {
    r = await send(env, "POST", `/channels/${ch.id}/messages`, msg, file);
  }
  const text = await r.text();
  if (r.status === 404 && /Unknown Channel/i.test(text)) await env.TESTERS.delete("relay:channels");   // a channel was deleted or remade: look again next time
  return new Response(text, { status: r.status, headers: { "content-type": "application/json" } });
}

export const onRequestPost = handle;
export const onRequestPatch = handle;
export const onRequestDelete = handle;
