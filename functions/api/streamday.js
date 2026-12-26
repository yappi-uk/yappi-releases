// POST /api/streamday  (header Authorization: OAuth <twitch user token>)
// Founding tester reward: counts the days a tester goes live with Yappi running.
// The token proves who they are, and Twitch itself tells us they're live right now, so it can't be faked.
// Answers with their count. Only writes when a new day is added (at most once a day per tester).
import { json, getTester, putTester, fromYappi } from "../_lib.js";

const GOALS = { six: 10, twelve: 25 };      // stream days for 6 and 12 months of Premium

export async function onRequestPost({ request, env }) {
  const token = (request.headers.get("authorization") || "").replace(/^(OAuth|Bearer)\s+/i, "").trim();
  if (!token) return json({ ok: false, text: "not logged in" }, 401);
  const v = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + token } });
  if (!v.ok) return json({ ok: false, text: "Twitch login expired" }, 401);
  const who = await v.json();
  if (!(await fromYappi(env, who))) return json({ ok: false, text: "That Twitch login isn't from Yappi" }, 401);
  const login = String(who.login || "").toLowerCase();
  if (!login || !env.TESTERS) return json({ ok: false }, 400);
  const rec = await getTester(env, login);
  if (!rec || rec.status !== "approved") return json({ ok: false, text: "not approved yet", goals: GOALS });

  // is this channel live right now? (asked with their own token, so no secret is needed)
  let live = false, stream = null;
  try {
    const s = await fetch("https://api.twitch.tv/helix/streams?user_id=" + encodeURIComponent(who.user_id),
      { headers: { Authorization: "Bearer " + token, "Client-Id": who.client_id } });
    if (s.ok) { stream = ((await s.json()).data || [])[0] || null; live = !!stream; }
  } catch (e) {}

  const today = new Date().toISOString().slice(0, 10);
  const days = Array.isArray(rec.days) ? rec.days : [];
  let added = false;
  if (live && !days.includes(today)) {
    days.push(today); rec.days = days.slice(-400); rec.stream_days = rec.days.length; added = true;
    await putTester(env, rec);
    try { await liveNow(env, rec, stream, today); } catch (e) {}
  }
  return json({ ok: true, login, live, added, days: days.length, goals: GOALS });
}

// first stream of the day with Yappi open: shout it out in #live-now
async function liveNow(env, rec, stream, today) {
  if (!stream || !env.DISCORD_BOT_TOKEN || await env.TESTERS.get("livepost:" + rec.login + ":" + today)) return;
  const { channelByName, say } = await import("../_staff.js");
  const ch = await channelByName(env, "live-now");
  if (!ch) return;
  await env.TESTERS.put("livepost:" + rec.login + ":" + today, "1", { expirationTtl: 2 * 86400 });
  const name = stream.user_name || rec.login, url = "https://twitch.tv/" + rec.login;
  await say(env, ch.id, { content: `🔴 **${name}** is live with Yappi!` + (rec.discord ? ` (<@${rec.discord}>)` : ""), allowed_mentions: { parse: [] },
    embeds: [{ title: String(stream.title || name).slice(0, 250), url, color: 0x9146ff,
      fields: stream.game_name ? [{ name: "Playing", value: String(stream.game_name).slice(0, 100), inline: true }] : [],
      image: stream.thumbnail_url ? { url: stream.thumbnail_url.replace("{width}", "640").replace("{height}", "360") + "?t=" + Date.now() } : undefined }] });
}
