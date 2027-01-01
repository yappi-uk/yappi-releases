// Yappi on the web: alerts and a goal bar in OBS, for any computer (Mac included). The page is /overlay/ (plain files, free to serve);
// this is what it asks for. One link per streamer, with a secret key they can change.
import { getState, setState, helix, money, onScreenName } from "./_web.js";

export const OV_VERSION = 2;          // raise together with V in overlay/ov.js: open overlays in OBS then reload themselves
const now = () => Date.now();
export const KINDS = ["follow", "sub", "resub", "gift", "bits", "raid", "donation"];
const MSG = { follow: "{name} just followed!", sub: "{name} just subscribed!", resub: "{name} resubscribed for {months} months!", gift: "{name} gifted {amount} subs!",
  bits: "{name} cheered {amount} bits!", raid: "{name} raided with {viewers} viewers!", donation: "{name} donated {amount}!" };
const NAMES = { followers: "Followers", subs: "Subs", bits: "Bits", donations: "Donations", custom: "Goal" };

export const overlayDefaults = () => ({
  on: false,
  alerts: { on: true, look: "pop", pos: "top", color: "", secs: 6, vol: 70, solid: 100, texts: true, kinds: Object.fromEntries(KINDS.map(k => [k, { on: true, msg: MSG[k] }])) },
  goal: { on: false, type: "followers", target: 100, have: 0, title: "", look: "classic", pos: "tc", color: "", solid: 100 },
  chat: { on: false, look: "clean", pos: "bl", names: "twitch", size: 100, width: 26, max: 8, fade: 30, solid: 62, badges: true, cmds: true, bot: true, hide: "" },
  events: { on: false, look: "list", pos: "tl", color: "", solid: 100, max: 4 },
});
const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const pick = (v, list, d) => (list.includes(v) ? v : d);
const num = (v, a, b, d) => { const n = Number(v); return v === "" || v == null || !Number.isFinite(n) ? d : Math.max(a, Math.min(b, n)); };
const color = v => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v) : "");
export function cleanOverlay(v) {      // whatever is saved, the overlay always gets something it can draw
  const d = overlayDefaults(), a = obj(obj(v).alerts), g = obj(obj(v).goal), D = d.alerts, G = d.goal, c = obj(obj(v).chat), C = d.chat, e = obj(obj(v).events), E = d.events;
  const kinds = {};
  for (const k of KINDS) { const x = obj(obj(a.kinds)[k]); kinds[k] = { on: x.on !== false, msg: String(x.msg == null ? MSG[k] : x.msg).slice(0, 120) }; }
  return {
    on: !!obj(v).on,
    alerts: { on: a.on !== false, look: pick(a.look, ["pop", "slide", "minimal", "neon", "arcade"], D.look), pos: pick(a.pos, ["top", "middle", "bottom"], D.pos), color: color(a.color),
      secs: num(a.secs, 3, 15, D.secs), vol: num(a.vol, 0, 100, D.vol), solid: num(a.solid, 0, 100, D.solid), texts: a.texts !== false, kinds },
    goal: { on: !!g.on, type: pick(g.type, Object.keys(NAMES), G.type), target: num(g.target, 1, 1e8, G.target), have: num(g.have, 0, 1e8, G.have), title: String(g.title || "").slice(0, 40),
      look: pick(g.look, ["classic", "slim", "chunky", "neon"], G.look), pos: pick(g.pos, ["tl", "tc", "tr", "bl", "bc", "br"], G.pos), color: color(g.color), solid: num(g.solid, 0, 100, G.solid) },
    chat: { on: !!c.on, look: pick(c.look, ["clean", "bubbles", "panel", "neon"], C.look), pos: pick(c.pos, ["tl", "tr", "bl", "br"], C.pos), names: pick(c.names, ["twitch", "one"], C.names),
      size: num(c.size, 60, 200, C.size), width: num(c.width, 15, 45, C.width), max: num(c.max, 3, 20, C.max), fade: num(c.fade, 0, 120, C.fade), solid: num(c.solid, 0, 100, C.solid),
      badges: c.badges !== false, cmds: c.cmds !== false, bot: c.bot !== false, hide: String(c.hide || "").slice(0, 300) },
    events: { on: !!e.on, look: pick(e.look, ["list", "compact", "ticker"], E.look), pos: pick(e.pos, ["tl", "tr", "bl", "br"], E.pos), color: color(e.color), solid: num(e.solid, 0, 100, E.solid), max: num(e.max, 2, 8, E.max) },
  };
}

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
  let have = 0, cur = "";
  if (g.type === "custom") have = g.have;
  else if (g.type === "bits") have = Number(st["g:bits"]) || 0;
  else if (g.type === "donations") { have = Math.round((Number(st["g:don"]) || 0) * 100) / 100; cur = st["g:cur"] || ""; }
  else {
    const c = st.gv && st.gv.type === g.type ? st.gv : { type: g.type, have: 0, at: 0 };
    have = c.have;
    if (now() - c.at > 60000) {
      await setState(env, uid, "gv", { ...c, at: now() });          // the next look waits a minute, also when Twitch is slow
      const r = await (g.type === "followers" ? helix(env, "app", "GET", "/channels/followers?first=1&broadcaster_id=" + uid) : helix(env, uid, "GET", "/subscriptions?first=1&broadcaster_id=" + uid)).catch(() => null);
      if (r && r.ok && Number.isFinite(r.data.total)) { have = r.data.total; await setState(env, uid, "gv", { type: g.type, have, at: now() }); }
    }
  }
  const t = n => (g.type === "donations" ? money(n, cur).replace(/\d{4,}/, x => Number(x).toLocaleString("en-GB")) : Number(n).toLocaleString("en-GB"));
  return { have, target: g.target, name: NAMES[g.type], haveText: t(have), targetText: t(g.target) };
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
    env.WEB.prepare("SELECT k, v FROM state WHERE uid=? AND k IN ('okey','live','hot','seen_ov','gv','g:bits','g:don','g:cur','access','events','evd')").bind(uid),
    env.WEB.prepare("SELECT id, kind, name, amount, msg FROM alerts WHERE uid=? AND id>? AND at>? ORDER BY id LIMIT 12").bind(uid, after >= 0 ? after : 1e15, now() - 90000),
    env.WEB.prepare("SELECT MAX(id) m FROM alerts WHERE uid=?").bind(uid),
  ]);
  const st = {}; for (const r of str.results || []) { try { st[r.k] = JSON.parse(r.v); } catch (e) {} }
  const ch = (chr.results || [])[0];
  if (!ch || !st.okey || st.okey !== key || (st.access && st.access.ok === false)) return { status: 403 };
  const full = JSON.parse(ch.cfg || "{}"), cfg = cleanOverlay(full.overlay), app = now() - (ch.app_seen || 0) < 150000;
  if (now() - (st.seen_ov || 0) > 60000) await setState(env, uid, "seen_ov", now());        // "OBS is showing it" in the dashboard
  const list = alr.results || [], last = list.length ? list[list.length - 1].id : 0;
  return { body: { ok: true, v: OV_VERSION, app, cfg, goal: cfg.goal.on && !app ? await goalNow(env, uid, cfg.goal, st) : null,
    login: ch.login, events: cfg.events.on && !app ? recentEvents(st, cfg.events.max) : null, alerts: app || full.paused ? [] : list, after: Math.max(after >= 0 ? after : 0, last, list.length >= 12 ? 0 : (top.results || [])[0].m || 0),
    next: app ? 15 : st.live || now() - (st.hot || 0) < 600000 ? 3 : 12 } };        // offline: a slower look, it saves a lot of requests
}
export const overlayHot = (env, uid) => setState(env, uid, "hot", now());        // someone is setting it up: quick answers for 10 minutes
