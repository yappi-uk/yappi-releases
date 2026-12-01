// POST /api/discord  - Discord sends button clicks here (the app's Interactions Endpoint URL).
import { getTester, putTester, cleanLogin, validLogin } from "../_lib.js";
import { verify, isMod, applicationEmbed, buttons, setTesterRole, markThread, selfRoles, setRole, linkDiscord } from "../_discord.js";

const reply = d => new Response(JSON.stringify(d), { headers: { "content-type": "application/json" } });
const EPHEMERAL = 64;

export async function onRequestPost({ request, env }) {
  const { ok, body } = await verify(request, env.DISCORD_PUBLIC_KEY);
  if (!ok) return new Response("bad signature", { status: 401 });
  const i = JSON.parse(body);

  if (i.type === 1) return reply({ type: 1 });                     // Discord checking we're alive

  const who = (i.member && i.member.user) || i.user || {};

  if (i.type === 3 && i.data && String(i.data.custom_id).startsWith("role:")) {   // anyone: toggle a pick-your-own role
    const id = String(i.data.custom_id).slice(5), role = selfRoles(env).find(x => x.id === id);
    if (!role || !who.id) return reply({ type: 4, data: { flags: EPHEMERAL, content: "That role isn't available." } });
    const has = ((i.member && i.member.roles) || []).includes(id);
    const ok = await setRole(env, who.id, id, !has);
    return reply({ type: 4, data: { flags: EPHEMERAL, content: !ok ? "Couldn't change that role right now, sorry!"
      : has ? `Removed **${role.label}**.` : `Added **${role.label}** ${role.emoji}` } });
  }

  if (i.type === 3 && i.data && i.data.custom_id === "claim") {      // anyone: "Get the Tester role"
    return reply({ type: 9, data: { custom_id: "claimform", title: "Get the Tester role", components: [{ type: 1, components: [
      { type: 4, custom_id: "twitch", label: "Your Twitch name (the one you applied with)", style: 1, min_length: 3, max_length: 40, required: true }] }] } });
  }

  if (i.type === 5 && i.data && i.data.custom_id === "claimform") {   // they typed their Twitch name
    const say = t => reply({ type: 4, data: { flags: EPHEMERAL, content: t } });
    const v = ((((i.data.components || [])[0] || {}).components || [])[0] || {}).value;
    const login = cleanLogin(v);
    if (!validLogin(login) || !env.TESTERS) return say("That doesn't look like a Twitch name. Try again.");
    const rec = await getTester(env, login);
    if (!rec) return say(`I can't find an application for **${login}**. Apply at https://yappi.uk first.`);
    if (rec.status !== "approved") return say("You're on the list but not approved yet. Press the button again once you're approved, hang tight! 💜");
    if (rec.discord && rec.discord !== who.id) return say("That Twitch name is already linked to another Discord account. Ask a mod if that's wrong.");
    rec.discord = who.id;
    await putTester(env, rec);
    const ok = await setTesterRole(env, who.id, true);
    return say(ok ? "You're in! 🎉 You've got the **Tester** role. Say hi in the tester chat and grab Yappi at https://yappi.uk/download"
                  : "You're approved, but I couldn't give you the role. A mod will sort it, sorry!");
  }

  if (i.type === 3) {                                               // a button was clicked
    const [action, login] = String(i.data && i.data.custom_id || "").split(":");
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
    await linkDiscord(env, rec, action === "approve");
    await markThread(env, i.channel_id, rec);
    const line = `${action === "approve" ? "Approved" : "Denied"} by <@${who.id}>`;
    const undo = action === "approve"
      ? [{ type: 1, components: [{ type: 2, style: 2, label: "Undo (deny)", custom_id: "deny:" + login }] }]
      : [{ type: 1, components: [{ type: 2, style: 2, label: "Undo (approve)", custom_id: "approve:" + login }] }];
    return reply({ type: 7, data: { embeds: [applicationEmbed(rec, line)], components: undo, allowed_mentions: { parse: [] } } });
  }

  return reply({ type: 4, data: { flags: EPHEMERAL, content: "Not supported." } });
}
