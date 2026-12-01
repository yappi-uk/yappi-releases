// Discord helpers: post a tester application with Approve / Deny buttons.
// Needs: DISCORD_BOT_TOKEN (secret), APPLY_CHANNEL_ID (text). Falls back to APPLY_WEBHOOK.

const API = "https://discord.com/api/v10";

export function applicationEmbed(rec, decided) {
  const colour = { approved: 0x4ade80, denied: 0xf87171 }[rec.status] || 0x8b6cff;
  const fields = [
    { name: "Twitch", value: `[${rec.login}](https://twitch.tv/${rec.login})`, inline: true },
    { name: "Streams", value: rec.freq || "?", inline: true },
  ];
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

export async function postApplication(env, rec) {
  if (env.DISCORD_BOT_TOKEN && env.APPLY_CHANNEL_ID) {
    const r = await fetch(`${API}/channels/${env.APPLY_CHANNEL_ID}/messages`, {
      method: "POST",
      headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" },
      body: JSON.stringify({
        embeds: [applicationEmbed(rec, rec.status === "approved" ? "Auto-approved" : "")],
        components: rec.status === "pending" ? buttons(rec.login) : [],
        allowed_mentions: { parse: [] },
      }),
    }).catch(() => null);
    if (r && r.ok) return true;
  }
  return false;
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
