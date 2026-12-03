// Discord helpers: post a tester application with Approve / Deny buttons.
// Needs: DISCORD_BOT_TOKEN (secret), APPLY_CHANNEL_ID (text). Falls back to APPLY_WEBHOOK.

const API = "https://discord.com/api/v10";

export function applicationEmbed(rec, decided) {
  const colour = { approved: 0x4ade80, denied: 0xf87171 }[rec.status] || 0x8b6cff;
  const fields = [
    { name: "Twitch", value: `[${rec.login}](https://twitch.tv/${rec.login})`, inline: true },
    { name: "Streams", value: rec.freq || "?", inline: true },
  ];
  if (rec.discord_name || rec.discord) fields.push({ name: "Discord", value: rec.discord ? `<@${rec.discord}>` : `${rec.discord_name} (not found yet)`, inline: true });
  if (rec.note) fields.push({ name: "Note", value: rec.note.slice(0, 1000) });
  if (decided) fields.push({ name: "Status", value: decided });
  return {
    title: rec.status === "pending" ? "🧪 New tester application" : rec.status === "approved" ? "✅ Approved" : "❌ Denied",
    color: colour, fields, timestamp: rec.applied,
  };
}

export function buttons(login) {
  return [{ type: 1, components: [
    { type: 2, style: 3, label: "Approve", emoji: { name: "✅" }, custom_id: "approve:" + login },
    { type: 2, style: 4, label: "Deny", emoji: { name: "✖️" }, custom_id: "deny:" + login },
  ] }];
}

// forum tags for applications: made once if the bot can, otherwise uses tags with these names
const TAGS = [["Pending", "⏳"], ["Approved", "✅"], ["Denied", "❌"]];
async function applyTags(env) {
  const H = { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" };
  try {
    const ch = await (await fetch(`${API}/channels/${env.APPLY_CHANNEL_ID}`, { headers: H })).json();
    let tags = ch.available_tags || [];
    const missing = TAGS.filter(([n]) => !tags.some(t => t.name.toLowerCase() === n.toLowerCase()));
    if (missing.length && ch.type === 15) {
      const r = await fetch(`${API}/channels/${env.APPLY_CHANNEL_ID}`, { method: "PATCH", headers: H, body: JSON.stringify({
        available_tags: tags.map(t => ({ id: t.id, name: t.name, moderated: t.moderated, emoji_id: t.emoji_id, emoji_name: t.emoji_name }))
          .concat(missing.map(([name, emoji_name]) => ({ name, emoji_name, moderated: false }))) }) });
      if (r.ok) tags = (await r.json()).available_tags || tags;
    }
    const id = n => (tags.find(t => t.name.toLowerCase() === n.toLowerCase()) || {}).id;
    return { pending: id("Pending"), approved: id("Approved"), denied: id("Denied") };
  } catch (e) { return {}; }
}

export async function postApplication(env, rec) {
  if (!env.DISCORD_BOT_TOKEN || !env.APPLY_CHANNEL_ID) return false;
  const res = await postApplicationDebug(env, rec);
  return res.ok;
}

// returns what Discord said, so /admin can show why a post failed
// the roles to ping about a new application (found by name: Mod, Moderator, Admin, Administrator)
async function staffRoles(env) {
  try {
    const r = await fetch(`${API}/guilds/${env.GUILD_ID}/roles`, { headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } });
    if (!r.ok) return [];
    const want = ["mod", "moderator", "moderators", "admin", "admins", "administrator", "adminstrator", "adminastrator"];
    return (await r.json()).filter(x => want.includes(x.name.toLowerCase().replace(/[^a-z]/g, ""))).map(x => x.id);
  } catch (e) { return []; }
}

export async function postApplicationDebug(env, rec) {
  const ping = rec.status === "pending" && env.GUILD_ID ? await staffRoles(env) : [];
  const msg = {
    content: ping.length ? ping.map(id => `<@&${id}>`).join(" ") + " new tester application, please check ⏳" : undefined,
    embeds: [applicationEmbed(rec, rec.status === "approved" ? "Auto-approved" : "")],
    components: rec.status === "pending" ? buttons(rec.login) : [],
    allowed_mentions: { parse: [], roles: ping },
  };
  if (rec.status === "pending") {                       // pre-check: public Twitch info, so mods can decide faster
    try {
      const { twitchFacts } = await import("./_staff.js");
      const t = await twitchFacts(rec.login);
      const fields = [t.age && { name: "📅 Twitch account age", value: t.age, inline: true },
                      t.followers && { name: "👥 Followers", value: t.followers, inline: true },
                      { name: "🔗 Channel", value: `https://twitch.tv/${rec.login}`, inline: true }].filter(Boolean);
      msg.embeds[0].fields = (msg.embeds[0].fields || []).concat(fields).slice(0, 25);
      if (!t.age) msg.embeds[0].footer = { text: "⚠️ Couldn't find this Twitch account, check the name" };
    } catch (e) {}
  }
  const send = (path, body) => fetch(`${API}/channels/${env.APPLY_CHANNEL_ID}/${path}`, {
    method: "POST", headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" },
    body: JSON.stringify(body) }).catch(e => ({ ok: false, status: 0, text: async () => String(e) }));
  // a forum: one post per application with a Pending tag, so mods can talk about it underneath
  const tags = await applyTags(env), tag = rec.status === "approved" ? tags.approved : tags.pending;
  let r = await send("threads", { name: `${rec.status === "approved" ? "✅" : "⏳"} ${rec.login}`, message: msg, ...(tag ? { applied_tags: [tag] } : {}) });
  if (r.ok) return { ok: true, how: "forum post" };
  const why = r.status + " " + (await r.text()).slice(0, 300);
  const r2 = await send("messages", msg);                  // still a normal text channel
  if (r2.ok) return { ok: true, how: "message" };
  return { ok: false, why };
}

// --- Tester role: approved testers get it, denied ones lose it ---
// Needs vars: GUILD_ID, TESTER_ROLE_ID. The bot needs Manage Roles and its role above Tester.
export async function setTesterRole(env, userId, on) {
  if (!env.DISCORD_BOT_TOKEN || !env.GUILD_ID || !env.TESTER_ROLE_ID || !userId) return false;
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/members/${userId}/roles/${env.TESTER_ROLE_ID}`, {
    method: on ? "PUT" : "DELETE",
    headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "X-Audit-Log-Reason": on ? "Approved Yappi tester" : "Tester removed" },
  }).catch(() => null);
  return !!(r && (r.ok || r.status === 204));
}

// rename the application's forum post once a mod decides (no-op in a text channel)
export async function markThread(env, channelId, rec) {
  if (!env.DISCORD_BOT_TOKEN || !channelId || channelId === env.APPLY_CHANNEL_ID) return;
  const icon = { approved: "✅", denied: "❌" }[rec.status] || "⏳";
  const tags = await applyTags(env), tag = tags[rec.status] || tags.pending;
  await fetch(`${API}/channels/${channelId}`, {
    method: "PATCH", headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" },
    body: JSON.stringify({ name: `${icon} ${rec.login}`, ...(tag ? { applied_tags: [tag] } : {}) }) }).catch(() => null);
}

// find the member they typed on the apply form, then give/take the Tester role.
// Saves their Discord id on the record. Returns true if they have the right role now.
export async function linkDiscord(env, rec, on) {
  if (!rec.discord && rec.discord_name && env.DISCORD_BOT_TOKEN && env.GUILD_ID) {
    const r = await fetch(`${API}/guilds/${env.GUILD_ID}/members/search?limit=10&query=${encodeURIComponent(rec.discord_name)}`,
      { headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } }).catch(() => null);
    const list = r && r.ok ? await r.json().catch(() => []) : [];
    const want = rec.discord_name.toLowerCase();
    const m = list.find(x => x.user && (x.user.username || "").toLowerCase() === want)
           || list.find(x => x.user && (x.user.global_name || "").toLowerCase() === want);
    if (m) {
      rec.discord = m.user.id;
      const { putTester } = await import("./_lib.js");
      await putTester(env, rec);
    }
  }
  if (!rec.discord) return false;
  const done = await setTesterRole(env, rec.discord, on);
  try {
    await env.TESTERS.put("d2t:" + rec.discord, rec.login);                // for /mystats
    if (on && !rec.dm_welcome) {                                            // one welcome in #tester-chat when they're approved (no DMs)
      const { say, channelByName } = await import("./_staff.js");
      const tc = await channelByName(env, "tester-chat");
      if (tc) await say(env, tc.id, { allowed_mentions: { users: [rec.discord] }, content: `🎉 Welcome to testing <@${rec.discord}>!\n` +
        "1. Download it: https://yappi.uk/download\n2. Log in with Twitch, using the account you applied with\n3. Follow **Get set up** on Home\n\n" +
        "Stuck? Ask in #help or type /ask. Stream with Yappi open on 10 days for 6 months of Premium free at launch. Thanks for testing 💜" });
      rec.dm_welcome = new Date().toISOString().slice(0, 10);
      const { putTester } = await import("./_lib.js");
      await putTester(env, rec);
    }
  } catch (e) {}
  return done;
}

// pick-your-own roles (Streamer / Viewer / Update pings). Var SELF_ROLES = "id:label:emoji,id:label:emoji"
export function selfRoles(env) {
  return String(env.SELF_ROLES || "").split(",").map(x => x.trim().split(":")).filter(x => /^\d+$/.test(x[0]))
    .map(([id, label, emoji]) => ({ id, label: label || "Role", emoji: emoji || "" }));
}
export async function setRole(env, userId, roleId, on) {
  const r = await fetch(`${API}/guilds/${env.GUILD_ID}/members/${userId}/roles/${roleId}`, {
    method: on ? "PUT" : "DELETE", headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } }).catch(() => null);
  return !!(r && (r.ok || r.status === 204));
}
export async function postRolesButtons(env, channelId) {
  const roles = selfRoles(env);
  if (!roles.length) return false;
  const r = await fetch(`${API}/channels/${channelId}/messages`, {
    method: "POST",
    headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" },
    body: JSON.stringify({
      embeds: [{ title: "🎭 Pick your roles", color: 0xff5caa, image: { url: "https://yappi.uk/discord/roles.jpg" },
        description: "Tap a button to add the role, tap again to remove it." }],
      components: [{ type: 1, components: roles.slice(0, 5).map(x => ({ type: 2, style: 2, label: x.label,
        ...(x.emoji ? { emoji: { name: x.emoji } } : {}), custom_id: "role:" + x.id })) }],
    }),
  }).catch(() => null);
  return !!(r && r.ok);
}

// the "Get the Tester role" button for #get-yappi
export async function postClaimButton(env, channelId) {
  const r = await fetch(`${API}/channels/${channelId}/messages`, {
    method: "POST",
    headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" },
    body: JSON.stringify({
      embeds: [{ title: "🧪 Approved tester? Get your role", color: 0x8b6cff,
        description: "Press the button and type the Twitch name you applied with. If you're approved you get the **Tester** role and the tester chat opens up.\n\nNot applied yet? Do it at **https://yappi.uk**" }],
      components: [{ type: 1, components: [{ type: 2, style: 1, label: "Get the Tester role", emoji: { name: "🧪" }, custom_id: "claim" }] }],
    }),
  }).catch(() => null);
  return !!(r && r.ok);
}

// --- checking that a request really came from Discord (Ed25519 signature) ---
const hex = s => new Uint8Array((s.match(/.{1,2}/g) || []).map(b => parseInt(b, 16)));

export async function verify(request, publicKey) {
  const sig = request.headers.get("x-signature-ed25519");
  const ts = request.headers.get("x-signature-timestamp");
  const body = await request.text();
  if (!sig || !ts || !publicKey) return { ok: false, body };
  try {
    const key = await crypto.subtle.importKey("raw", hex(publicKey), { name: "Ed25519" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("Ed25519", key, hex(sig), new TextEncoder().encode(ts + body));
    return { ok, body };
  } catch (e) {
    return { ok: false, body };
  }
}

// mods: Administrator, Manage Server, Manage Messages, Kick, Ban or Timeout members
const MOD_BITS = [3n, 5n, 13n, 1n, 2n, 40n];
export function isMod(member) {
  try {
    const p = BigInt(member && member.permissions || "0");
    return MOD_BITS.some(b => (p >> b) & 1n);
  } catch (e) { return false; }
}
