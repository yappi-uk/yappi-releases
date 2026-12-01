// POST /api/apply  {twitch, email, freq, note}  ->  adds a tester application
import { json, cleanLogin, validLogin, getTester, putTester, limited, notify, owners } from "../_lib.js";
import { postApplication, linkDiscord } from "../_discord.js";

export async function onRequestPost({ request, env }) {
  if (!env.TESTERS) return json({ ok: false, text: "Applications aren't open yet. Try again soon." }, 503);
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, text: "Something went wrong, try again." }, 400); }
  if (b.website) return json({ ok: true, status: "pending" });            // bot trap field
  const login = cleanLogin(b.twitch);
  const email = String(b.email || "").trim().slice(0, 120);
  const freq = String(b.freq || "").slice(0, 40);
  const note = String(b.note || "").trim().slice(0, 500);
  const discordName = String(b.discord || "").trim().replace(/^@/, "").replace(/#0$/, "").toLowerCase().slice(0, 40);
  if (!validLogin(login)) return json({ ok: false, text: "That doesn't look like a Twitch username." }, 400);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, text: "That email doesn't look right." }, 400);
  if (await limited(env, request, "apply", 5)) return json({ ok: false, text: "Too many tries. Please wait an hour." }, 429);

  const old = await getTester(env, login);
  if (old && old.status === "approved") { if (discordName && !old.discord) { old.discord_name = discordName; await linkDiscord(env, old, true); } return json({ ok: true, status: "approved", text: "You're already approved. Download Yappi and log in with Twitch." }); }
  if (old && old.status === "denied") return json({ ok: true, status: "pending", text: "Thanks, we've got your application." });

  const auto = env.AUTO_APPROVE === "1" || owners(env).includes(login);
  const rec = await putTester(env, {
    login, email, freq, note, discord_name: discordName || (old && old.discord_name) || "", discord: (old && old.discord) || "",
    status: auto ? "approved" : "pending",
    applied: (old && old.applied) || new Date().toISOString(),
  });
  if (auto && rec.discord_name) await linkDiscord(env, rec, true);
  if (!old && !(await postApplication(env, rec))) {
    await notify(env, `🧪 **New tester application:** ${login} (streams ${freq || "?"})\nhttps://twitch.tv/${login}` +
      (note ? `\n> ${note.replace(/\n/g, " ")}` : "") + (auto ? "\n✅ Auto-approved" : "\nApprove it: https://yappi.uk/admin"));
  }
  return json({
    ok: true, status: rec.status,
    text: rec.status === "approved"
      ? "You're in! Download Yappi and log in with Twitch."
      : "Thanks! You're on the list. Download Yappi now: it unlocks by itself as soon as you're approved.",
  });
}
