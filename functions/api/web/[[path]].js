// /api/web/* : everything the yappi.uk dashboard, the viewer page, the song player and Twitch talk to.
import { json, limited, fromYappi } from "../../_lib.js";
import {
  db, channel, channelByLogin, saveCfg, defaults, getState, setState, delState, helix, say, timeout, clearChat, shoutout,
  userByLogin, saveUserToken, botAccount, allowed, subscribeAll, STREAMER_SCOPES, eventsubSecret, hmacHex, onEvent,
  giveaway, pickWinner, songQueue, nowSong, skipSong, ytPlaylist, received, mergeObj, mergeList, mergeWords, stillAllowed, webAllowed, deleteChannel, money,
  ytFind, addSong, music, musicDo
} from "../../_web.js";
import { mediaList, mediaAdd, mediaRemove, mediaFile } from "../../_media.js";
import { cleanOverlay, overlayPoll, overlayKey, overlayLink, overlayHot, addAlert, goalsNow, tiltCheck, playing, layouts, layoutSave, layoutRemove } from "../../_overlay.js";

const now = () => Date.now();
const COOKIE = "yweb";
const html = (title, text, link) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><body style="font:16px Inter,system-ui;background:#0d0b14;color:#ece9f5;display:grid;place-items:center;min-height:90vh;text-align:center;margin:0">
<div style="max-width:420px;padding:24px"><h1 style="font-size:24px">${title}</h1><p style="color:#b7b1c9;line-height:1.5">${text}</p>${link || ""}</div></body>`,
  { headers: { "content-type": "text/html; charset=utf-8" } });
const btn = (href, label) => `<a href="${href}" style="display:inline-block;margin-top:12px;padding:12px 18px;border-radius:12px;background:#8b5cf6;color:#fff;text-decoration:none;font-weight:600">${label}</a>`;

// ------------------------------------------------------------------ sessions
function cookie(request, name) {
  const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : "";
}
async function session(env, request) {
  const sid = cookie(request, COOKIE);
  if (!sid) return null;
  const s = await env.WEB.prepare("SELECT * FROM sessions WHERE sid=? AND expires>?").bind(sid, now()).first();
  return s ? { ...s, mods: JSON.parse(s.mods || "[]") } : null;
}
// what this person may do in channel uid: "owner", "mod" or null
async function roleIn(env, s, uid) {
  if (!s || !uid) return null;
  if (s.user_id === uid) return "owner";
  return s.mods.includes(uid) && await stillMod(env, s, uid) ? "mod" : null;
}
// The mod list is read at sign in, so ask Twitch again every 5 minutes (with the streamer's login) whether they still mod here.
// If Twitch can't answer, the last yes counts for a day, so a Twitch problem doesn't lock mods out mid-stream.
const SESSION_MS = 30 * 86400000;
async function stillMod(env, s, uid) {
  const k = "mod:" + s.user_id, signedIn = s.expires - SESSION_MS;
  let c = await getState(env, uid, k, null);
  if (!c || c.at < signedIn) c = { ok: true, yes: signedIn, at: signedIn };
  if (now() - c.at < 5 * 60000) return c.ok;
  const r = await helix(env, uid, "GET", `/moderation/moderators?broadcaster_id=${uid}&user_id=${s.user_id}`).catch(() => ({ ok: false }));
  if (r.ok) { const ok = (r.data.data || []).length > 0; c = { ok, yes: ok ? now() : c.yes, at: now() }; }
  else c = { ok: c.ok && now() - c.yes < 86400000, yes: c.yes, at: now() };
  await setState(env, uid, k, c);
  return c.ok;
}

// ------------------------------------------------------------------ Twitch sign in
async function login(env, request, url) {
  const redirect = url.origin + "/api/web/login";
  const code = url.searchParams.get("code"), st = url.searchParams.get("state");
  if (url.searchParams.get("error")) return Response.redirect(url.origin + "/dash/", 302);
  if (!code) {
    const as = url.searchParams.get("as") === "mod" ? "mod" : "streamer";
    const s = crypto.randomUUID();
    await env.TESTERS.put("weblogin:" + s, as, { expirationTtl: 600 });
    const q = new URLSearchParams({ client_id: env.TWITCH_BOT_CLIENT_ID, redirect_uri: redirect, response_type: "code", state: s,
      scope: as === "mod" ? "user:read:moderated_channels" : STREAMER_SCOPES });
    return Response.redirect("https://id.twitch.tv/oauth2/authorize?" + q, 302);
  }
  const as = st && await env.TESTERS.get("weblogin:" + st);
  if (!as) return html("That link ran out", "Start again from the sign in page.", btn("/dash/", "Sign in"));
  await env.TESTERS.delete("weblogin:" + st);
  const r = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST", body: new URLSearchParams({
    client_id: env.TWITCH_BOT_CLIENT_ID, client_secret: env.TWITCH_BOT_CLIENT_SECRET, code, grant_type: "authorization_code", redirect_uri: redirect }) });
  if (!r.ok) return html("Sign in didn't work", "Twitch said " + r.status + ". Please try again.", btn("/dash/", "Try again"));
  const tok = await r.json();
  const v = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + tok.access_token } }).then(x => x.json());
  const login = String(v.login || "").toLowerCase(), user_id = v.user_id;
  if (!user_id) return html("Sign in didn't work", "Please try again.", btn("/dash/", "Try again"));

  let mods = [];
  if (as === "streamer") {
    if (!(await webAllowed(env, login)))
      return html("Not approved yet", "Ask for access on the home page and you'll get in once you're approved.", btn("/#apply", "Get access"));
    await saveUserToken(env, user_id, { access: tok.access_token, refresh: tok.refresh_token, expires: now() + (tok.expires_in || 3600) * 1000, scopes: tok.scope });
    const had = await env.WEB.prepare("SELECT uid FROM channels WHERE uid=?").bind(user_id).first();
    if (!had) await env.WEB.prepare("INSERT INTO channels (uid,login,cfg,created) VALUES (?,?,?,?)").bind(user_id, login, JSON.stringify(defaults(login)), now()).run();
    else await env.WEB.prepare("UPDATE channels SET login=? WHERE uid=?").bind(login, user_id).run();
    const b = await botAccount(env);
    if (b) await helix(env, user_id, "POST", `/moderation/moderators?broadcaster_id=${user_id}&user_id=${b.user_id}`);   // the bot needs mod to keep chat clean
    const subs = await subscribeAll(env, user_id, url.origin);
    await setState(env, user_id, "subs", { at: now(), ...subs });
  } else {
    // which Yappi channels does this person mod?
    let cursor = "", ids = [];
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`https://api.twitch.tv/helix/moderation/channels?user_id=${user_id}&first=100${cursor ? "&after=" + cursor : ""}`,
        { headers: { "Client-Id": env.TWITCH_BOT_CLIENT_ID, Authorization: "Bearer " + tok.access_token } });
      if (!res.ok) break;
      const d = await res.json();
      ids = ids.concat((d.data || []).map(x => x.broadcaster_id));
      cursor = d.pagination && d.pagination.cursor;
      if (!cursor) break;
    }
    if (ids.length) {
      const marks = ids.map(() => "?").join(",");
      mods = ((await env.WEB.prepare(`SELECT uid FROM channels WHERE uid IN (${marks})`).bind(...ids).all()).results || []).map(x => x.uid);
    }
  }
  const sid = crypto.randomUUID() + crypto.randomUUID();
  await env.WEB.prepare("INSERT INTO sessions (sid,user_id,login,mods,expires) VALUES (?,?,?,?,?)").bind(sid, user_id, login, JSON.stringify(mods), now() + SESSION_MS).run();
  await env.WEB.prepare("DELETE FROM sessions WHERE expires<?").bind(now()).run();
  return new Response(null, { status: 302, headers: { location: url.origin + (as === "mod" ? "/dash/mod.html" : "/dash/"),
    "set-cookie": `${COOKIE}=${sid}; Path=/; Max-Age=${30 * 86400}; HttpOnly; Secure; SameSite=Lax` } });
}

// ------------------------------------------------------------------ Twitch events come in here
async function eventsub(env, request) {
  const body = await request.text();
  const id = request.headers.get("twitch-eventsub-message-id") || "", ts = request.headers.get("twitch-eventsub-message-timestamp") || "";
  const sig = request.headers.get("twitch-eventsub-message-signature") || "";
  const want = "sha256=" + await hmacHex(await eventsubSecret(env), id + ts + body);
  if (sig !== want) return new Response("bad signature", { status: 403 });
  if (Math.abs(now() - Date.parse(ts)) > 10 * 60000) return new Response("old", { status: 403 });
  const kind = request.headers.get("twitch-eventsub-message-type");
  const d = JSON.parse(body);
  if (kind === "webhook_callback_verification") return new Response(d.challenge, { headers: { "content-type": "text/plain" } });
  if (kind === "revocation") return new Response("ok");
  // Twitch can send the same message twice: handle each once
  const fresh = await env.WEB.prepare("INSERT OR IGNORE INTO seen (id, at) VALUES (?, ?)").bind(id, now()).run();
  if (!fresh.meta || !fresh.meta.changes) return new Response("dup");
  if (Math.random() < 0.02) await env.WEB.prepare("DELETE FROM seen WHERE at<?").bind(now() - 3600000).run();
  try { await onEvent(env, d.subscription.type, d.event); } catch (e) { console.log("event failed", e && e.stack || e); }
  return new Response("ok");
}

// ------------------------------------------------------------------ the dashboard's data
const TESTS = { follow: ["PixelPanda", "", ""], sub: ["StarlitSam", "", ""], resub: ["kaizo_kev", 7, "Love the streams!"], gift: ["pixelmia", 5, ""], bits: ["moonbyte", 100, "Let's go!"],
  raid: ["NiceTryCal", 42, ""], donation: ["PixelPanda", "£5", "This is just a test 💜"] };
const OWNER_ONLY = ["overlay", "on", "paused", "ads", "golive", "page", "playerKey"];
async function channelInfo(env, ch, role) {
  const uid = ch.uid;
  const live = await getState(env, uid, "live", null);
  const subs = await getState(env, uid, "subs", null);
  const since = now() - 86400000;
  const st = await env.WEB.prepare("SELECT COUNT(*) msgs, COUNT(DISTINCT user) chatters, SUM(CASE WHEN tag<>'' THEN 1 ELSE 0 END) stopped FROM logs WHERE uid=? AND at>?").bind(uid, since).first();
  const b = await botAccount(env);
  const cfg = { ...ch.cfg };
  if (role !== "owner") { delete cfg.golive; delete cfg.playerKey; delete cfg.overlay; }
  let stream = null;      // live now: how long, viewers, title and game for Home
  if (live) {
    const r = await helix(env, "app", "GET", "/streams?user_id=" + uid).catch(() => null);
    const x = r && r.ok && r.data.data && r.data.data[0];
    stream = { since: x ? Date.parse(x.started_at) : live.since, viewers: x ? x.viewer_count : null, title: x ? x.title : "", game: x ? x.game_name : "" };
  }
  const events = (await getState(env, uid, "events", [])).slice(0, 15);
  let info = null;        // title and game, for Home's "Stream info" (shown live or not)
  { const r = await helix(env, "app", "GET", "/channels?broadcaster_id=" + uid).catch(() => null); const x = r && r.ok && r.data.data && r.data.data[0]; if (x) info = { title: x.title || "", game: x.game_name || "" }; }
  return { uid, login: ch.login, role, cfg, live: !!live, stream, events, info, app: now() - ch.app_seen < 150000, bot: b ? b.login : "",
    stats: { msgs: st.msgs || 0, chatters: st.chatters || 0, stopped: st.stopped || 0 }, subsOk: subs ? subs.ok : null, rewardsOk: subs ? subs.rewardsOk !== false : null, me: role };
}

async function donateKey(env, uid, login) {      // the same key the app uses (/api/donate/register)
  await env.WEB.prepare("CREATE TABLE IF NOT EXISTS donate_keys (key TEXT PRIMARY KEY, uid TEXT UNIQUE, login TEXT, created INTEGER)").run();
  await env.WEB.prepare("INSERT OR IGNORE INTO donate_keys (key,uid,login,created) VALUES (?,?,?,?)")
    .bind((crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "").slice(0, 32), uid, login, now()).run();
  return (await env.WEB.prepare("SELECT key FROM donate_keys WHERE uid=?").bind(uid).first()).key;
}

// saved playlists: the one in use is the "backup playlist" in the settings
async function plists(env, ch) {
  const l = await getState(env, ch.uid, "plists", null), s = ch.cfg.songs;
  return l || ((s.backupIds || []).length ? [{ id: "first1", name: "My playlist", link: s.backup || "", ids: s.backupIds }] : []);
}
async function plistUse(env, ch, x) { ch.cfg.songs = { ...ch.cfg.songs, backup: x.link, backupIds: x.ids }; await saveCfg(env, ch.uid, ch.cfg); }
async function action(env, ch, role, s, d, origin) {
  const uid = ch.uid, cfg = ch.cfg;
  const target = async () => { const u = d.user ? await userByLogin(env, d.user) : null; if (!u) throw new Error("Couldn't find " + (d.user || "that person")); return u; };
  switch (d.do) {
    case "timeout": { const u = await target(); const r = await timeout(env, uid, u.id, Math.min(1209600, +d.secs || 600), "Timed out by " + s.login); return { ok: r.ok }; }
    case "ban": { const u = await target(); const r = await timeout(env, uid, u.id, 0, "Banned by " + s.login); return { ok: r.ok }; }
    case "shoutout": return { ok: await shoutout(env, uid, d.user, cfg) };
    case "permit":
      await setState(env, uid, "permit:" + String(d.user || "").toLowerCase(), now() + 60000);
      await say(env, uid, `@${d.user} you can post one link in the next 60 seconds`); return { ok: true };
    case "clear": return { ok: (await clearChat(env, uid)).ok };
    case "say": return { ok: await say(env, uid, String(d.text || "").slice(0, 450)) };
    case "title": {
      const body = {};
      if (d.title) body.title = String(d.title).slice(0, 140);
      if (d.game) {
        const g = await helix(env, "app", "GET", "/search/categories?first=1&query=" + encodeURIComponent(d.game));
        const hit = g.ok && g.data.data && g.data.data[0];
        if (!hit) return { ok: false, error: "Couldn't find that game" };
        body.game_id = hit.id;
      }
      const r = await helix(env, uid, "PATCH", "/channels?broadcaster_id=" + uid, body);
      return { ok: r.ok, error: r.ok ? "" : "Twitch said no (" + r.status + ")" };
    }
    case "ad": { const r = await helix(env, uid, "POST", "/channels/commercial", { broadcaster_id: uid, length: Math.min(180, +d.secs || 60) }); return { ok: r.ok, error: r.ok ? "" : (r.data.message || "Ads only work while live") }; }
    case "poll": {
      const choices = (d.choices || []).map(t => ({ title: String(t).slice(0, 25) })).filter(c => c.title).slice(0, 5);
      const r = await helix(env, uid, "POST", "/polls", { broadcaster_id: uid, title: String(d.title || "").slice(0, 60), choices, duration: Math.min(1800, Math.max(15, +d.secs || 120)) });
      return { ok: r.ok, error: r.ok ? "" : (r.data.message || "Polls need affiliate or partner") };
    }
    case "prediction": {
      const outcomes = (d.choices || []).map(t => ({ title: String(t).slice(0, 25) })).filter(c => c.title).slice(0, 10);
      const r = await helix(env, uid, "POST", "/predictions", { broadcaster_id: uid, title: String(d.title || "").slice(0, 45), outcomes, prediction_window: Math.min(1800, Math.max(30, +d.secs || 120)) });
      return { ok: r.ok, error: r.ok ? "" : (r.data.message || "Predictions need affiliate or partner") };
    }
    case "gw_start": {
      await env.WEB.prepare("DELETE FROM entries WHERE uid=? AND kind='gw'").bind(uid).run();
      await setState(env, uid, "giveaway", { state: "open", prize: String(d.prize || "").slice(0, 80), winner: "" });
      await say(env, uid, `Giveaway time! Type !join to enter${d.prize ? " for " + String(d.prize).slice(0, 80) : ""}`);
      return { ok: true };
    }
    case "gw_pick": return { ok: true, winner: await pickWinner(env, ch) };
    case "gw_reset": await setState(env, uid, "giveaway", { state: "ready", prize: "", winner: "" }); await env.WEB.prepare("DELETE FROM entries WHERE uid=? AND kind='gw'").bind(uid).run(); return { ok: true };
    case "q_open": case "q_close":
      await setState(env, uid, "queue", { open: d.do === "q_open" });
      await say(env, uid, d.do === "q_open" ? "The queue is open! Type !queue to get in line" : "The queue is closed");
      return { ok: true };
    case "q_next": {
      const first = await env.WEB.prepare("SELECT user FROM entries WHERE uid=? AND kind='q' ORDER BY w DESC, at LIMIT 1").bind(uid).first();
      const cur = await getState(env, uid, "queue_now", "");
      if (cur) await env.WEB.prepare("DELETE FROM entries WHERE uid=? AND kind='q' AND user=?").bind(uid, cur).run();
      const next = await env.WEB.prepare("SELECT user FROM entries WHERE uid=? AND kind='q' ORDER BY w DESC, at LIMIT 1").bind(uid).first();
      await setState(env, uid, "queue_now", next ? next.user : "");
      if (next) await say(env, uid, `@${next.user} you're up!`);
      return { ok: true, first: first && first.user };
    }
    case "q_remove": await env.WEB.prepare("DELETE FROM entries WHERE uid=? AND kind='q' AND user=?").bind(uid, d.user).run(); return { ok: true };
    case "counter": {
      const c = (cfg.counters || []).find(x => x.key === d.key);
      if (!c) return { ok: false };
      c.val = d.set !== undefined ? Math.max(0, +d.set || 0) : Math.max(0, c.val + (+d.by || 0));
      await saveCfg(env, uid, cfg); return { ok: true, val: c.val };
    }
    case "song_skip": await skipSong(env, uid); return { ok: true };
    case "song_remove": await env.WEB.prepare("DELETE FROM songs WHERE uid=? AND id=?").bind(uid, +d.id).run(); return { ok: true };
    case "song_clear": await env.WEB.prepare("UPDATE songs SET done=1 WHERE uid=? AND done=0").bind(uid).run(); return { ok: true };
    case "song_prev": await musicDo(env, uid, "prev"); return { ok: true };
    case "music_set": {
      const m = await music(env, uid);
      if (Number.isFinite(d.vol)) m.vol = Math.max(0, Math.min(100, Math.round(d.vol)));
      if (typeof d.shuffle === "boolean") m.shuffle = d.shuffle;
      await setState(env, uid, "mus", m); return { ok: true };
    }
    case "song_find": { const q = String(d.q || "").trim(); return { ok: true, found: q ? await ytFind(env, q) : [] }; }
    case "song_add": {
      if (!/^[\w-]{11}$/.test(d.vid || "")) return { ok: false, error: "That isn't a YouTube video" };
      if ((await songQueue(env, uid)).length >= 50) return { ok: false, error: "The queue is full" };
      const i = await addSong(env, uid, d.vid, s.login, !!d.first);
      return i ? { ok: true, title: i.title } : { ok: false, error: "Couldn't load that video" };
    }
    case "plist_add": {
      const l = await plists(env, ch), ids = await ytPlaylist(env, d.link || "");
      if (!ids.length) return { ok: false, error: "Couldn't read that playlist. Make sure it's Public or Unlisted on YouTube." };
      if (l.length >= 10) return { ok: false, error: "You can keep 10 playlists. Remove one first." };
      const x = { id: Math.random().toString(36).slice(2, 10), name: String(d.name || "").trim().slice(0, 40) || "Playlist " + (l.length + 1), link: String(d.link).slice(0, 300), ids };
      l.push(x); await setState(env, uid, "plists", l); await plistUse(env, ch, x);
      return { ok: true, n: ids.length };
    }
    case "plist_use": { const x = (await plists(env, ch)).find(y => y.id === d.id); if (!x) return { ok: false }; await plistUse(env, ch, x); await musicDo(env, uid, "list"); return { ok: true }; }
    case "plist_rm": {
      const l = await plists(env, ch), x = l.find(y => y.id === d.id), rest = l.filter(y => y.id !== d.id);
      await setState(env, uid, "plists", rest);
      if (x && ch.cfg.songs.backup === x.link) await plistUse(env, ch, rest[0] || { link: "", ids: [] });
      return { ok: true };
    }
    case "media_rm": if (role !== "owner") return { ok: false, error: "Only the streamer can do that" }; return mediaRemove(env, uid, d.ref);
    case "layout_save": if (role !== "owner") return { ok: false }; return layoutSave(env, uid, ch.cfg.overlay, d.name, d.id);
    case "layout_rm": if (role !== "owner") return { ok: false }; return layoutRemove(env, uid, d.id);
    case "layout_get": { const x = role === "owner" && (await layouts(env, uid)).find(y => y.id === d.id); return x ? { ok: true, o: cleanOverlay(x.o) } : { ok: false, error: "That layout is gone" }; }
    case "song_pause": { const p = await getState(env, uid, "song_paused", false); await setState(env, uid, "song_paused", !p); return { ok: true, paused: !p }; }
    case "playlist": {
      const ids = await ytPlaylist(env, d.link);
      cfg.songs.backup = String(d.link || ""); cfg.songs.backupIds = ids;
      await saveCfg(env, uid, cfg); return { ok: true, n: ids.length };
    }
    case "resubscribe": { const r = await subscribeAll(env, uid, origin); await setState(env, uid, "subs", { at: now(), ...r }); return r; }
    case "donation_test": {   // a pretend £5 donation: the app shows the alert, or the web bot says thanks if the app is closed
      if (role !== "owner") return { ok: false, error: "Only the streamer can test donations" };
      await received(env, uid, "test", crypto.randomUUID(), "Test donation", 5, "GBP", "This is just a test 💜");
      return { ok: true, app: now() - ch.app_seen < 150000 };
    }
    case "overlay_test": {      // shows in OBS within a few seconds, with a made-up name
      if (role !== "owner") return { ok: false, error: "Only the streamer can test alerts" };
      if (!TESTS[d.kind]) return { ok: false };
      if (now() - ch.app_seen < 150000) return { ok: false, error: "The Yappi app is open, so it's showing your alerts. Close it to use this one." };
      const seen = await getState(env, uid, "seen_ov", 0), quick = now() - await getState(env, uid, "hot", 0) < 600000;
      await overlayHot(env, uid);
      const t = [...TESTS[d.kind]]; if (Number(d.amount) > 0) t[1] = (d.kind === "donation" ? "£" : "") + Math.min(1e7, Number(d.amount));       // testing a bigger alert
      await addAlert(env, uid, d.kind, ...t);
      return { ok: true, inObs: now() - seen < 150000, quick };
    }
    case "overlay_newkey":
      if (role !== "owner") return { ok: false, error: "Only the streamer can do that" };
      await overlayKey(env, uid, true); await delState(env, uid, "seen_ov");
      return { ok: true };
    case "goal_zero":
      if (role !== "owner") return { ok: false, error: "Only the streamer can do that" };
      await setState(env, uid, d.kind === "bits" ? "g:bits" : "g:don", 0);
      return { ok: true };
    case "deleteme": {      // Settings › Delete my data (the streamer only, typed confirmation)
      if (role !== "owner") return { ok: false, error: "Only the streamer can delete the channel's data" };
      if (String(d.confirm || "").toLowerCase() !== String(ch.login).toLowerCase()) return { ok: false, error: "Type your channel name to confirm" };
      return await deleteChannel(env, uid);
    }
    case "app": {   // music, scenes and other things only the app can do: it picks them up within a few seconds
      if (!["music_toggle", "music_skip", "scene_next", "death_up"].includes(d.what)) return { ok: false };
      if (d.what === "scene_next" && role !== "owner") return { ok: false, error: "Only the streamer can change scenes" };      // mods never switch scenes
      await env.WEB.prepare("INSERT INTO actions (uid,what,at) VALUES (?,?,?)").bind(uid, d.what, now()).run();
      return { ok: true, app: now() - ch.app_seen < 150000 };
    }
  }
  return { ok: false, error: "unknown" };
}

async function fun(env, uid) {
  const gw = await giveaway(env, uid);
  const n = (await env.WEB.prepare("SELECT COUNT(*) n FROM entries WHERE uid=? AND kind='gw'").bind(uid).first()).n;
  const q = await getState(env, uid, "queue", { open: false });
  const qlist = ((await env.WEB.prepare("SELECT user, w FROM entries WHERE uid=? AND kind='q' ORDER BY w DESC, at LIMIT 30").bind(uid).all()).results || []);
  const quotes = ((await env.WEB.prepare("SELECT n, text, by FROM quotes WHERE uid=? ORDER BY n DESC LIMIT 5").bind(uid).all()).results || []);
  const qn = (await env.WEB.prepare("SELECT COUNT(*) n FROM quotes WHERE uid=?").bind(uid).first()).n;
  return { giveaway: { ...gw, entries: n }, queue: { open: !!q.open, now: await getState(env, uid, "queue_now", ""), list: qlist }, quotes, quoteCount: qn };
}

// tidy the lists the dashboard sends
const cleanCommands = l => (l || []).slice(0, 200).map(c => ({ name: String(c.name || "").toLowerCase().replace(/\s+/g, "").replace(/^(?!!)/, "!").slice(0, 30),
  reply: String(c.reply || "").slice(0, 450), who: ["all", "subs", "vips", "mods"].includes(c.who) ? c.who : "all", cd: Math.max(0, Math.min(3600, +c.cd || 0)), on: c.on !== false }))
  .filter(c => c.name.length > 1);
const cleanCounters = l => (l || []).slice(0, 20).map(c => ({ key: String(c.key || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20), name: String(c.name || "").slice(0, 30), val: Math.max(0, +c.val || 0) })).filter(c => c.key);
const cleanBanned = l => (l || []).map(String).map(x => x.trim()).filter(Boolean).slice(0, 300);
const cleanRegulars = l => (l || []).map(x => String(x).trim().toLowerCase().replace(/^@/, "")).filter(Boolean).slice(0, 500);

// the settings to save. d.base = what the dashboard had before the change (a tab from before this update sends none: its settings are saved as they are)
function nextCfg(cur, d) {
  const mine = d.cfg || {}, base = d.base;
  if (!base) return { ...cur, ...mine };
  const next = mergeObj(base, mine, cur);
  const list = (k, clean, merge) => { if (mine[k] && base[k]) next[k] = merge(clean(base[k]), clean(mine[k]), clean(cur[k])); };
  list("commands", cleanCommands, (b, m, c) => mergeList(b, m, c, "name"));
  list("counters", cleanCounters, (b, m, c) => mergeList(b, m, c, "key"));
  list("banned", cleanBanned, mergeWords);
  list("regulars", cleanRegulars, mergeWords);
  return next;
}

// ------------------------------------------------------------------ router
export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/web\/?/, "").replace(/\/$/, "");
  try { await db(env); } catch (e) { return json({ ok: false, error: "The web version isn't switched on yet (no database)." }, 503); }

  if (path === "eventsub" && request.method === "POST") return eventsub(env, request);
  if (path === "login") return login(env, request, url);
  if (path === "logout") {
    const sid = cookie(request, COOKIE);
    if (sid) await env.WEB.prepare("DELETE FROM sessions WHERE sid=?").bind(sid).run();
    return new Response(null, { status: 302, headers: { location: url.origin + "/dash/", "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  }

  // the Yappi app says it's open (Twitch token of the streamer). The web bot rests while it is.
  if (path === "alive" && request.method === "POST") {
    const tok = (request.headers.get("authorization") || "").replace(/^(Bearer|OAuth)\s+/i, "").trim();
    if (!tok) return json({ ok: false }, 401);
    if (await limited(env, request, "alive", 400)) return json({ ok: false }, 429);
    const v = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + tok } });
    if (!v.ok) return json({ ok: false }, 401);
    const who = await v.json();
    if (!(await fromYappi(env, who))) return json({ ok: false }, 401);
    const body = await request.json().catch(() => ({}));
    await env.WEB.prepare("UPDATE channels SET app_seen=? WHERE uid=?").bind(body.closing ? 0 : now(), who.user_id).run();   // closing: the web bot takes over now
    const acts = ((await env.WEB.prepare("SELECT id, what FROM actions WHERE uid=? AND at>? ORDER BY id").bind(who.user_id, now() - 120000).all()).results || []);
    await env.WEB.prepare("DELETE FROM actions WHERE uid=?").bind(who.user_id).run();
    const has = await env.WEB.prepare("SELECT uid FROM channels WHERE uid=?").bind(who.user_id).first();
    return json({ ok: true, web: !!has, actions: acts.map(a => a.what) });
  }

  // the viewer page and the song player (no sign in)
  if (path === "public") {
    const ch = await channelByLogin(env, url.searchParams.get("c"));
    if (!ch || !ch.cfg.page.on) return json({ ok: false }, 404);
    const c = ch.cfg;
    const cmds = (c.commands || []).filter(x => x.on !== false && (x.who || "all") === "all").map(x => ({ name: x.name, text: x.reply.replace(/\{[^}]+\}/g, "…").slice(0, 90) }));
    if (c.songs.on) cmds.push({ name: "!sr", text: "Request a song" });
    if (c.builtins.quote) cmds.push({ name: "!quote", text: "A random funny moment" });
    for (const k of c.counters || []) cmds.push({ name: "!" + k.key, text: k.name + " so far" });
    if (c.builtins.top) cmds.push({ name: "!top", text: "Who chats the most" });
    const top = ((await env.WEB.prepare("SELECT login, msgs FROM users WHERE uid=? AND login<>? ORDER BY msgs DESC LIMIT 10").bind(ch.uid, ch.login).all()).results || []);
    return json({ ok: true, login: ch.login, live: !!(await getState(env, ch.uid, "live", null)), commands: cmds, songs: c.songs.on ? await songQueue(env, ch.uid) : [], top });
  }
  if (path.startsWith("file/")) return mediaFile(env, path.slice(5), context);
  if (path === "player") {
    const ch = await channelByLogin(env, url.searchParams.get("c"));
    if (!ch || url.searchParams.get("k") !== ch.cfg.playerKey) return json({ ok: false }, 403);
    if (request.method === "POST") {
      const d = await request.json().catch(() => ({}));
      if (d.ended) await env.WEB.prepare("UPDATE songs SET done=1 WHERE uid=? AND id=?").bind(ch.uid, +d.ended).run();
    }
    const cur = await nowSong(env, ch.uid);
    if (url.searchParams.has("v") && url.searchParams.get("quiet") !== "1") await playing(env, ch.uid, cur, url.searchParams.get("v"), url.searchParams.get("t") || "", url.searchParams.get("s") === "1").catch(() => {});       // for "Now playing" on the overlay
    const pid = url.searchParams.get("pid"), m = await music(env, ch.uid), songs = ch.cfg.songs, lv = (songs.backup || "") + "|" + (songs.backupIds || []).length;
    if (pid && url.searchParams.get("start") === "1" && m.pid !== pid) { m.pid = pid.slice(0, 20); await setState(env, ch.uid, "mus", m); }         // the newest player is the one that plays
    if (pid) return json({ ok: true, other: m.pid !== pid, now: cur, vol: m.vol, shuffle: m.shuffle, ctl: m.ctl, paused: await getState(env, ch.uid, "song_paused", false), app: now() - ch.app_seen < 150000,
      lv, ...(url.searchParams.get("lv") === lv ? {} : { ids: songs.backupIds || [] }) });
    let backup = null;
    if (!cur && (ch.cfg.songs.backupIds || []).length) {
      const ids = ch.cfg.songs.backupIds;
      backup = ids[Math.floor(Math.random() * ids.length)];
    }
    return json({ ok: true, now: cur, backup, paused: await getState(env, ch.uid, "song_paused", false), app: now() - ch.app_seen < 150000 });
  }

  if (path === "overlay") {      // the overlay in OBS asks for new alerts and the goal (its link has a secret key)
    const r = await overlayPoll(env, url);
    return json(r.body || { ok: false }, r.status || 200);
  }

  // everything below needs a sign in
  const s = await session(env, request);
  if (!s) return json({ ok: false, error: "signin" }, 401);
  if (path === "me") {
    const own = await env.WEB.prepare("SELECT uid, login FROM channels WHERE uid=?").bind(s.user_id).first();
    const list = [];
    if (own) list.push({ uid: own.uid, login: own.login, role: "owner" });
    for (const m of s.mods) { if (m === s.user_id || !(await roleIn(env, s, m))) continue; const c = await env.WEB.prepare("SELECT uid, login FROM channels WHERE uid=?").bind(m).first(); if (c) list.push({ uid: c.uid, login: c.login, role: "mod" }); }
    return json({ ok: true, login: s.login, user_id: s.user_id, channels: list });
  }
  const uid = url.searchParams.get("c") || s.user_id;
  const role = await roleIn(env, s, uid);
  const ch = role && await channel(env, uid);
  if (!ch) return json({ ok: false, error: "You can't manage that channel" }, 403);
  if (!(await stillAllowed(env, ch))) return json({ ok: false, error: "Yappi access for this channel has ended. Ask in the Yappi Discord if you think that's a mistake." }, 403);

  if (path === "channel" && request.method === "GET") return json({ ok: true, ...(await channelInfo(env, ch, role)) });
  if (path === "channel" && request.method === "POST") {
    const d = await request.json().catch(() => ({}));
    const next = nextCfg(ch.cfg, d);
    if (role !== "owner") for (const k of OWNER_ONLY) next[k] = ch.cfg[k];
    next.playerKey = ch.cfg.playerKey;
    next.overlay = cleanOverlay(next.overlay);
    if (role === "owner" && JSON.stringify(next.overlay) !== JSON.stringify(ch.cfg.overlay)) await overlayHot(env, uid);
    next.commands = cleanCommands(next.commands);
    next.timers = (next.timers || []).slice(0, 30).map(t => ({ name: String(t.name || "Timer").slice(0, 40), msg: String(t.msg || "").slice(0, 450), every: Math.max(5, Math.min(240, +t.every || 20)), on: t.on !== false }));
    next.counters = cleanCounters(next.counters);
    next.banned = cleanBanned(next.banned);
    next.regulars = cleanRegulars(next.regulars);
    next.rewards = (Array.isArray(next.rewards) ? next.rewards : []).slice(0, 30).map(r => ({ name: String(r.name || "").slice(0, 45), reply: String(r.reply || "").slice(0, 450), on: r.on !== false }));
    if (next.welcome) next.welcome = { on: !!next.welcome.on, msg: String(next.welcome.msg || "").slice(0, 300) };
    if (next.golive && next.golive.webhook && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(next.golive.webhook)) return json({ ok: false, error: "That doesn't look like a Discord webhook link" }, 400);
    await saveCfg(env, uid, next);
    return json({ ok: true, ...(await channelInfo(env, await channel(env, uid), role)) });
  }
  if (path === "action" && request.method === "POST") {
    const d = await request.json().catch(() => ({}));
    if (["ad", "title", "poll", "prediction", "resubscribe"].includes(d.do) && role !== "owner" && d.do !== "title") return json({ ok: false, error: "Only the streamer can do that" }, 403);
    try { return json(await action(env, ch, role, s, d, url.origin)); } catch (e) { return json({ ok: false, error: String(e.message || e) }); }
  }
  if (path === "logs") {
    const q = "%" + String(url.searchParams.get("q") || "").replace(/[%_]/g, "") + "%";
    const f = url.searchParams.get("f");
    const bot = f === "flagged" ? ((await botAccount(env)) || {}).login || "" : "";
    const extra = f === "deleted" ? " AND tag LIKE 'Deleted%'" : f === "mod" ? " AND (tag LIKE 'Timed%' OR tag LIKE 'Banned%')" : f === "flagged" ? " AND (tag<>'' OR lower(user)=lower(?))" : "";
    const lim = Math.min(200, Math.max(1, +url.searchParams.get("n") || 200));
    const st = env.WEB.prepare(`SELECT at, user, msg, tag FROM logs WHERE uid=? AND (user LIKE ? OR msg LIKE ?)${extra} ORDER BY id DESC LIMIT ${lim}`);
    const rows = (await (f === "flagged" ? st.bind(uid, q, q, bot) : st.bind(uid, q, q)).all()).results || [];
    return json({ ok: true, logs: rows });
  }
  if (path === "chatters") {
    const rows = (await env.WEB.prepare("SELECT login FROM users WHERE uid=? AND last>? AND login<>? ORDER BY last DESC LIMIT 12").bind(uid, now() - 3 * 3600000, ch.login).all()).results || [];
    return json({ ok: true, chatters: rows.map(r => r.login) });
  }
  if (path === "fun") return json({ ok: true, ...(await fun(env, uid)) });
  if (path === "viewers") {      // the Viewers page: who chats, who's a regular
    const sort = url.searchParams.get("s") === "recent" ? "last DESC" : "msgs DESC";
    const q = "%" + String(url.searchParams.get("q") || "").replace(/[%_]/g, "") + "%";
    const rows = (await env.WEB.prepare(`SELECT login, msgs, last FROM users WHERE uid=? AND lower(login)<>? AND login LIKE ? ORDER BY ${sort} LIMIT 100`).bind(uid, ch.login, q).all()).results || [];
    const tot = await env.WEB.prepare("SELECT COUNT(*) n, SUM(CASE WHEN last>? THEN 1 ELSE 0 END) week FROM users WHERE uid=?").bind(now() - 7 * 86400000, uid).first();
    return json({ ok: true, viewers: rows, total: tot.n || 0, week: tot.week || 0 });
  }
  if (path === "mods") {          // Settings: who can help on the dashboard (every Twitch mod of the channel)
    const r = await helix(env, uid, "GET", "/moderation/moderators?first=100&broadcaster_id=" + uid).catch(() => null);
    return json({ ok: !!(r && r.ok), mods: r && r.ok ? (r.data.data || []).map(m => m.user_login) : [] });
  }
  if (path === "overlayinfo") {      // the Overlay page: the link for OBS, is it showing, the goal now, and the donation links
    if (role !== "owner") return json({ ok: false, error: "Only the streamer can change the overlay" }, 403);
    if (request.method === "POST") {      // made the first time they open the page and press the button: nothing is kept for channels that don't use it
      const cfg = { ...ch.cfg, overlay: { ...ch.cfg.overlay, on: true } };
      await saveCfg(env, uid, cfg); await overlayHot(env, uid); ch.cfg = cfg;
    }
    if (!ch.cfg.overlay.on) return json({ ok: true, on: false });
    const st = {}; for (const k of ["gv:followers", "gv:subs", "g:bits", "g:don", "g:cur", "tilt"]) st[k] = await getState(env, uid, k, null);
    if (now() - ch.app_seen > 150000) await tiltCheck(env, uid, ch.cfg.overlay, st).catch(() => {});
    const f = ch.cfg.overlay.tiltify && st.tilt && st.tilt.link === ch.cfg.overlay.tiltify ? st.tilt : null;
    const dk = await donateKey(env, uid, ch.login);
    return json({ ok: true, on: true, link: overlayLink(url.origin, uid, await overlayKey(env, uid)), inObs: now() - await getState(env, uid, "seen_ov", 0) < 150000,
      app: now() - ch.app_seen < 150000, goals: await goalsNow(env, uid, ch.cfg.overlay, st),
      tiltify: f ? { name: f.name || "", error: f.error || "", raised: f.name ? money(f.raised, f.cur) : "", goal: f.goal ? money(f.goal, f.cur) : "" } : null,
      layouts: (await layouts(env, uid)).map(x => ({ id: x.id, name: x.name })),
      kofi: `${url.origin}/api/donate/kofi/${dk}`, fourthwall: `${url.origin}/api/donate/fourthwall/${dk}` });
  }
  if (path === "media") {
    if (role !== "owner") return json({ ok: false, error: "Only the streamer can do that" }, 403);
    if (request.method !== "POST") return json(await mediaList(env, uid));
    if (await limited(env, request, "media", 120)) return json({ ok: false, error: "That's a lot of files. Try again in an hour." }, 429);
    return json(await mediaAdd(env, uid, url.searchParams.get("name"), request));
  }
  if (path === "songs") { const m = await music(env, uid), pl = await getState(env, uid, "pl", null), l = await plists(env, ch);
    return json({ ok: true, vol: m.vol, shuffle: m.shuffle, playing: pl && pl.on && pl.title && now() - pl.at < 130000 ? { title: pl.title, vid: pl.vid, by: pl.by } : null, app: now() - ch.app_seen < 150000,
    lists: l.map(x => ({ id: x.id, name: x.name, n: x.ids.length, on: ch.cfg.songs.backup === x.link })), queue: await songQueue(env, uid), paused: await getState(env, uid, "song_paused", false),
    player: role === "owner" ? `${url.origin}/c/${ch.login}/player?k=${ch.cfg.playerKey}` : "", key: role === "owner" ? ch.cfg.playerKey : "", login: ch.login }); }
  if (path === "dry" && env.WEB_DRYRUN === "1") return json({ calls: await getState(env, "_dry", "calls", []) });
  return json({ ok: false, error: "not found" }, 404);
}
