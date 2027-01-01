// Yappi on the web (yappi.uk/dash): the chat bot that runs without the app.
// Twitch sends chat and channel events here (EventSub webhooks); the bot answers through Twitch's API.
// Storage: the D1 database bound as WEB. Secrets used: TWITCH_BOT_CLIENT_ID, TWITCH_BOT_CLIENT_SECRET (already set
// for /api/chat). Optional: WEB_DRYRUN="1" logs Twitch calls instead of making them (local testing only).
import { getTester, owners } from "./_lib.js";
import { mediaWipe } from "./_media.js";
import { overlayDefaults, cleanOverlay, pushAlert, goalAdd, keepDonation } from "./_overlay.js";

export const HELIX = "https://api.twitch.tv/helix";
const now = () => Date.now();

// ------------------------------------------------------------------ database
let ready = false;
export async function db(env) {
  if (!env.WEB) throw new Error("no WEB database");
  if (!ready) {
    await env.WEB.batch([
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS channels (uid TEXT PRIMARY KEY, login TEXT, cfg TEXT, app_seen INTEGER DEFAULT 0, created INTEGER)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS tokens (uid TEXT PRIMARY KEY, data TEXT, updated INTEGER)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, user_id TEXT, login TEXT, mods TEXT, expires INTEGER)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS state (uid TEXT, k TEXT, v TEXT, PRIMARY KEY (uid, k))"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, at INTEGER, user TEXT, msg TEXT, mid TEXT, tag TEXT)"),
      env.WEB.prepare("CREATE INDEX IF NOT EXISTS logs_uid ON logs (uid, at)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS users (uid TEXT, user_id TEXT, login TEXT, msgs INTEGER DEFAULT 0, last INTEGER, PRIMARY KEY (uid, user_id))"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS entries (uid TEXT, kind TEXT, user TEXT, at INTEGER, w INTEGER DEFAULT 1, PRIMARY KEY (uid, kind, user))"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, n INTEGER, text TEXT, by TEXT, at INTEGER)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS songs (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, vid TEXT, title TEXT, secs INTEGER, by TEXT, at INTEGER, done INTEGER DEFAULT 0)"),
      env.WEB.prepare("CREATE INDEX IF NOT EXISTS songs_uid ON songs (uid, done, id)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at INTEGER)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, what TEXT, at INTEGER)"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS donations (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, src TEXT, ext TEXT, name TEXT, amount REAL, currency TEXT, message TEXT, at INTEGER, seen INTEGER DEFAULT 0, UNIQUE (src, ext))"),
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS media (ref TEXT PRIMARY KEY, uid TEXT, name TEXT, size INTEGER, at INTEGER)"),      // their own pictures and sounds for the overlay
      env.WEB.prepare("CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, kind TEXT, name TEXT, amount TEXT, msg TEXT, at INTEGER)"),      // for the overlay in OBS
      env.WEB.prepare("CREATE INDEX IF NOT EXISTS alerts_uid ON alerts (uid, id)"),
      env.WEB.prepare("CREATE INDEX IF NOT EXISTS donations_uid ON donations (uid, seen, id)"),
    ]);
    ready = true;
  }
  return env.WEB;
}
const one = (env, sql, ...a) => env.WEB.prepare(sql).bind(...a).first();
const all = async (env, sql, ...a) => (await env.WEB.prepare(sql).bind(...a).all()).results || [];
const run = (env, sql, ...a) => env.WEB.prepare(sql).bind(...a).run();

export async function getState(env, uid, k, def = null) {
  const r = await one(env, "SELECT v FROM state WHERE uid=? AND k=?", uid, k);
  return r ? JSON.parse(r.v) : def;
}
export const setState = (env, uid, k, v) =>
  run(env, "INSERT INTO state (uid,k,v) VALUES (?,?,?) ON CONFLICT(uid,k) DO UPDATE SET v=excluded.v", uid, k, JSON.stringify(v));
export const delState = (env, uid, k) => run(env, "DELETE FROM state WHERE uid=? AND k=?", uid, k);

// ------------------------------------------------------------------ settings
export function defaults(login) {
  return {
    on: true, paused: false, pack: "", cmdsOn: true, countersOn: true, thanksOn: true, timersOn: true,
    commands: [
      { name: "!discord", reply: "Join the Discord: [your link]", who: "all", cd: 5, on: false },
      { name: "!socials", reply: "Find me on TikTok and YouTube: [your name]", who: "all", cd: 5, on: false },
      { name: "!lurk", reply: "{name} is lurking, enjoy the stream!", who: "all", cd: 0, on: true },
      { name: "!followage", reply: "{name} has followed for {followage}", who: "all", cd: 5, on: true },
      { name: "!uptime", reply: "Live for {uptime}", who: "all", cd: 5, on: true },
    ],
    builtins: { so: true, soTwitch: true, soChat: true, quote: true, sr: true, top: true, commands: true },
    filters: { on: true, level: "normal", links: true, caps: true, symbols: true, repeats: true, emotes: false, long: true, lang: false },
    banned: [], regulars: [], autoReg: 200, permit: true, votekick: false,
    timers: [
      { name: "Follow reminder", msg: "Enjoying the stream? Hit follow, it helps loads!", every: 20, on: true },
      { name: "Discord link", msg: "Join the Discord: [your link]", every: 30, on: false },
    ],
    timerActive: true,
    thanks: {
      follow: { on: true, msg: "Welcome {name}, thanks for the follow!" },
      sub: { on: true, msg: "{name} just subbed, you legend!" },
      gift: { on: true, msg: "{name} gifted {amount} subs! Thank you!" },
      raid: { on: true, msg: "Raid from {name} with {viewers} people, welcome in!" },
      bits: { on: false, msg: "Thanks for the {amount} bits {name}!" },
      donation: { on: true, msg: "{name} donated {amount}! Thank you so much 💜" },
    },
    ads: { every: 0, warn: true },
    golive: { on: true, webhook: "", msg: "@everyone {channel} is live! {title}" },
    welcome: { on: false, msg: "Welcome in {name}, glad you're here! 💜" },
    raidSo: true,
    rewards: [],
    songs: { on: true, maxLen: 6, perUser: 1, max: 20, badwords: true, voteskip: false, backup: "", backupIds: [] },
    giveaway: { on: true, followers: true, subsDouble: true, mustChat: false },
    queue: { on: true, subSkip: true },
    counters: [{ key: "death", name: "Deaths", val: 0 }],
    page: { on: true },
    overlay: overlayDefaults(),
    playerKey: crypto.randomUUID().slice(0, 12),
    login,
  };
}

export async function channel(env, uid) {
  const r = await one(env, "SELECT * FROM channels WHERE uid=?", uid);
  if (!r) return null;
  const base = defaults(r.login);
  const cfg = { ...base, ...JSON.parse(r.cfg || "{}") };
  for (const k of ["builtins", "filters", "thanks", "ads", "golive", "welcome", "songs", "giveaway", "queue", "page"]) cfg[k] = { ...base[k], ...(cfg[k] || {}) };
  cfg.overlay = cleanOverlay(cfg.overlay);
  return { uid: r.uid, login: r.login, cfg, app_seen: r.app_seen || 0 };
}
export const saveCfg = (env, uid, cfg) => run(env, "UPDATE channels SET cfg=? WHERE uid=?", JSON.stringify(cfg), uid);
export async function channelByLogin(env, login) {
  const r = await one(env, "SELECT uid FROM channels WHERE login=?", String(login || "").toLowerCase());
  return r ? channel(env, r.uid) : null;
}

// Saving from the dashboard: only what changed there (mine compared with base, what the dashboard had before) goes on
// top of what is saved now (cur), so an old open tab can't undo changes made in chat or by someone else.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
export function mergeObj(base, mine, cur) {
  const out = { ...cur };
  for (const k of Object.keys(mine)) {
    if (same(mine[k], base[k])) continue;
    out[k] = isObj(mine[k]) && isObj(base[k]) && isObj(cur[k]) ? mergeObj(base[k], mine[k], cur[k]) : mine[k];
  }
  return out;
}
export function mergeList(base, mine, cur, key) {        // commands and counters: matched by their name
  const find = (list, x) => list.find(y => y[key] === x[key]);
  const out = [];
  for (const m of mine) {
    const b = find(base, m), c = find(cur, m);
    if (b && c) out.push(mergeObj(b, m, c));
    else if (!b || !same(b, m)) out.push(m);             // new or edited here (untouched here but gone from cur = deleted elsewhere)
  }
  return out.concat(cur.filter(c => !find(base, c) && !find(mine, c)));       // added elsewhere since the dashboard loaded
}
export const mergeWords = (base, mine, cur) =>           // banned words and regulars
  [...new Set([...cur.filter(w => mine.includes(w) || !base.includes(w)), ...mine.filter(w => !base.includes(w))])];

// ------------------------------------------------------------------ tokens (kept encrypted)
async function key(env) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode((env.TWITCH_BOT_CLIENT_SECRET || "dev") + ":yappi-web"));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function seal(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), new TextEncoder().encode(JSON.stringify(obj)));
  return b64(iv) + "." + b64(ct);
}
export async function unseal(env, s) {
  try {
    const [iv, ct] = String(s).split(".");
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await key(env), unb64(ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { return null; }
}
export async function hmacHex(secret, text) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map(x => x.toString(16).padStart(2, "0")).join("");
}
export const eventsubSecret = env => hmacHex(env.TWITCH_BOT_CLIENT_SECRET || "dev", "yappi-eventsub").then(h => h.slice(0, 40));

export async function saveUserToken(env, uid, tok) {
  await run(env, "INSERT INTO tokens (uid,data,updated) VALUES (?,?,?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data, updated=excluded.updated",
    uid, await seal(env, tok), now());
}
// a working user token for uid ("bot" = the Yappi bot account). Refreshed when it is close to running out.
export async function userToken(env, uid) {
  const r = await one(env, "SELECT data FROM tokens WHERE uid=?", uid);
  if (!r) return null;
  const t = await unseal(env, r.data);
  if (!t) return null;
  if (t.expires && t.expires - now() > 120000) return t.access;
  if (!t.refresh) return t.access;
  const res = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST", body: new URLSearchParams({
    client_id: env.TWITCH_BOT_CLIENT_ID, client_secret: env.TWITCH_BOT_CLIENT_SECRET, grant_type: "refresh_token", refresh_token: t.refresh }) });
  if (!res.ok) return null;
  const d = await res.json();
  await saveUserToken(env, uid, { ...t, access: d.access_token, refresh: d.refresh_token || t.refresh, expires: now() + (d.expires_in || 3600) * 1000 });
  return d.access_token;
}
export async function appToken(env, fresh = false) {
  if (!fresh) { const t = await env.TESTERS.get("bot:apptoken"); if (t) return t; }
  const r = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST",
    body: new URLSearchParams({ client_id: env.TWITCH_BOT_CLIENT_ID, client_secret: env.TWITCH_BOT_CLIENT_SECRET, grant_type: "client_credentials" }) });
  if (!r.ok) throw new Error("app token " + r.status);
  const d = await r.json();
  await env.TESTERS.put("bot:apptoken", d.access_token, { expirationTtl: Math.max(300, (d.expires_in || 3600) - 600) });
  return d.access_token;
}
export async function botAccount(env) {
  const v = await env.TESTERS.get("bot:account");
  if (!v && env.WEB_DRYRUN === "1") return { login: "yappibot", user_id: "100" };
  return v ? JSON.parse(v) : null;
}

// one Twitch API call. as: "app", "bot" or a channel uid (that streamer's own token)
export async function helix(env, as, method, path, body) {
  if (env.WEB_DRYRUN === "1") {
    const out = { as, method, path, body, at: now() };
    const log = (await getState(env, "_dry", "calls", [])).slice(-199);
    log.push(out);
    await setState(env, "_dry", "calls", log);
    return { ok: true, status: 200, data: fakeHelix(path) };
  }
  const tok = as === "app" ? await appToken(env) : await userToken(env, as);
  if (!tok) return { ok: false, status: 401, data: { message: "no login" } };
  const go = t => fetch(HELIX + path, { method, headers: { "Client-Id": env.TWITCH_BOT_CLIENT_ID, Authorization: "Bearer " + t,
    ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let r = await go(tok);
  if (r.status === 401 && as === "app") r = await go(await appToken(env, true));
  const data = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}
function fakeHelix(path) {
  if (path.startsWith("/channels/followers")) return { data: [{ followed_at: new Date(now() - 400 * 86400000).toISOString() }], total: 1 };
  if (path.startsWith("/channels?")) return { data: [{ title: "Test stream", game_name: "Just Chatting" }] };
  if (path.startsWith("/streams")) return { data: [{ started_at: new Date(now() - 3600000 * 1.5).toISOString() }] };
  if (path.startsWith("/users")) return { data: [{ id: "999", login: "someone", display_name: "Someone" }] };
  if (path.startsWith("/moderation/moderators")) return { data: [{ user_id: "999" }] };
  if (path.startsWith("/moderation/channels")) return { data: [] };
  return { data: [{ is_sent: true }] };
}

// the bot says something in a channel
export async function say(env, uid, message, reply_to) {
  const b = await botAccount(env);
  if (!b) return false;
  message = String(message || "").replace(/\s+/g, " ").trim().slice(0, 450);
  if (!message) return false;
  const r = await helix(env, "app", "POST", "/chat/messages", { broadcaster_id: uid, sender_id: b.user_id, message, ...(reply_to ? { reply_parent_message_id: reply_to } : {}) });
  return r.ok;
}
async function modCall(env, uid, method, path, body) {
  const b = await botAccount(env);
  if (!b) return { ok: false };
  const sep = path.includes("?") ? "&" : "?";
  return helix(env, "bot", method, `${path}${sep}broadcaster_id=${uid}&moderator_id=${b.user_id}`, body);
}
export const timeout = (env, uid, user_id, secs, reason) =>
  modCall(env, uid, "POST", "/moderation/bans", { data: { user_id, ...(secs ? { duration: secs } : {}), reason: reason || "Yappi" } });
export const deleteMsg = (env, uid, mid) => modCall(env, uid, "DELETE", "/moderation/chat?message_id=" + encodeURIComponent(mid));
export const clearChat = (env, uid) => modCall(env, uid, "DELETE", "/moderation/chat");
export async function userByLogin(env, login) {
  const r = await helix(env, "app", "GET", "/users?login=" + encodeURIComponent(String(login).toLowerCase().replace(/^@/, "")));
  return r.ok && r.data.data && r.data.data[0] || null;
}
export async function shoutout(env, uid, login, cfg) {
  const u = await userByLogin(env, login);
  if (!u) return false;
  const bi = (cfg && cfg.builtins) || {};
  let ok = true;
  if (bi.soTwitch !== false) {          // Twitch's own shoutout card (can be turned off in Commands › Built in)
    const b = await botAccount(env);
    const r = await helix(env, "bot", "POST", `/chat/shoutouts?from_broadcaster_id=${uid}&to_broadcaster_id=${u.id}&moderator_id=${b.user_id}`);
    ok = r.ok;
  }
  if (bi.soChat !== false) {            // the message in chat
    const ch = await helix(env, "app", "GET", "/channels?broadcaster_id=" + u.id);
    const game = ch.ok && ch.data.data && ch.data.data[0] ? ch.data.data[0].game_name : "";
    await say(env, uid, `Go show ${u.display_name} some love at twitch.tv/${u.login}` + (game ? ` (last playing ${game})` : ""));
  }
  return ok;
}

// ------------------------------------------------------------------ who can use what
export async function allowed(env, login) {
  if (owners(env).includes(login)) return true;
  const t = await getTester(env, login);
  return !!t && t.status === "approved";
}
// a denied or removed tester's web bot stops: their access is checked again every 10 minutes
// the web bot is open to everyone (set WEB_OPEN=0 in Cloudflare to go back to testers only); a denied tester stays out
export async function webAllowed(env, login) {
  if (env.WEB_OPEN === "0") return allowed(env, login);
  if (owners(env).includes(login)) return true;
  const t = await getTester(env, login);
  return !(t && t.status === "denied");
}
export async function stillAllowed(env, ch) {
  const c = await getState(env, ch.uid, "access", null);
  if (c && now() - c.at < 600000) return c.ok;
  const ok = await webAllowed(env, ch.login);
  await setState(env, ch.uid, "access", { ok, at: now() });
  return ok;
}
const ROLE = { all: 0, subs: 1, vips: 2, mods: 3 };
function roleOf(ev) {
  const b = (ev.badges || []).map(x => x.set_id);
  if (ev.chatter_user_id === ev.broadcaster_user_id || b.includes("broadcaster")) return 4;
  if (b.includes("moderator")) return 3;
  if (b.includes("vip")) return 2;
  if (b.includes("subscriber") || b.includes("founder")) return 1;
  return 0;
}

// ------------------------------------------------------------------ fill in {name} {followage} ...
const ago = ms => {
  const d = Math.floor(ms / 86400000), y = Math.floor(d / 365), mo = Math.floor((d % 365) / 30), dd = d % 30;
  if (y) return `${y} year${y > 1 ? "s" : ""}` + (mo ? `, ${mo} month${mo > 1 ? "s" : ""}` : "");
  if (mo) return `${mo} month${mo > 1 ? "s" : ""}` + (dd ? `, ${dd} day${dd > 1 ? "s" : ""}` : "");
  if (d) return `${d} day${d > 1 ? "s" : ""}`;
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60;
  return h ? `${h}h ${m}m` : `${m} minutes`;
};
export async function fill(env, ch, text, ctx) {
  let out = String(text || "");
  const args = ctx.args || [];
  const rep = async (tag, fn) => { if (out.includes(tag)) out = out.split(tag).join(await fn()); };
  await rep("{name}", () => ctx.name || "");
  await rep("{touser}", () => (args[0] || ctx.name || "").replace(/^@/, ""));
  await rep("{args}", () => args.join(" "));
  await rep("{channel}", () => ch.login);
  await rep("{amount}", () => String(ctx.amount ?? ""));
  await rep("{viewers}", () => String(ctx.viewers ?? ""));
  await rep("{followage}", async () => {
    const b = await botAccount(env);
    const r = await helix(env, "bot", "GET", `/channels/followers?broadcaster_id=${ch.uid}&user_id=${ctx.user_id}`);
    const f = r.ok && r.data.data && r.data.data[0];
    if (!f) return "not followed yet";
    return ago(now() - Date.parse(f.followed_at));
  });
  await rep("{uptime}", async () => {
    const r = await helix(env, "app", "GET", "/streams?user_id=" + ch.uid);
    const s = r.ok && r.data.data && r.data.data[0];
    return s ? ago(now() - Date.parse(s.started_at)) : "offline right now";
  });
  const chInfo = async () => { const r = await helix(env, "app", "GET", "/channels?broadcaster_id=" + ch.uid); return (r.ok && r.data.data && r.data.data[0]) || {}; };
  await rep("{game}", async () => (await chInfo()).game_name || "");
  await rep("{title}", async () => (await chInfo()).title || "");
  await rep("{song}", async () => { const s = await nowSong(env, ch.uid); return s ? s.title : "nothing"; });
  if (out.includes("{count}")) {
    const k = "cnt:" + (ctx.cmd || "");
    const n = ((await getState(env, ch.uid, k, 0)) || 0) + 1;
    await setState(env, ch.uid, k, n);
    out = out.split("{count}").join(String(n));
  }
  out = out.replace(/\{random:([^}]+)\}/g, (_, opts) => { const o = opts.split("|"); return o[Math.floor(Math.random() * o.length)]; });
  return out;
}

// ------------------------------------------------------------------ spam filters
const LINK = /\b((https?:\/\/)?([a-z0-9-]+\.)+(com|net|org|gg|tv|io|ly|me|co|uk|xyz|info|ru|link|app|dev|shop|store|live)\b(\/\S*)?)/i;
const SCAM = /(cheap|buy|best|free)\s+(viewers|followers|primes?)|bigfollows|streamboo|dogehype/i;
const SLURS = /\b(n[i1]gg(a|er)s?|f[a@]gg?[o0]ts?|r[e3]t[a@]rds?|tr[a@]nn(y|ies))\b/i;
// a song request may carry a YouTube link: leave that link out of the link check (any other link still counts)
const YT_LINK = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+$/i;
function linkText(cfg, text) {
  if (!cfg.songs.on || !cfg.builtins.sr || !/^!(sr|songrequest)\s/i.test(text)) return text;
  return text.split(/\s+/).filter(w => !YT_LINK.test(w)).join(" ");
}
function filterHit(cfg, text, ev, recent, raid) {
  const f = cfg.filters;
  if (SCAM.test(text)) return { k: "scam", act: "delete", why: "that's not allowed here" };
  if (SLURS.test(text)) return { k: "banned", act: "delete", why: "that's not allowed here" };
  for (const w of cfg.banned || []) if (w && text.toLowerCase().includes(String(w).toLowerCase())) return { k: "banned", act: "delete", why: "that word isn't allowed here" };
  if (f.links && LINK.test(linkText(cfg, text))) return { k: "links", act: "delete", why: "no links please (ask a mod for a !permit)" };
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (raid) return null;      // 5 minutes after a raid: raid emotes, caps and hype are welcome (links and banned words still count)
  if (f.caps && letters.length >= 15 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) return { k: "caps", act: "warn", why: "easy on the caps" };
  const sym = text.replace(/[\p{L}\p{N}\s]/gu, "");
  if (f.symbols && text.length >= 15 && sym.length / text.length > 0.5) return { k: "symbols", act: "delete", why: "no symbol spam please" };
  if (f.repeats && recent >= 3) return { k: "repeats", act: "warn", why: "no need to repeat that" };
  const emotes = (ev.message && ev.message.fragments || []).filter(x => x.type === "emote").length;
  if (f.emotes && emotes > 10) return { k: "emotes", act: "delete", why: "too many emotes" };
  if (f.long && text.length > 350) return { k: "long", act: "delete", why: "message too long" };
  if (f.lang && /[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]{6,}/.test(text)) return { k: "lang", act: "remind", why: "please keep chat in English" };
  return null;
}

// ------------------------------------------------------------------ songs
const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/;
const BAD_TITLE = /\b(earrape|ear rape|10 hours|1 hour|loud|nsfw|porn|hentai)\b/i;
async function ytInfo(env, vid) {
  if (env.WEB_DRYRUN === "1") return { vid, title: "Test song " + vid, secs: 200 };
  try {
    const r = await fetch("https://www.youtube.com/watch?v=" + vid, { headers: { "accept-language": "en", "user-agent": "Mozilla/5.0" } });
    const h = await r.text();
    const t = (h.match(/"title":"((?:[^"\\]|\\.)*)","lengthSeconds":"(\d+)"/) || []);
    if (t[1]) return { vid, title: JSON.parse('"' + t[1] + '"'), secs: +t[2] };
    const o = await fetch("https://www.youtube.com/oembed?format=json&url=https://youtu.be/" + vid).then(x => x.ok ? x.json() : null);
    return o ? { vid, title: o.title, secs: 0 } : null;
  } catch (e) { return null; }
}
async function ytSearch(env, q) {
  if (env.WEB_DRYRUN === "1") return "dQw4w9WgXcQ";
  try {
    const h = await fetch("https://www.youtube.com/results?sp=EgIQAQ%253D%253D&search_query=" + encodeURIComponent(q),
      { headers: { "accept-language": "en", "user-agent": "Mozilla/5.0" } }).then(r => r.text());
    const m = h.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
    return m ? m[1] : null;
  } catch (e) { return null; }
}
export async function ytPlaylist(env, link) {
  const m = String(link).match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (!m) return [];
  if (env.WEB_DRYRUN === "1") return ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"];
  try {
    const h = await fetch("https://www.youtube.com/playlist?list=" + m[1], { headers: { "accept-language": "en", "user-agent": "Mozilla/5.0" } }).then(r => r.text());
    return [...new Set([...h.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)].map(x => x[1]))].slice(0, 200);
  } catch (e) { return []; }
}
export async function ytFind(env, q) {       // the first few results, to pick from on the dashboard
  const m = String(q).match(YT);
  if (m) { const i = await ytInfo(env, m[1]); return i ? [i] : []; }
  if (env.WEB_DRYRUN === "1") return ["dQw4w9WgXcQ", "aaaaaaaaaaa"].map((vid, i) => ({ vid, title: q + " " + (i + 1), secs: 200 + i, by: "Test channel" }));
  try {
    const h = await fetch("https://www.youtube.com/results?sp=EgIQAQ%253D%253D&search_query=" + encodeURIComponent(String(q).slice(0, 120)), { headers: { "accept-language": "en", "user-agent": "Mozilla/5.0" } }).then(r => r.text());
    const str = (b, re) => { const x = b.match(re); try { return x ? JSON.parse('"' + x[1] + '"') : ""; } catch (e) { return ""; } }, out = [];
    for (const b of h.split('"videoRenderer":{').slice(1)) {
      const vid = (b.match(/^"videoId":"([A-Za-z0-9_-]{11})"/) || [])[1], title = str(b, /"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/), len = str(b, /"lengthText":\{.{0,200}?"simpleText":"([\d:]+)"/);
      if (vid && title && len && !out.some(o => o.vid === vid)) out.push({ vid, title, secs: len.split(":").reduce((n, x) => n * 60 + +x, 0), by: str(b, /"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/) });
      if (out.length >= 6) break;
    }
    return out;
  } catch (e) { return []; }
}
export async function addSong(env, uid, vid, by, first) {        // from the dashboard: no limits, and "Play now" goes to the front
  const info = await ytInfo(env, vid); if (!info) return null;
  let id = null;
  if (first) id = Math.min(0, (await one(env, "SELECT MIN(id) m FROM songs")).m || 0) - 1;          // before everything else (numbers are shared by all channels)
  await run(env, "INSERT INTO songs (id,uid,vid,title,secs,by,at) VALUES (?,?,?,?,?,?,?)", id, uid, vid, info.title.slice(0, 120), info.secs || 0, by, now());
  return info;
}
// the music player's settings: volume, shuffle, which player is the one playing, and the last button pressed somewhere else
export const music = async (env, uid) => ({ vol: 60, shuffle: true, pid: "", ctl: { n: 0, do: "" }, ...(await getState(env, uid, "mus", {})) });
export async function musicDo(env, uid, what) { const m = await music(env, uid); await setState(env, uid, "mus", { ...m, ctl: { n: m.ctl.n + 1, do: what } }); }
export async function nowSong(env, uid) {
  return one(env, "SELECT * FROM songs WHERE uid=? AND done=0 ORDER BY id LIMIT 1", uid);
}
export async function songQueue(env, uid) {
  return all(env, "SELECT id, vid, title, secs, by FROM songs WHERE uid=? AND done=0 ORDER BY id LIMIT 50", uid);
}
async function requestSong(env, ch, ev, q, role) {
  const s = ch.cfg.songs;
  const name = ev.chatter_user_name;
  if (!q) return say(env, ch.uid, `@${name} type !sr with a song name or YouTube link`);
  const mine = await one(env, "SELECT COUNT(*) n FROM songs WHERE uid=? AND done=0 AND by=?", ch.uid, name);
  if (role < 3 && mine.n >= (s.perUser || 1)) return say(env, ch.uid, `@${name} you've already got ${mine.n} in the queue`);
  const total = await one(env, "SELECT COUNT(*) n FROM songs WHERE uid=? AND done=0", ch.uid);
  if (total.n >= (s.max || 20)) return say(env, ch.uid, `@${name} the queue is full right now`);
  const m = q.match(YT);
  const vid = m ? m[1] : await ytSearch(env, q);
  if (!vid) return say(env, ch.uid, `@${name} couldn't find that one, try a YouTube link`);
  const info = await ytInfo(env, vid);
  if (!info) return say(env, ch.uid, `@${name} couldn't load that video`);
  if (s.maxLen && info.secs > s.maxLen * 60) return say(env, ch.uid, `@${name} that's too long (max ${s.maxLen} min)`);
  if (s.badwords && BAD_TITLE.test(info.title)) return say(env, ch.uid, `@${name} can't play that one`);
  await run(env, "INSERT INTO songs (uid,vid,title,secs,by,at) VALUES (?,?,?,?,?,?)", ch.uid, vid, info.title.slice(0, 120), info.secs || 0, name, now());
  const pos = (await one(env, "SELECT COUNT(*) n FROM songs WHERE uid=? AND done=0", ch.uid)).n;
  return say(env, ch.uid, `@${name} added "${info.title.slice(0, 80)}" (#${pos} in the queue)`);
}
export async function skipSong(env, uid) {
  let cur = await nowSong(env, uid);
  if (cur) await run(env, "UPDATE songs SET done=1 WHERE id=?", cur.id);
  else { await musicDo(env, uid, "next"); const p = await getState(env, uid, "pl", null); if (p && p.on && p.title && now() - p.at < 130000) cur = { title: p.title }; }       // a song from the playlist
  await run(env, "DELETE FROM entries WHERE uid=? AND kind='voteskip'", uid);
  return cur;
}

// ------------------------------------------------------------------ giveaways, queue, quotes
export async function giveaway(env, uid) {
  return getState(env, uid, "giveaway", { state: "ready", prize: "", winner: "" });
}
export async function pickWinner(env, ch) {
  const rows = await all(env, "SELECT user, w FROM entries WHERE uid=? AND kind='gw'", ch.uid);
  const gw = await giveaway(env, ch.uid);
  const pool = rows.filter(r => r.user !== gw.winner);
  if (!pool.length) return null;
  let total = pool.reduce((a, r) => a + r.w, 0), x = Math.random() * total, pick = pool[0].user;
  for (const r of pool) { x -= r.w; if (x <= 0) { pick = r.user; break; } }
  gw.state = "won"; gw.winner = pick; gw.claimed = false;      // a redraw: the new winner has to claim it too
  await setState(env, ch.uid, "giveaway", gw);
  await say(env, ch.uid, `🎉 @${pick} won ${gw.prize || "the giveaway"}! Say something in chat within 60 seconds to claim it.`);
  return pick;
}

// ------------------------------------------------------------------ the chat message handler
export async function onChat(env, ev) {
  const uid = ev.broadcaster_user_id;
  const ch = await channel(env, uid);
  if (!ch || !(await stillAllowed(env, ch))) return;
  const b = await botAccount(env);
  const text = String(ev.message && ev.message.text || "").trim();
  const name = ev.chatter_user_name || ev.chatter_user_login;
  const login = ev.chatter_user_login;
  if (b && ev.chatter_user_id === b.user_id) {               // our own messages: logged (What the bot did), never answered
    await run(env, "INSERT INTO logs (uid,at,user,msg,mid,tag) VALUES (?,?,?,?,?,?)", uid, now(), name, text.slice(0, 500), ev.message_id || "", "");
    return;
  }
  if (ev.source_broadcaster_user_id && ev.source_broadcaster_user_id !== uid) return;   // Shared Chat: a message from the other channel, not ours to answer
  await run(env, "INSERT INTO logs (uid,at,user,msg,mid,tag) VALUES (?,?,?,?,?,?)", uid, now(), name, text.slice(0, 500), ev.message_id || "", "");
  const u = await one(env, "INSERT INTO users (uid,user_id,login,msgs,last) VALUES (?,?,?,1,?) ON CONFLICT(uid,user_id) DO UPDATE SET msgs=msgs+1, last=excluded.last, login=excluded.login RETURNING msgs",
    uid, ev.chatter_user_id, name, now());
  await run(env, "INSERT INTO state (uid,k,v) VALUES (?,'msgs','1') ON CONFLICT(uid,k) DO UPDATE SET v=CAST(v AS INTEGER)+1", uid);
  if (Math.random() < 0.01) await run(env, "DELETE FROM logs WHERE uid=? AND at<?", uid, now() - 7 * 86400000);     // logs are kept for 7 days

  const cfg = ch.cfg;
  if (!cfg.on || cfg.paused) return;
  if (now() - ch.app_seen < 150000) return;                         // the Yappi app is open: it runs chat, the web bot rests
  let role = roleOf(ev);
  const regular = (cfg.regulars || []).map(x => x.toLowerCase()).includes(login) || (cfg.autoReg > 0 && u && u.msgs >= cfg.autoReg);

  // spam filters
  if (role < 2 && !regular && cfg.filters.on !== false) {
    const permit = await getState(env, uid, "permit:" + login);
    const recent = cfg.filters.repeats ? (await one(env, "SELECT COUNT(*) n FROM logs WHERE uid=? AND user=? AND msg=? AND at>?", uid, name, text.slice(0, 500), now() - 60000)).n : 0;
    const raidAt = await getState(env, uid, "raid_at", 0);
    let hit = filterHit(cfg, text, ev, recent, now() - raidAt < 300000);
    if (hit && hit.k === "links" && permit && permit > now()) { hit = null; await delState(env, uid, "permit:" + login); }
    if (hit && hit.k === "scam" && (!u || u.msgs <= 3) && role < 1) {      // a brand-new account selling viewers: a spam bot, banned straight away (no warning)
      await deleteMsg(env, uid, ev.message_id);
      await timeout(env, uid, ev.chatter_user_id, 0, "Yappi: spam bot (selling viewers or followers)");
      await run(env, "UPDATE logs SET tag=? WHERE uid=? AND mid=?", "Banned · spam bot", uid, ev.message_id || "");
      return;
    }
    if (hit) {
      const strikesKey = "strike:" + login;
      const strikes = await getState(env, uid, strikesKey, { n: 0, at: 0 });
      const again = now() - strikes.at < 600000 && strikes.n >= 1;
      await setState(env, uid, strikesKey, { n: again ? strikes.n + 1 : 1, at: now() });
      let tag = "";
      if (again && hit.act !== "remind") {
        const secs = cfg.filters.level === "strict" ? 300 : 60;
        await timeout(env, uid, ev.chatter_user_id, secs, "Yappi: " + hit.k);
        tag = `Timed out ${secs}s · ${hit.k}`;
      } else if (hit.act === "delete") {
        await deleteMsg(env, uid, ev.message_id);
        await say(env, uid, `@${name} ${hit.why}`);
        tag = "Deleted · " + hit.k;
      } else {
        await say(env, uid, `@${name} ${hit.why}`);
        tag = (hit.act === "remind" ? "Reminded · " : "Warned · ") + hit.k;
      }
      await run(env, "UPDATE logs SET tag=? WHERE uid=? AND mid=?", tag, uid, ev.message_id || "");
      return;
    }
  }

  // commands
  if (u && u.msgs === 1 && cfg.welcome && cfg.welcome.on && role < 3 && !/bot$|^(nightbot|streamelements|streamlabs|moobot|fossabot|wizebot|sery_bot)$/i.test(login)) {
    await say(env, uid, await fill(env, ch, cfg.welcome.msg || "Welcome in {name}!", { name }));      // the first time someone talks in this channel
  }
  if (text.startsWith("!")) {
    const parts = text.split(/\s+/), cmd = parts[0].toLowerCase(), args = parts.slice(1);
    const handled = await command(env, ch, ev, cmd, args, role, name, login);
    if (handled) return;
  }

  // giveaway "must be chatting": the winner claims by talking
  const gw = await giveaway(env, uid);
  if (gw.state === "won" && gw.winner && gw.winner.toLowerCase() === name.toLowerCase() && !gw.claimed) {
    gw.claimed = true; await setState(env, uid, "giveaway", gw);
    await say(env, uid, `@${name} claimed it! GG`);
  }

  await timersAndAds(env, ch);
}

async function cooldownOk(env, uid, k, secs) {
  if (!secs) return true;
  const last = await getState(env, uid, "cd:" + k, 0);
  if (now() - last < secs * 1000) return false;
  await setState(env, uid, "cd:" + k, now());
  return true;
}

async function command(env, ch, ev, cmd, args, role, name, login) {
  const uid = ch.uid, cfg = ch.cfg, mod = role >= 3;
  const reply = t => say(env, uid, t);

  // counters: !death shows it, mods: !death + / !death - / !death 5
  for (const c of cfg.countersOn !== false ? cfg.counters || [] : []) {
    if (cmd !== "!" + c.key) continue;
    if (mod && args[0]) {
      const a = args[0];
      c.val = a === "+" || a === "+1" ? c.val + 1 : a === "-" || a === "-1" ? Math.max(0, c.val - 1) : /^\d+$/.test(a) ? +a : c.val;
      await saveCfg(env, uid, cfg);
    }
    await reply(`${c.name}: ${c.val}`);
    return true;
  }

  switch (cmd) {
    case "!commands":
      if (!cfg.builtins.commands) break;
      await reply(`Commands: yappi.uk/c/${ch.login}`); return true;
    case "!so": case "!shoutout":
      if (!mod || !cfg.builtins.so || !args[0]) break;
      await shoutout(env, uid, args[0], cfg); return true;
    case "!permit":
      if (!mod || !cfg.permit || !args[0]) break;
      await setState(env, uid, "permit:" + args[0].replace(/^@/, "").toLowerCase(), now() + 60000);
      await reply(`@${args[0].replace(/^@/, "")} you can post one link in the next 60 seconds`); return true;
    case "!command": {
      if (!mod) break;
      const [act, nm, ...rest] = args;
      const n = String(nm || "").toLowerCase().replace(/^(?!!)/, "!");
      if (!act || !nm) { await reply("Use: !command add !name reply / !command edit !name reply / !command del !name"); return true; }
      const i = cfg.commands.findIndex(c => c.name === n);
      if (act === "add" || act === "edit") {
        if (!rest.length) { await reply("Add the reply after the name"); return true; }
        if (i >= 0) cfg.commands[i].reply = rest.join(" "); else cfg.commands.push({ name: n, reply: rest.join(" "), who: "all", cd: 5, on: true });
        await saveCfg(env, uid, cfg); await reply(`${n} saved`); return true;
      }
      if (act === "del" || act === "delete" || act === "remove") {
        if (i >= 0) { cfg.commands.splice(i, 1); await saveCfg(env, uid, cfg); }
        await reply(`${n} removed`); return true;
      }
      break;
    }
    case "!votekick": {
      if (!cfg.votekick || !args[0]) break;
      const target = args[0].replace(/^@/, "").toLowerCase();
      if (target === ch.login) return true;
      const kind = "vk:" + target;
      await run(env, "DELETE FROM entries WHERE uid=? AND kind=? AND at<?", uid, kind, now() - 120000);
      await run(env, "INSERT OR IGNORE INTO entries (uid,kind,user,at) VALUES (?,?,?,?)", uid, kind, login, now());
      const n = (await one(env, "SELECT COUNT(*) n FROM entries WHERE uid=? AND kind=?", uid, kind)).n;
      if (n >= 5) {
        const u = await userByLogin(env, target);
        if (u) await timeout(env, uid, u.id, 300, "Yappi votekick");
        await run(env, "DELETE FROM entries WHERE uid=? AND kind=?", uid, kind);
        await reply(`Chat voted: ${target} is timed out for 5 minutes`);
      } else await reply(`Votekick ${target}: ${n}/5`);
      return true;
    }
    case "!quote": {
      if (!cfg.builtins.quote) break;
      if (args[0] === "add" && (role >= 2) && args.length > 1) {
        const n = ((await one(env, "SELECT MAX(n) m FROM quotes WHERE uid=?", uid)).m || 0) + 1;
        await run(env, "INSERT INTO quotes (uid,n,text,by,at) VALUES (?,?,?,?,?)", uid, n, args.slice(1).join(" ").slice(0, 300), name, now());
        await reply(`Quote #${n} saved`); return true;
      }
      if ((args[0] === "del" || args[0] === "delete") && mod && /^\d+$/.test(args[1] || "")) {
        await run(env, "DELETE FROM quotes WHERE uid=? AND n=?", uid, +args[1]); await reply(`Quote #${args[1]} removed`); return true;
      }
      const q = /^\d+$/.test(args[0] || "") ? await one(env, "SELECT * FROM quotes WHERE uid=? AND n=?", uid, +args[0])
        : await one(env, "SELECT * FROM quotes WHERE uid=? ORDER BY RANDOM() LIMIT 1", uid);
      if (await cooldownOk(env, uid, "!quote", 5)) await reply(q ? `#${q.n}: "${q.text}"` : "No quotes yet. Mods and VIPs: !quote add ...");
      return true;
    }
    case "!top": {
      if (!cfg.builtins.top) break;
      if (!(await cooldownOk(env, uid, "!top", 30))) return true;
      const rows = await all(env, "SELECT login, msgs FROM users WHERE uid=? AND login<>? ORDER BY msgs DESC LIMIT 5", uid, ch.login);
      await reply("Most active: " + (rows.map((r, i) => `${i + 1}. ${r.login} (${r.msgs})`).join(", ") || "nobody yet")); return true;
    }
    case "!join": {
      const gw = await giveaway(env, uid);
      if (gw.state !== "open" || cfg.giveaway.on === false) break;
      if (cfg.giveaway.followers && role < 4) {
        const r = await helix(env, "bot", "GET", `/channels/followers?broadcaster_id=${uid}&user_id=${ev.chatter_user_id}`);
        if (r.ok && !(r.data.data || []).length) { await reply(`@${name} follow first to join`); return true; }
      }
      await run(env, "INSERT OR IGNORE INTO entries (uid,kind,user,at,w) VALUES (?,?,?,?,?)", uid, "gw", name, now(), cfg.giveaway.subsDouble && role >= 1 ? 2 : 1);
      return true;
    }
    case "!queue": case "!leave": {
      if (cfg.queue.on === false) break;
      const q = await getState(env, uid, "queue", { open: false });
      if (cmd === "!leave" || args[0] === "leave") { await run(env, "DELETE FROM entries WHERE uid=? AND kind='q' AND user=?", uid, name); await reply(`@${name} left the queue`); return true; }
      if (!q.open) { await reply("The queue is closed right now"); return true; }
      const w = cfg.queue.subSkip && role >= 1 ? 2 : 1;
      await run(env, "INSERT OR IGNORE INTO entries (uid,kind,user,at,w) VALUES (?,?,?,?,?)", uid, "q", name, now(), w);
      const pos = (await all(env, "SELECT user FROM entries WHERE uid=? AND kind='q' ORDER BY w DESC, at", uid)).findIndex(r => r.user === name) + 1;
      await reply(`@${name} you're #${pos} in the queue`); return true;
    }
    case "!sr": case "!songrequest":
      if (!cfg.songs.on || !cfg.builtins.sr) break;
      await requestSong(env, ch, ev, args.join(" "), role); return true;
    case "!song": {
      if (!cfg.songs.on) break;
      const s = await nowSong(env, uid);
      if (await cooldownOk(env, uid, "!song", 10)) await reply(s ? `Now playing: ${s.title} (asked by ${s.by})` : "No song request playing");
      return true;
    }
    case "!skip": case "!voteskip": {
      if (!cfg.songs.on) break;
      if (mod && cmd === "!skip") { const s = await skipSong(env, uid); if (s) await reply(`Skipped ${s.title}`); return true; }
      if (!cfg.songs.voteskip) break;
      await run(env, "INSERT OR IGNORE INTO entries (uid,kind,user,at) VALUES (?,?,?,?)", uid, "voteskip", login, now());
      const n = (await one(env, "SELECT COUNT(*) n FROM entries WHERE uid=? AND kind='voteskip'", uid)).n;
      if (n >= 3) { const s = await skipSong(env, uid); if (s) await reply(`Chat skipped ${s.title}`); }
      else await reply(`Skip vote ${n}/3`);
      return true;
    }
    case "!wrongsong": {
      const s = await one(env, "SELECT id, title FROM songs WHERE uid=? AND done=0 AND by=? ORDER BY id DESC LIMIT 1", uid, name);
      if (s) { await run(env, "DELETE FROM songs WHERE id=?", s.id); await reply(`@${name} removed ${s.title}`); }
      return true;
    }
  }

  // the streamer's own commands
  const c = cfg.cmdsOn === false ? null : (cfg.commands || []).find(x => x.on !== false && x.name.toLowerCase() === cmd);
  if (!c) return false;
  if (role < (ROLE[c.who] || 0)) return true;
  if (role < 3 && !(await cooldownOk(env, uid, c.name, c.cd || 0))) return true;
  await reply(await fill(env, ch, c.reply, { name, user_id: ev.chatter_user_id, args, cmd: c.name }));
  return true;
}

// timers and ads run when chat is active (checked on each message, at most one timer at a time)
async function timersAndAds(env, ch) {
  const uid = ch.uid, cfg = ch.cfg;
  const msgs = +(await getState(env, uid, "msgs", 0)) || 0;
  const live = await getState(env, uid, "live", null);
  const raw = await one(env, "SELECT v FROM state WHERE uid=? AND k='timers'", uid);
  const ts = raw ? JSON.parse(raw.v) : {};
  for (const t of !live ? [] : cfg.timersOn !== false ? cfg.timers || [] : []) {
    if (!t.on || !t.msg) continue;
    let last = ts[t.name] || { at: live.since, m: 0 };
    if (last.at < live.since) last = { at: live.since, m: last.m || 0 };      // a new stream: wait a full round first (it fired as soon as chat spoke)
    if (now() - last.at < (t.every || 20) * 60000) continue;
    if (cfg.timerActive && msgs - last.m < 5) continue;
    ts[t.name] = { at: now(), m: msgs };
    // claim it in one step: two chat messages at once both saw it due and it was said twice
    const v = JSON.stringify(ts);
    const res = raw ? await run(env, "UPDATE state SET v=? WHERE uid=? AND k='timers' AND v=?", v, uid, raw.v)
                    : await run(env, "INSERT INTO state (uid,k,v) VALUES (?,'timers',?) ON CONFLICT(uid,k) DO NOTHING", uid, v);
    if (!res || !res.meta || !res.meta.changes) break;      // another message got there first
    await say(env, uid, await fill(env, ch, t.msg, { name: ch.login }));
    break;
  }
  if (cfg.ads.every > 0 && live) {
    const a = await getState(env, uid, "ads", { at: live.since, warned: false });
    const due = a.at + cfg.ads.every * 60000;
    if (now() >= due) {
      await helix(env, uid, "POST", "/channels/commercial", { broadcaster_id: uid, length: 60 });
      await setState(env, uid, "ads", { at: now(), warned: false });
    } else if (cfg.ads.warn && !a.warned && now() >= due - 60000) {
      await say(env, uid, "Ad break in a minute, grab a drink!");
      await setState(env, uid, "ads", { ...a, warned: true });
    }
  }
}

// ------------------------------------------------------------------ other Twitch events
// what viewers wrote with a sub, bits or a donation, safe to show on stream: no links, nothing with a slur
export const onScreen = t => { const s = String(t || "").replace(/(https?:\/\/|www\.)\S*/gi, "").replace(/\s+/g, " ").trim(); return SLURS.test(s) ? "" : s; };
export const onScreenName = n => (SLURS.test(String(n || "")) ? "Someone" : n);
async function toOverlay(env, ch, type, ev) {
  const anon = ev.is_anonymous ? "Someone" : ev.user_name;
  if (type === "channel.follow") return pushAlert(env, ch, "follow", ev.user_name);
  if (type === "channel.subscribe") return ev.is_gift ? null : pushAlert(env, ch, "sub", ev.user_name);
  if (type === "channel.subscription.message") return pushAlert(env, ch, "resub", ev.user_name, ev.cumulative_months, onScreen(ev.message && ev.message.text));
  if (type === "channel.subscription.gift") return pushAlert(env, ch, "gift", anon, ev.total);
  if (type === "channel.raid") return pushAlert(env, ch, "raid", ev.from_broadcaster_user_name, ev.viewers);
  if (type === "channel.cheer") {
    await goalAdd(env, ch, "bits", ev.bits);
    return pushAlert(env, ch, "bits", anon, ev.bits, onScreen(String(ev.message || "").replace(/(^|\s)[a-z]+\d+(?=\s|$)/gi, " ")));      // without the "Cheer100" words
  }
}

export async function onEvent(env, type, ev) {
  if (type === "channel.chat.message") return onChat(env, ev);
  const uid = ev.broadcaster_user_id || ev.to_broadcaster_user_id;
  const ch = await channel(env, uid);
  if (!ch || !(await stillAllowed(env, ch))) return;
  const cfg = ch.cfg;
  if (type === "stream.online") {
    await setState(env, uid, "live", { since: now() });
    await setState(env, uid, "ads", { at: now(), warned: false });
    if (cfg.golive.on !== false && cfg.golive.webhook && /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(cfg.golive.webhook)) {
      const info = await helix(env, "app", "GET", "/channels?broadcaster_id=" + uid);
      const c = (info.ok && info.data.data && info.data.data[0]) || {};
      const text = String(cfg.golive.msg || "").split("{channel}").join(ch.login).split("{title}").join(c.title || "").split("{game}").join(c.game_name || "");
      await fetch(cfg.golive.webhook, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: `${text}\nhttps://twitch.tv/${ch.login}`.slice(0, 1900), allowed_mentions: { parse: ["everyone"] } }) }).catch(() => {});
    }
    return;
  }
  if (type === "stream.offline") { await delState(env, uid, "live"); return; }
  if (type === "automod.message.hold") {      // a message Twitch's AutoMod held back: chat bots never see it, so Yappi checks it here
    if (!cfg.on || cfg.paused || cfg.filters.on === false) return;
    const text = String(ev.message && ev.message.text || ""), scam = SCAM.test(text);
    if (!scam && !SLURS.test(text)) return;          // anything else stays for a mod to decide
    const b = await botAccount(env); if (!b) return;
    await helix(env, "bot", "POST", "/moderation/automod/message", { user_id: b.user_id, msg_id: ev.message_id, action: "DENY" });
    const u = await one(env, "SELECT msgs FROM users WHERE uid=? AND user_id=?", uid, ev.user_id);
    let tag = "Denied · AutoMod";
    if (scam && (!u || u.msgs <= 3)) { await timeout(env, uid, ev.user_id, 0, "Yappi: spam bot (selling viewers or followers)"); tag = "Banned · spam bot"; }
    await run(env, "INSERT INTO logs (uid,at,user,msg,mid,tag) VALUES (?,?,?,?,?,?)", uid, now(), ev.user_name || ev.user_login, text.slice(0, 500), ev.message_id || "", tag);
    return;
  }
  {     // the "Just happened" list on the dashboard's Home (kept even when the app is the one replying)
    const t = { "channel.follow": () => `${ev.user_name} followed`, "channel.subscribe": () => ev.is_gift ? "" : `${ev.user_name} subscribed`,
      "channel.subscription.message": () => `${ev.user_name} resubscribed`, "channel.subscription.gift": () => `${ev.is_anonymous ? "Someone" : ev.user_name} gifted ${ev.total} subs`,
      "channel.cheer": () => `${ev.is_anonymous ? "Someone" : ev.user_name} cheered ${ev.bits} bits`, "channel.raid": () => `${ev.from_broadcaster_user_name} raided with ${ev.viewers}` }[type];
    const text = t && t();
    if (text) { const list = await getState(env, uid, "events", []); list.unshift({ at: now(), text, kind: type.split(".").pop() }); await setState(env, uid, "events", list.slice(0, 25)); }
  }
  try { await toOverlay(env, ch, type, ev); } catch (e) { console.log("overlay alert failed", e && e.stack || e); }      // also when the chat bot is switched off
  if (!cfg.on || cfg.paused || now() - ch.app_seen < 150000) return;
  const th = cfg.thanks;
  const send = async (k, ctx) => { if (cfg.thanksOn !== false && th[k] && th[k].on) await say(env, uid, await fill(env, ch, th[k].msg, ctx)); };
  if (type === "channel.follow") {
    const f = await getState(env, uid, "follows", { at: 0, n: 0 });
    const burst = now() - f.at < 30000 ? f.n + 1 : 1;
    await setState(env, uid, "follows", { at: now(), n: burst });
    if (burst <= 3) await send("follow", { name: ev.user_name });
    else if (burst === 4) await say(env, uid, "So many new followers, welcome everyone!");
  }
  if (type === "channel.subscribe" && !ev.is_gift) await send("sub", { name: ev.user_name });
  if (type === "channel.subscription.message") await send("sub", { name: ev.user_name });
  if (type === "channel.subscription.gift") await send("gift", { name: ev.is_anonymous ? "Someone" : ev.user_name, amount: ev.total });
  if (type === "channel.cheer") await send("bits", { name: ev.is_anonymous ? "Someone" : ev.user_name, amount: ev.bits });
  if (type === "channel.raid") await setState(env, uid, "raid_at", now());
  if (type === "channel.raid") await send("raid", { name: ev.from_broadcaster_user_name, viewers: ev.viewers });
  if (type === "channel.raid" && cfg.raidSo !== false) await shoutout(env, uid, ev.from_broadcaster_user_login, cfg);      // like the app: raiders get a shoutout
  if (type === "channel.channel_points_custom_reward_redemption.add") {
    const title = String(ev.reward && ev.reward.title || "").toLowerCase().trim();
    const r = (cfg.rewards || []).find(x => x.on !== false && String(x.name || "").toLowerCase().trim() === title);
    if (r && r.reply) await say(env, uid, (await fill(env, ch, r.reply, { name: ev.user_name })).split("{input}").join(String(ev.user_input || "").slice(0, 200)));
  }
}

// ------------------------------------------------------------------ subscribe a channel to the events above
export const STREAMER_SCOPES = "channel:bot channel:manage:broadcast channel:manage:polls channel:manage:predictions channel:edit:commercial " +
  "channel:read:subscriptions bits:read moderation:read channel:manage:moderators channel:read:redemptions";
// "Delete my data" in Settings: stop the web bot for this channel and remove everything kept about it
export async function deleteChannel(env, uid) {
  const b = await botAccount(env);
  try {     // the bot stops listening: every event subscription for this channel goes
    let cursor = "";
    for (let i = 0; i < 5; i++) {
      const r = await helix(env, "app", "GET", "/eventsub/subscriptions?user_id=" + uid + (cursor ? "&after=" + cursor : ""));
      if (!r.ok) break;
      for (const s of r.data.data || []) {
        const c = s.condition || {};
        if (c.broadcaster_user_id === uid || c.to_broadcaster_user_id === uid) await helix(env, "app", "DELETE", "/eventsub/subscriptions?id=" + s.id);
      }
      cursor = r.data.pagination && r.data.pagination.cursor; if (!cursor) break;
    }
  } catch (e) {}
  try { if (b) await helix(env, uid, "DELETE", `/moderation/moderators?broadcaster_id=${uid}&user_id=${b.user_id}`); } catch (e) {}      // Yappibot stops being a mod
  try { await mediaWipe(env, uid); } catch (e) {}
  await env.WEB.batch(["channels", "tokens", "state", "logs", "users", "entries", "quotes", "songs", "actions", "donations", "alerts"]
    .map(t => env.WEB.prepare(`DELETE FROM ${t} WHERE uid=?`).bind(uid)).concat([env.WEB.prepare("DELETE FROM sessions WHERE user_id=?").bind(uid)]));
  return { ok: true };
}

export async function subscribeAll(env, uid, origin) {
  const b = await botAccount(env);
  if (!b) return { ok: false, error: "bot not set up" };
  const secret = await eventsubSecret(env);
  const transport = { method: "webhook", callback: origin + "/api/web/eventsub", secret };
  const subs = [
    ["channel.chat.message", "1", { broadcaster_user_id: uid, user_id: b.user_id }],
    ["stream.online", "1", { broadcaster_user_id: uid }],
    ["stream.offline", "1", { broadcaster_user_id: uid }],
    ["channel.follow", "2", { broadcaster_user_id: uid, moderator_user_id: b.user_id }],
    ["channel.subscribe", "1", { broadcaster_user_id: uid }],
    ["channel.subscription.message", "1", { broadcaster_user_id: uid }],
    ["channel.subscription.gift", "1", { broadcaster_user_id: uid }],
    ["channel.cheer", "1", { broadcaster_user_id: uid }],
    ["channel.raid", "1", { to_broadcaster_user_id: uid }],
    ["channel.channel_points_custom_reward_redemption.add", "1", { broadcaster_user_id: uid }],
    ["automod.message.hold", "2", { broadcaster_user_id: uid, moderator_user_id: b.user_id }],      // needs moderator:manage:automod on the bot (yappi.uk/api/botauth)      // needs channel:read:redemptions: streamers who signed in before get it after signing in again
  ];
  const out = [];
  for (const [type, version, condition] of subs) {
    const r = await helix(env, "app", "POST", "/eventsub/subscriptions", { type, version, condition, transport });
    out.push({ type, ok: r.ok || r.status === 409, status: r.status, why: r.ok ? "" : (r.data && r.data.message) || "" });
  }
  const rw = out.find(x => x.type.startsWith("channel.channel_points")), am = out.find(x => x.type.startsWith("automod"));
  return { ok: out.every(x => x.ok || x === rw || x === am), subs: out, rewardsOk: !rw || rw.ok, automodOk: !am || am.ok };      // rewards and AutoMod are extras      // rewards are extra: an older sign-in without that permission still counts as joined
}

// ---- donations (Ko-fi, Fourthwall, tests from the dashboard): shared with /api/donate
const SYMBOL = { USD: "$", GBP: "£", EUR: "€", CAD: "CA$", AUD: "A$", JPY: "¥", NZD: "NZ$", BRL: "R$", INR: "₹", SEK: "kr ", NOK: "kr ", DKK: "kr ", PLN: "zł ", CHF: "CHF " };
export const money = (amount, cur) => {
  const n = Number(amount) || 0, c = String(cur || "").toUpperCase();
  const s = n % 1 ? n.toFixed(2) : String(n);
  return (SYMBOL[c] || (c ? c + " " : "")) + s;
};

// a donation arrived for this streamer: keep it for the app, and if the app is closed the web bot says thanks
export async function received(env, uid, src, ext, name, amount, currency, message) {
  const r = await env.WEB.prepare("INSERT OR IGNORE INTO donations (uid,src,ext,name,amount,currency,message,at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(uid, src, String(ext || crypto.randomUUID()), String(name || "Someone").slice(0, 60), Number(amount) || 0, String(currency || "").slice(0, 8), String(message || "").slice(0, 300), Date.now()).run();
  if (!r.meta || !r.meta.changes) return;          // sent twice
  if (Math.random() < 0.05) await env.WEB.prepare("DELETE FROM donations WHERE at<?").bind(Date.now() - 30 * 86400000).run();
  try {
    const ch = await channel(env, uid);
    if (ch && src !== "test" && await stillAllowed(env, ch)) {
      await goalAdd(env, ch, "don", amount);
      if (ch.cfg.overlay.on && currency) await setState(env, uid, "g:cur", String(currency).toUpperCase().slice(0, 8));
      if (ch.cfg.overlay.on) await keepDonation(env, uid, onScreenName(String(name || "Someone").slice(0, 60)), money(amount, currency));
      await pushAlert(env, ch, "donation", onScreenName(name || "Someone"), money(amount, currency), onScreen(message));
    }
    if (!ch || !ch.cfg.on || ch.cfg.paused || Date.now() - ch.app_seen < 150000 || !(await stillAllowed(env, ch))) return;     // the app is open: it does the alert and the thanks
    const t = (ch.cfg.thanks || {}).donation || { on: true, msg: "{name} donated {amount}! Thank you so much 💜" };
    if (ch.cfg.thanksOn === false || !t.on) return;
    const text = await fill(env, ch, t.msg, { name, amount: money(amount, currency) });
    await say(env, uid, text);
  } catch (e) { /* the web version isn't set up for this channel: the app picks it up later */ }
}

