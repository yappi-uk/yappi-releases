// Yappi on the web: alerts and a goal bar in OBS, for any computer (Mac included). The page is /overlay/ (plain files, free to serve);
// this is what it asks for. One link per streamer, with a secret key they can change.
import { getState, setState, helix, money, onScreen, onScreenName, received } from "./_web.js";
import { tiltify } from "./_tiltify.js";
import { REF, isSound } from "./_media.js";

export const OV_VERSION = 4;          // raise together with V in overlay/ov.js: open overlays in OBS then reload themselves
const now = () => Date.now();
export const KINDS = ["follow", "sub", "resub", "gift", "bits", "raid", "donation"];
const MSG = { follow: "{name} just followed!", sub: "{name} just subscribed!", resub: "{name} resubscribed for {months} months!", gift: "{name} gifted {amount} subs!",
  bits: "{name} cheered {amount} bits!", raid: "{name} raided with {viewers} viewers!", donation: "{name} donated {amount}!" };
const NAMES = { followers: "Followers", subs: "Subs", bits: "Bits", donations: "Donations", fundraiser: "Fundraiser", custom: "Goal" };
export const GOALS = ["goal", "goal2", "goal3"];
const FONTS = ["Inter", "Outfit", "Fredoka", "Quicksand", "Nunito", "Baloo 2", "Rajdhani", "Bebas Neue", "Orbitron", "Space Grotesk", "Share Tech Mono"];
const MORE = { tx: "", ts: 100, rd: -1 };        // text colour, text size in %, and how round the corners are (-1 = as the look has it)
const goalDefaults = () => ({ on: false, type: "followers", target: 100, have: 0, title: "", look: "classic", pos: "tc", color: "", solid: 100, at: null, ...MORE });

export const overlayDefaults = () => ({
  on: false, font: "", tiltify: "",
  extras: [],
  alerts: { ...MORE, in: "", out: "", art: "side", artSize: 100, bigs: [], at: null, on: true, look: "pop", pos: "top", color: "", secs: 6, vol: 70, solid: 100, texts: true, kinds: Object.fromEntries(KINDS.map(k => [k, { on: true, msg: MSG[k], pic: "", snd: "" }])) },
  goal: goalDefaults(), goal2: goalDefaults(), goal3: goalDefaults(),
  chat: { on: false, look: "clean", pos: "bl", names: "twitch", size: 100, width: 26, max: 8, fade: 30, solid: 62, badges: true, cmds: true, bot: true, hide: "", color: "", at: null, ...MORE },
  events: { on: false, look: "list", pos: "tl", color: "", solid: 100, max: 4, at: null, ...MORE },
  song: { on: false, look: "card", pos: "br", color: "", solid: 100, cover: true, by: true, at: null, ...MORE },
});
const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const pick = (v, list, d) => (list.includes(v) ? v : d);
const num = (v, a, b, d) => { const n = Number(v); return v === "" || v == null || !Number.isFinite(n) ? d : Math.max(a, Math.min(b, n)); };
const color = v => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v) : "");
const at = v => {      // where they dragged a piece: x and y in % of the screen, its size in %, and which side of it stays put (top/middle/bottom, left/centre/right)
  const o = obj(v), a = String(o.a || "");
  return /^[tmb][lcr]$/.test(a) && Number.isFinite(o.x) && Number.isFinite(o.y) ? { x: num(o.x, 0, 100, 50), y: num(o.y, 0, 100, 50), s: num(o.s, 10, 400, 100), a } : null;
};
const more = o => ({ tx: color(o.tx), ts: num(o.ts, 60, 200, 100), rd: num(o.rd, -1, 50, -1) });
const pic = v => (REF.test(v || "") && !isSound(v) ? v : ""), snd = v => (REF.test(v || "") && isSound(v) ? v : "");
const list = (v, n) => (Array.isArray(v) ? v : []).slice(0, n).map(obj);
const idOf = v => (/^[a-z0-9]{4,12}$/.test(v || "") ? v : Math.random().toString(36).slice(2, 10).padEnd(6, "0"));
const cleanBig = b => ({ id: idOf(b.id), kind: pick(b.kind, KINDS, "bits"), min: num(b.min, 1, 1e7, 100), msg: String(b.msg || "").slice(0, 120), pic: pic(b.pic), snd: snd(b.snd), on: b.on !== false, conf: b.conf !== false });
const cleanExtra = x => ({ id: idOf(x.id), type: pick(x.type, ["img", "text", "frame"], "text"), on: x.on !== false, name: String(x.name || "").slice(0, 30), file: pic(x.file), text: String(x.text || "").slice(0, 200), color: color(x.color),
  font: pick(x.font, FONTS, ""), solid: num(x.solid, 0, 100, 0), rd: num(x.rd, 0, 50, 12), look: pick(x.look, ["line", "glow", "double"], "line"), shape: pick(x.shape, ["16:9", "4:3", "1:1", "circle"], "16:9"),
  anim: pick(x.anim, ["", "float", "pulse", "spin"], ""), front: !!x.front, at: at(x.at) || { x: 50, y: 50, s: 100, a: "mc" } });
function cleanGoal(v) {
  const g = obj(v), G = goalDefaults();
  return { on: !!g.on, type: pick(g.type, Object.keys(NAMES), G.type), target: num(g.target, 1, 1e8, G.target), have: num(g.have, 0, 1e8, G.have), title: String(g.title || "").slice(0, 40),
    look: pick(g.look, ["classic", "slim", "chunky", "neon"], G.look), pos: pick(g.pos, ["tl", "tc", "tr", "bl", "bc", "br"], G.pos), color: color(g.color), solid: num(g.solid, 0, 100, G.solid), at: at(g.at), ...more(g) };
}
export function cleanOverlay(v) {      // whatever is saved, the overlay always gets something it can draw
  const d = overlayDefaults(), a = obj(obj(v).alerts), D = d.alerts, s = obj(obj(v).song), S = d.song, c = obj(obj(v).chat), C = d.chat, e = obj(obj(v).events), E = d.events;
  const kinds = {};
  for (const k of KINDS) { const x = obj(obj(a.kinds)[k]); kinds[k] = { on: x.on !== false, msg: String(x.msg == null ? MSG[k] : x.msg).slice(0, 120), pic: pic(x.pic), snd: snd(x.snd) }; }
  return {
    on: !!obj(v).on, font: pick(obj(v).font, FONTS, ""), tiltify: String(obj(v).tiltify || "").trim().slice(0, 200), extras: list(obj(v).extras, 12).map(cleanExtra),
    alerts: { on: a.on !== false, look: pick(a.look, ["pop", "slide", "minimal", "neon", "arcade"], D.look), pos: pick(a.pos, ["top", "middle", "bottom"], D.pos), color: color(a.color),
      secs: num(a.secs, 3, 15, D.secs), vol: num(a.vol, 0, 100, D.vol), solid: num(a.solid, 0, 100, D.solid), texts: a.texts !== false, kinds, at: at(a.at), ...more(a),
      in: pick(a.in, ["", "pop", "fade", "slide", "drop", "zoom", "bounce", "spin"], ""), out: pick(a.out, ["", "fade", "shrink", "slide", "drop"], ""), art: pick(a.art, ["side", "top", "bare"], "side"), artSize: num(a.artSize, 50, 250, 100), bigs: list(a.bigs, 12).map(cleanBig) },
    goal: cleanGoal(obj(v).goal), goal2: cleanGoal(obj(v).goal2), goal3: cleanGoal(obj(v).goal3),
    chat: { on: !!c.on, look: pick(c.look, ["clean", "bubbles", "panel", "neon"], C.look), pos: pick(c.pos, ["tl", "tr", "bl", "br"], C.pos), names: pick(c.names, ["twitch", "one"], C.names),
      size: num(c.size, 60, 200, C.size), width: num(c.width, 15, 45, C.width), max: num(c.max, 3, 20, C.max), fade: num(c.fade, 0, 120, C.fade), solid: num(c.solid, 0, 100, C.solid),
      badges: c.badges !== false, cmds: c.cmds !== false, bot: c.bot !== false, hide: String(c.hide || "").slice(0, 300), color: color(c.color), at: at(c.at), ...more(c) },
    events: { on: !!e.on, look: pick(e.look, ["list", "compact", "ticker"], E.look), pos: pick(e.pos, ["tl", "tr", "bl", "br"], E.pos), color: color(e.color), solid: num(e.solid, 0, 100, E.solid), max: num(e.max, 2, 8, E.max), at: at(e.at), ...more(e) },
    song: { on: !!s.on, look: pick(s.look, ["card", "pill", "neon"], S.look), pos: pick(s.pos, ["tl", "tr", "bl", "br"], S.pos), color: color(s.color), solid: num(s.solid, 0, 100, S.solid), cover: s.cover !== false, by: s.by !== false, at: at(s.at), ...more(s) },
  };
}

// ---- saved layouts: the whole overlay under a name, without the link, the fundraiser or what a goal has counted
export async function layouts(env, uid) { return getState(env, uid, "layouts", []); }
export async function layoutSave(env, uid, overlay, name, id) {
  const l = await layouts(env, uid), o = cleanOverlay(overlay); delete o.on; delete o.tiltify;
  name = String(name || "").trim().slice(0, 30) || "My layout";
  const had = l.find(x => x.id === id);
  if (had) had.o = o; else if (l.length >= 8) return { ok: false, error: "You can keep 8 layouts. Remove one first." }; else l.push({ id: idOf(""), name, o });
  await setState(env, uid, "layouts", l); return { ok: true, id: (had || l[l.length - 1]).id };
}
export async function layoutRemove(env, uid, id) { await setState(env, uid, "layouts", (await layouts(env, uid)).filter(x => x.id !== id)); return { ok: true }; }

// ---- the secret link
export async function overlayKey(env, uid, fresh = false) {
  let k = fresh ? "" : await getState(env, uid, "okey", "");
  if (!k) { k = crypto.randomUUID().replace(/-/g, "").slice(0, 24); await setState(env, uid, "okey", k); }
  return k;
}
export const overlayLink = (origin, uid, key) => `${origin}/overlay/?c=${uid}&k=${key}`;

// ---- something happened: keep it for the overlay to pick up
export async function pushAlert(env, ch, kind, name, amount, msg) {
  const o = cleanOverlay(ch.cfg.overlay);
  if (!o.on || !o.alerts.on || !o.alerts.kinds[kind].on || ch.cfg.paused || now() - ch.app_seen < 150000) return;       // the app is open: it shows the alerts
  if (kind === "follow") {       // unfollowing and following again doesn't make a new alert
    const had = await env.WEB.prepare("SELECT 1 x FROM alerts WHERE uid=? AND kind='follow' AND name=? AND at>? LIMIT 1").bind(ch.uid, String(name), now() - 86400000).first();
    if (had) return;
  }
  await addAlert(env, ch.uid, kind, name, amount, o.alerts.texts ? msg : "");
}
export async function addAlert(env, uid, kind, name, amount, msg) {
  await env.WEB.prepare("INSERT INTO alerts (uid,kind,name,amount,msg,at) VALUES (?,?,?,?,?,?)")
    .bind(uid, kind, String(name || "Someone").slice(0, 60), String(amount == null ? "" : amount).slice(0, 20), String(msg || "").slice(0, 200), now()).run();
  if (Math.random() < 0.05) await env.WEB.prepare("DELETE FROM alerts WHERE at<?").bind(now() - 2 * 86400000).run();
}

// ---- the goal: bits and donations are added up as they come, followers and subs are asked from Twitch once a minute at most
export async function goalAdd(env, ch, what, n) {
  const o = cleanOverlay(ch.cfg.overlay);
  if (!o.on || !(Number(n) > 0)) return;
  await env.WEB.prepare("INSERT INTO state (uid,k,v) VALUES (?,?,?) ON CONFLICT(uid,k) DO UPDATE SET v=CAST(v AS REAL)+CAST(excluded.v AS REAL)").bind(ch.uid, "g:" + what, String(Number(n))).run();
}
export async function goalNow(env, uid, g, st) {
  let have = 0, cur = "", target = g.target;
  if (g.type === "custom") have = g.have;
  else if (g.type === "fundraiser") { const f = st.tilt || {}; have = f.raised || 0; cur = f.cur || ""; target = f.goal || g.target; }
  else if (g.type === "bits") have = Number(st["g:bits"]) || 0;
  else if (g.type === "donations") { have = Math.round((Number(st["g:don"]) || 0) * 100) / 100; cur = st["g:cur"] || ""; }
  else {
    const key = "gv:" + g.type, c = st[key] || { have: 0, at: 0 };
    have = c.have;
    if (now() - c.at > 60000) {
      await setState(env, uid, key, { ...c, at: now() });          // the next look waits a minute, also when Twitch is slow
      const r = await (g.type === "followers" ? helix(env, "app", "GET", "/channels/followers?first=1&broadcaster_id=" + uid) : helix(env, uid, "GET", "/subscriptions?first=1&broadcaster_id=" + uid)).catch(() => null);
      if (r && r.ok && Number.isFinite(r.data.total)) { have = r.data.total; await setState(env, uid, key, { have, at: now() }); }
    }
  }
  const t = n => (g.type === "donations" || g.type === "fundraiser" ? money(n, cur).replace(/\d{4,}/, x => Number(x).toLocaleString("en-GB")) : Number(n).toLocaleString("en-GB"));
  return { have, target, type: g.type, name: NAMES[g.type], haveText: t(have), targetText: t(target) };
}
export async function goalsNow(env, uid, cfg, st) {
  const out = {};
  for (const k of GOALS) out[k] = cfg[k].on ? await goalNow(env, uid, cfg[k], st) : null;
  return out;
}

// ---- Tiltify: while the overlay (or its page on the dashboard) is open, look for new donations every 15 seconds
export async function tiltCheck(env, uid, cfg, st, every = 15000) {
  const link = cfg.tiltify, old = st.tilt && st.tilt.link === link ? st.tilt : null;
  if (!link || (old && now() - old.at < every)) return;
  await setState(env, uid, "tilt", { ...(old || { link }), at: now() });          // someone else asking right now waits for the next round
  const r = await Promise.race([tiltify(env, link).catch(() => null), new Promise(f => setTimeout(f, 5000, null))]);
  if (!r) return;
  if (!r.ok) { st.tilt = { link, at: now(), error: r.error }; return setState(env, uid, "tilt", st.tilt); }
  const ids = new Set((old && old.ids) || []), fresh = old && old.ids ? r.donations.filter(d => d.id && !ids.has(d.id)).reverse() : [];        // a new link: what's already there isn't news
  st.tilt = { link, at: now(), name: r.name, raised: r.raised, goal: r.goal, cur: r.currency, ids: [...new Set([...r.donations.map(d => d.id), ...ids])].slice(0, 80) };
  await setState(env, uid, "tilt", st.tilt);
  const late = old && now() - old.at > 600000;          // nothing was looking for a while (or the app was open and showed them): no old alerts
  if (!late) for (const d of fresh) await received(env, uid, "tiltify", d.id + ":" + uid, d.name, d.amount, d.currency, d.message);
}

// ---- now playing: the song player tells us what it plays (only when that changes, and once a minute)
export async function playing(env, uid, cur, vid, title, on) {
  const was = await getState(env, uid, "pl", null), v = /^[\w-]{11}$/.test(vid) ? vid : "", song = cur && cur.vid === v ? cur : null;
  const p = { vid: v, title: onScreen(song ? song.title : title).replace(/[([]\s*[)\]]?\s*$/, "").trim().slice(0, 120), by: song ? onScreenName(song.by) : "", on: !!(v && on) };
  if (was && was.vid === p.vid && was.on === p.on && was.title === p.title && now() - was.at < 60000) return;
  if (!was && !p.vid) return;
  await setState(env, uid, "pl", { ...p, at: now() });
}

// ---- "Recent" on screen: the last follows, subs, bits, raids and donations, newest first
export async function keepDonation(env, uid, name, text) {
  const l = await getState(env, uid, "evd", []); l.unshift({ at: now(), text: `${name} donated ${text}`, n: String(name).length }); await setState(env, uid, "evd", l.slice(0, 8));
}
function recentEvents(st, max) {
  return [...(st.events || []), ...(st.evd || [])].sort((a, b) => b.at - a.at).slice(0, max).map(e => {
    const t = String(e.text || ""), n = e.n || (t.includes(" ") ? t.indexOf(" ") : t.length);       // Twitch names have no spaces, donation names can
    return { at: e.at, name: onScreenName(t.slice(0, n)), text: t.slice(n + 1) };
  });
}

// ---- what the overlay page asks for, every few seconds
export async function overlayPoll(env, url) {
  const uid = String(url.searchParams.get("c") || "").replace(/\D/g, ""), key = String(url.searchParams.get("k") || ""), after = Number(url.searchParams.get("after"));
  if (!uid || key.length < 20) return { status: 403 };
  const [chr, str, alr, top] = await env.WEB.batch([
    env.WEB.prepare("SELECT cfg, app_seen, login FROM channels WHERE uid=?").bind(uid),
    env.WEB.prepare("SELECT k, v FROM state WHERE uid=? AND k IN ('okey','live','hot','seen_ov','gv:followers','gv:subs','tilt','pl','g:bits','g:don','g:cur','access','events','evd')").bind(uid),
    env.WEB.prepare("SELECT id, kind, name, amount, msg FROM alerts WHERE uid=? AND id>? AND at>? ORDER BY id LIMIT 12").bind(uid, after >= 0 ? after : 1e15, now() - 90000),
    env.WEB.prepare("SELECT MAX(id) m FROM alerts WHERE uid=?").bind(uid),
  ]);
  const st = {}; for (const r of str.results || []) { try { st[r.k] = JSON.parse(r.v); } catch (e) {} }
  const ch = (chr.results || [])[0];
  if (!ch || !st.okey || st.okey !== key || (st.access && st.access.ok === false)) return { status: 403 };
  const full = JSON.parse(ch.cfg || "{}"), cfg = cleanOverlay(full.overlay), app = now() - (ch.app_seen || 0) < 150000;
  if (now() - (st.seen_ov || 0) > 60000) await setState(env, uid, "seen_ov", now());        // "OBS is showing it" in the dashboard
  if (cfg.tiltify && !app) await tiltCheck(env, uid, cfg, st, st.live || now() - (st.hot || 0) < 600000 ? 15000 : 60000).catch(() => {});
  const pl = st.pl && st.pl.on && st.pl.title && now() - st.pl.at < 130000 ? { vid: st.pl.vid, title: st.pl.title, by: st.pl.by } : null;
  const list = alr.results || [], last = list.length ? list[list.length - 1].id : 0;
  return { body: { ok: true, v: OV_VERSION, app, cfg, ...(app ? {} : await goalsNow(env, uid, cfg, st)), song: cfg.song.on && !app ? pl : null,
    login: ch.login, events: cfg.events.on && !app ? recentEvents(st, cfg.events.max) : null, alerts: app || full.paused ? [] : list, after: Math.max(after >= 0 ? after : 0, last, list.length >= 12 ? 0 : (top.results || [])[0].m || 0),
    next: app ? 15 : st.live || now() - (st.hot || 0) < 600000 ? 3 : 12 } };        // offline: a slower look, it saves a lot of requests
}
export const overlayHot = (env, uid) => setState(env, uid, "hot", now());        // someone is setting it up: quick answers for 10 minutes
