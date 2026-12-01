// POST /api/discord  - Discord sends button clicks here (the app's Interactions Endpoint URL).
import { getTester, putTester } from "../_lib.js";
import { verify, isMod, applicationEmbed, buttons } from "../_discord.js";

const reply = d => new Response(JSON.stringify(d), { headers: { "content-type": "application/json" } });
const EPHEMERAL = 64;

export async function onRequestPost({ request, env }) {
  const { ok, body } = await verify(request, env.DISCORD_PUBLIC_KEY);
  if (!ok) return new Response("bad signature", { status: 401 });
  const i = JSON.parse(body);

  if (i.type === 1) return reply({ type: 1 });                     // Discord checking we're alive

  if (i.type === 3) {                                               // a button was clicked
    const [action, login] = String(i.data && i.data.custom_id || "").split(":");
    const who = (i.member && i.member.user) || i.user || {};
    if (!isMod(i.member)) {
      return reply({ type: 4, data: { flags: EPHEMERAL, content: "Only mods can approve testers." } });
    }
    if (!env.TESTERS || !login || !["approve", "deny"].includes(action)) {
      return reply({ type: 4, data: { flags: EPHEMERAL, content: "Something went wrong, try yappi.uk/admin." } });
    }
    const rec = (await getTester(env, login)) || { login, applied: new Date().toISOString() };
    rec.status = action === "approve" ? "approved" : "denied";
    rec.decided_by = who.username || "";
    await putTester(env, rec);
    const line = `${action === "approve" ? "Approved" : "Denied"} by <@${who.id}>`;
    const undo = action === "approve"
      ? [{ type: 1, components: [{ type: 2, style: 2, label: "Undo (deny)", custom_id: "deny:" + login }] }]
      : [{ type: 1, components: [{ type: 2, style: 2, label: "Undo (approve)", custom_id: "approve:" + login }] }];
    return reply({ type: 7, data: { embeds: [applicationEmbed(rec, line)], components: undo, allowed_mentions: { parse: [] } } });
  }

  return reply({ type: 4, data: { flags: EPHEMERAL, content: "Not supported." } });
}
