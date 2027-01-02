// /api/admin  (header X-Admin-Key)
//   GET  -> every application
//   POST {login, action: approve|deny|remove|add}
import { json, cleanLogin, validLogin, getTester, decide, sameKey, jiraRelease } from "../_lib.js";
import { limits, LIMITS } from "../_yappiai.js";
import { tick as supportTick } from "../_support.js";
import { registerCommands, devList, fixedDrafts, learnedFaq, removeFaq, forumReview, closePosts } from "../_staff.js";
import { postClaimButton, linkDiscord, postRolesButtons, postApplicationDebug } from "../_discord.js";

function allowed(request, env) {
  return env.ADMIN_KEY && sameKey(request.headers.get("x-admin-key"), env.ADMIN_KEY);
}

export async function onRequestGet({ request, env }) {
  if (!allowed(request, env)) return json({ ok: false }, 401);
  const out = [], ok = {};
  let cursor;
  do {                                  // the mods' decisions, which win over the rest
    const page = await env.TESTERS.list({ prefix: "ok:", cursor });
    for (const k of page.keys) ok[k.name.slice(3)] = k.metadata || {};
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  do {
    const page = await env.TESTERS.list({ prefix: "t:", cursor });
    for (const k of page.keys) {
      const m = { ...(k.metadata || {}), ...(ok[k.name.slice(2)] || {}) };
      if (m.premium === undefined && m.status === "approved") m.premium = ((await getTester(env, k.name.slice(2))) || {}).premium === true;    // saved before v0.3.11
      out.push({ login: k.name.slice(2), ...m });
    }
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
  if (b.action === "ai_limits") {                       // the free / Premium numbers, changeable here without an app update
    if (b.set) {
      const cur = await limits(env), top = { free_replies: 1000, per_viewer: 100, free_usd: 5, premium_usd: 10, premium_max: 10, owner_usd: 20, site_usd: 50 };
      for (const k of Object.keys(LIMITS)) { const v = parseFloat(b.set[k]); if (Number.isFinite(v) && v >= 0) cur[k] = Math.min(top[k], k === "free_replies" || k === "per_viewer" ? Math.round(v) : v); }
      await env.TESTERS.put("cfg:ai", JSON.stringify(cur));
      return json({ ok: true, limits: cur });
    }
    return json({ ok: true, limits: await limits(env) });
  }
  if (b.action === "ai_usage" && env.DB) {             // YAPD-31: what Yappi AI costs, by day, channel and job
    const since = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10), day = new Date().toISOString().slice(0, 10);
    const job = `CASE WHEN model LIKE 'whisper%' THEN 'hearing' WHEN model LIKE '%+vision' THEN 'looks'
      WHEN model LIKE '%+discord' THEN 'discord bot' WHEN model LIKE '%+ask' THEN 'ask yappi' WHEN model LIKE '%+check' THEN 'reply checks'
      WHEN model LIKE '%+chime' THEN 'joining in' WHEN model LIKE '%+learn' THEN 'remembering people' WHEN model LIKE '%+mod' THEN 'chat check'
      WHEN model LIKE '%+order' THEN 'plain-English commands' WHEN model LIKE '%+fun' THEN 'games and redeems' ELSE 'chat' END`;
    const [days, chans, jobs, models, split] = await env.DB.batch([
      env.DB.prepare("SELECT day, SUM(calls) AS calls, SUM(searches) AS searches, SUM(usd) AS usd FROM usage WHERE day >= ? GROUP BY day ORDER BY day DESC").bind(since),
      env.DB.prepare(`SELECT login, SUM(CASE WHEN day = ? THEN usd ELSE 0 END) AS today, SUM(usd) AS usd, SUM(calls) AS calls,
        SUM(CASE WHEN ${job} = 'chat' THEN calls ELSE 0 END) AS chat, SUM(CASE WHEN ${job} = 'looks' THEN calls ELSE 0 END) AS looks,
        SUM(CASE WHEN ${job} = 'hearing' THEN tok_in ELSE 0 END) AS secs, SUM(searches) AS searches
        FROM usage WHERE day >= ? GROUP BY login ORDER BY usd DESC LIMIT 100`).bind(day, since),
      env.DB.prepare(`SELECT ${job} AS job, SUM(calls) AS calls, SUM(usd) AS usd FROM usage WHERE day >= ? GROUP BY job ORDER BY usd DESC`).bind(since),
      env.DB.prepare("SELECT model, SUM(calls) AS calls, SUM(tok_in) AS tin, SUM(tok_out) AS tout, SUM(usd) AS usd FROM usage WHERE day >= ? GROUP BY model ORDER BY usd DESC").bind(since),
      env.DB.prepare("SELECT day, login, SUM(calls) AS calls, SUM(searches) AS searches, SUM(usd) AS usd FROM usage WHERE day >= ? GROUP BY day, login ORDER BY day DESC, usd DESC LIMIT 500").bind(since),
    ]);
    return json({ ok: true, cap: (await limits(env)).site_usd, days: days.results, channels: chans.results, jobs: jobs.results, models: models.results, split: split.results });
  }
  if (b.action === "ratings" && env.DB) {               // YAPD-33: thumbs up / down on bot replies
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, login TEXT,
      good INTEGER, reply TEXT, context TEXT, model TEXT)`).run();
    const where = b.only === "bad" ? "WHERE good = 0" : b.only === "good" ? "WHERE good = 1" : "";
    const [list, tally] = await env.DB.batch([
      env.DB.prepare(`SELECT id, at, login, good, reply, context, model FROM ratings ${where} ORDER BY id DESC LIMIT 100`),
      env.DB.prepare("SELECT SUM(good) AS up, SUM(1 - good) AS down FROM ratings WHERE at >= ?").bind(new Date(Date.now() - 7 * 864e5).toISOString()),
    ]);
    return json({ ok: true, ratings: list.results, week: tally.results[0] });
  }
  if (b.action === "rating_delete" && env.DB) {
    await env.DB.prepare("DELETE FROM ratings WHERE id = ?").bind(parseInt(b.id, 10) || 0).run();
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
  if (b.action === "other_apps") {      // Twitch logins from apps that aren't Yappi (see fromYappi in _lib.js)
    const l = await env.TESTERS.list({ prefix: "cid:" });
    const apps = [];
    for (const k of l.keys) apps.push({ id: k.name.slice(4), ...JSON.parse((await env.TESTERS.get(k.name)) || "{}") });
    return json({ ok: true, enforce: String(env.APP_CHECK || "").toLowerCase() === "enforce", apps });
  }
  if (b.action === "dev_list") return json({ ok: true, items: await devList(env) });    // the bugs and to-dos mods sent from Discord
  if (b.action === "dev_done" && String(b.key || "").startsWith("dev:")) { await env.TESTERS.delete(String(b.key)); return json({ ok: true }); }
  if (b.action === "test_application")      // posts a pretend application, to check the buttons and tags work
    return json(await postApplicationDebug(env, { login: "test_application", status: "pending", applied: new Date().toISOString(), freq: "weekly", note: "Test post from /admin. Press Deny, then delete this post." }));
  if (b.action === "post_roles") return json({ ok: await postRolesButtons(env, String(b.channel || "").replace(/\D/g, "")) });
  if (b.action === "post_claim") return json({ ok: await postClaimButton(env, String(b.channel || "").replace(/\D/g, "")) });
  const login = cleanLogin(b.login);
  if (!validLogin(login)) return json({ ok: false, text: "bad username" }, 400);
  // the web bot checks access every 10 minutes; forget its last answer so a change counts straight away
  const recheck = () => env.WEB ? env.WEB.prepare("DELETE FROM state WHERE k='access' AND uid IN (SELECT uid FROM channels WHERE login=?)").bind(login).run().catch(() => {}) : null;
  if (b.action === "remove") { await env.TESTERS.delete("t:" + login); await env.TESTERS.delete("ok:" + login); await recheck(); return json({ ok: true }); }
  if (b.action === "premium") {          // v0.3.2: switch Premium on or off for a channel (the app picks it up within a few hours, or on restart)
    const rec = await getTester(env, login);
    if (!rec) return json({ ok: false, text: "not on the list" }, 404);
    if (rec.status !== "denied") rec.status = "approved";          // only approved channels have this button; the copy read here can be a minute old
    rec.premium = !!b.on; await decide(env, rec);
    return json({ ok: true, tester: rec });
  }
  const status = { approve: "approved", add: "approved", deny: "denied" }[b.action];
  if (!status) return json({ ok: false, text: "bad action" }, 400);
  const rec = (await getTester(env, login)) || { login, applied: new Date().toISOString() };
  rec.status = status;
  await decide(env, rec);
  await linkDiscord(env, rec, status === "approved");
  await recheck();
  return json({ ok: true, tester: rec });
}

