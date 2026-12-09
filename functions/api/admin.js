// /api/admin  (header X-Admin-Key)
//   GET  -> every application
//   POST {login, action: approve|deny|remove|add}
import { json, cleanLogin, validLogin, getTester, putTester, sameKey, jiraRelease } from "../_lib.js";
import { tick as supportTick } from "../_support.js";
import { registerCommands, devList, fixedDrafts, learnedFaq, removeFaq, forumReview, closePosts } from "../_staff.js";
import { postClaimButton, linkDiscord, postRolesButtons, postApplicationDebug } from "../_discord.js";

function allowed(request, env) {
  return env.ADMIN_KEY && sameKey(request.headers.get("x-admin-key"), env.ADMIN_KEY);
}

export async function onRequestGet({ request, env }) {
  if (!allowed(request, env)) return json({ ok: false }, 401);
  const out = [];
  let cursor;
  do {
    const page = await env.TESTERS.list({ prefix: "t:", cursor });
    for (const k of page.keys) out.push({ login: k.name.slice(2), ...(k.metadata || {}) });
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  out.sort((a, b) => (a.status === "pending" ? -1 : 0) - (b.status === "pending" ? -1 : 0) || String(b.applied).localeCompare(String(a.applied)));
  return json({ ok: true, testers: out });
}

export async function onRequestPost({ request, env }) {
  if (!allowed(request, env)) return json({ ok: false }, 401);
  const b = await request.json().catch(() => ({}));
  if (b.action === "words_list" && env.DB) {            // words chat taught the bot: approve them for every channel, or delete
    const r = await env.DB.prepare("SELECT term, meaning, channel, status, by, added FROM words WHERE channel = '*' ORDER BY status = 'pending' DESC, added DESC LIMIT 200").all();
    return json({ ok: true, words: r.results });
  }
  if ((b.action === "word_approve" || b.action === "word_delete") && env.DB) {
    const term = String(b.term || "").toLowerCase().slice(0, 30);
    if (b.action === "word_approve") await env.DB.prepare("UPDATE words SET status = 'live', meaning = COALESCE(?, meaning) WHERE term = ? AND channel = '*'")
      .bind(b.meaning ? String(b.meaning).slice(0, 80) : null, term).run();
    else await env.DB.prepare("DELETE FROM words WHERE term = ? AND (channel = '*' OR ? = 1)").bind(term, b.everywhere ? 1 : 0).run();
    return json({ ok: true });
  }
  if (b.action === "post_message" || b.action === "delete_message") {   // post (or remove) a message as the Yappi bot
    const ch = String(b.channel || "").replace(/\D/g, ""), auth = { Authorization: "Bot " + env.DISCORD_BOT_TOKEN };
    if (b.action === "delete_message") {
      const r = await fetch(`https://discord.com/api/v10/channels/${ch}/messages/${String(b.id || "").replace(/\D/g, "")}`,
        { method: "DELETE", headers: auth }).catch(() => null);
      return json({ ok: !!(r && (r.ok || r.status === 204)) });
    }
    // an image (a picture banner) goes as its own embed; text keeps link previews off
    const body = b.image ? { embeds: [{ image: { url: String(b.image) }, color: 0x8b5cf6 }] }
                         : { content: String(b.content || "").slice(0, 2000), allowed_mentions: { parse: [] }, flags: 4 };
    const r = await fetch(`https://discord.com/api/v10/channels/${ch}/messages`, {
      method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = r && r.ok ? await r.json().catch(() => ({})) : {};
    return json({ ok: !!(r && r.ok), status: r ? r.status : 0, id: d.id || "" });
  }
  if (b.action === "support_tick") return json(await supportTick(env));
  if (b.action === "fixed_drafts") {                  // from Post to Discord: Discord drafts, plus Jira tickets named in the notes
    const jira = await jiraRelease(env, String(b.version || ""), String(b.notes || "")).catch(() => []);
    return json({ ...(await fixedDrafts(env, String(b.version || ""), String(b.notes || ""))), jira });
  }
  if (b.action === "faq_list") return json({ ok: true, faq: await learnedFaq(env) });
  if (b.action === "faq_remove") return json({ ok: true, faq: await removeFaq(env, b.index) });
  if (b.action === "register_commands") return json(await registerCommands(env));     // adds /ask, Answer this, etc. to Discord
  if (b.action === "forum_review") return json({ ok: true, posts: await forumReview(env, b.forum ? [String(b.forum)] : undefined) });          // open forum posts, to tidy up
  if (b.action === "close_posts") return json({ ok: true, done: await closePosts(env, b.ids, b.note, b.tag) });   // close (archive) posts that are done
  if (b.action === "dev_list") return json({ ok: true, items: await devList(env) });    // the bugs and to-dos mods sent from Discord
  if (b.action === "dev_done" && String(b.key || "").startsWith("dev:")) { await env.TESTERS.delete(String(b.key)); return json({ ok: true }); }
  if (b.action === "test_application")      // posts a pretend application, to check the buttons and tags work
    return json(await postApplicationDebug(env, { login: "test_application", status: "pending", applied: new Date().toISOString(), freq: "weekly", note: "Test post from /admin. Press Deny, then delete this post." }));
  if (b.action === "post_roles") return json({ ok: await postRolesButtons(env, String(b.channel || "").replace(/\D/g, "")) });
  if (b.action === "post_claim") return json({ ok: await postClaimButton(env, String(b.channel || "").replace(/\D/g, "")) });
  const login = cleanLogin(b.login);
  if (!validLogin(login)) return json({ ok: false, text: "bad username" }, 400);
  if (b.action === "remove") { await env.TESTERS.delete("t:" + login); return json({ ok: true }); }
  const status = { approve: "approved", add: "approved", deny: "denied" }[b.action];
  if (!status) return json({ ok: false, text: "bad action" }, 400);
  const rec = (await getTester(env, login)) || { login, applied: new Date().toISOString() };
  rec.status = status;
  await putTester(env, rec);
  await linkDiscord(env, rec, status === "approved");
  return json({ ok: true, tester: rec });
}

