// Yappi web dashboard (yappi.uk/dash). Plain JS, no build step.
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = { me: null, uid: '', info: null, cfg: null, page: 'home', sel: 0, fun: null, logs: [], logF: '', logQ: '', songs: null, cmdTab: 'yours', botlog: null };

// v0.3.10: the same places and colours as the app. Features opens Commands, Fun, Auto messages and Song requests, like the app's feature panels.
const IC = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
  features: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  mod: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>',
  logs: '<path d="M5 5h14v10H9l-4 4z"/><path d="M9 9h6M9 12h4"/>',
  page: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16"/>',
  commands: '<path d="M8 9l-3 3 3 3M16 9l3 3-3 3M13 6l-2 12"/>',
  fun: '<path d="M5 10h14v9H5zM4 7h16v3H4zM12 7v12M12 7c-1.5-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3.5-2-5 1"/>',
  auto: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 2M9 3h6"/>',
  songs: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  filter: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>', star: '<path d="M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.3 7.2 18.8l1-5.4-4-3.7 5.4-.7z"/>',
  vote: '<path d="M7 11l4 4 7-8"/><rect x="3" y="3" width="18" height="18" rx="4"/>', gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M4 9h16M12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6 .5 6-1.5S14 5 12 9"/>',
  count: '<path d="M8 4v16M16 4v16M4 9h16M4 15h16"/>', quote: '<path d="M7 7h4v4c0 3-2 5-4 5M14 7h4v4c0 3-2 5-4 5"/>', queue: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  poll: '<path d="M5 20V10M12 20V4M19 20v-7"/>', heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  live: '<circle cx="12" cy="12" r="3"/><path d="M6.3 6.3a8 8 0 0 0 0 11.4M17.7 6.3a8 8 0 0 1 0 11.4"/>', ad: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 15l2-6 2 6M8.7 13h2.6M15 9v6h1a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', back: '<path d="M15 6l-6 6 6 6"/>',
  viewers: '<circle cx="9" cy="9" r="3.5"/><path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3.5 3.5 0 0 1 0 7M18 13c2 .8 3 2.9 3 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  wave: '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14c0 4-3 7-7 7-3 0-5-1.5-6.5-4L3.7 13.6a1.5 1.5 0 0 1 2.6-1.5L7 13"/>',
  rocket: '<path d="M5 15c-1.5 1.5-2 4-2 6 2 0 4.5-.5 6-2M9 13l2 2M14.5 4.5C17 2 21 3 21 3s1 4-1.5 6.5L13 16l-5-5z"/><circle cx="15.5" cy="8.5" r="1.5"/>',
  overlay: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4M7 9h5M7 12h3"/>',
  points: '<circle cx="12" cy="12" r="8"/><path d="M9 12l2 2 4-4"/>',
};
const icon = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ''}</svg>`;
const PAGES = [      // [key, name, colour, in the menu, in the phone's bottom menu]
  ['home', 'Home', '#A78BFA', 1, 1], ['features', 'Features', '#A78BFA', 1, 1], ['overlay', 'Overlay', '#22D3EE', 1, 1], ['mod', 'Mod tools', '#FF5CAA', 1, 1], ['logs', 'Chat logs', '#22D3EE', 1],
  ['viewers', 'Viewers', '#22D3EE', 1, 1], ['settings', 'Settings', '#B8B2CC', 1, 1],
  ['commands', 'Commands', '#A78BFA'], ['fun', 'Fun', '#FBBF24'], ['auto', 'Auto messages', '#34D399'], ['songs', 'Music', '#F472B6'], ['page', 'Your page', '#B8B2CC'],
];
const UNDER = { commands: 'features', fun: 'features', auto: 'features', songs: 'features', page: 'features' };       // opened from Features: Features stays lit in the menu

async function api(path, body) {
  const sep = path.includes('?') ? '&' : '?';
  const r = await fetch('/api/web/' + path + (S.uid ? sep + 'c=' + S.uid : ''), body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  if (r.status === 401) { signIn(); throw new Error('signin'); }
  return r.json();
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 1800); }

// ---------------------------------------------------------------- saving: every change saves itself a moment later
// Only the parts that changed are sent, with how they looked before (S.base), so changes made in chat meanwhile are kept.
let saveT = 0, dirty = false;
const copy = o => JSON.parse(JSON.stringify(o));
async function save() {
  clearTimeout(saveT);
  if (!dirty) return;
  dirty = false;
  const uid = S.uid, before = S.base, mine = copy(S.cfg), cfg = {}, base = {};
  for (const k of Object.keys(mine)) if (JSON.stringify(mine[k]) !== JSON.stringify(before[k])) { cfg[k] = mine[k]; base[k] = before[k]; }
  const d = Object.keys(cfg).length ? await api('channel', { cfg, base }) : { ...S.info, ok: true };
  if (S.uid !== uid) return;
  if (d.ok) { S.info = d; S.base = mine; toast('Saved'); } else toast(d.error || 'Couldn\'t save');
}
function changed(redraw = true) {
  clearTimeout(saveT);
  dirty = true;
  saveT = setTimeout(save, 600);
  if (redraw) draw();
}
async function act(body, okText) {
  const d = await api('action', body);
  if (d.ok) { if (okText) toast(okText); } else toast(d.error || 'That didn\'t work');
  return d;
}

// ---------------------------------------------------------------- sign in
function signIn() {
  document.body.innerHTML = `<div class="signin"><div class="box">
    <img src="/buddy.svg" alt="" width="72" height="72" style="filter:drop-shadow(0 10px 30px rgba(139,92,246,.45))">
    <h1 style="font-size:34px;line-height:1.1">Your chat bot, no download</h1>
    <p class="muted" style="line-height:1.55;margin:0">Commands, timers and spam filters that run 24/7. Mods can control the stream from their phone.</p>
    <a class="choice" href="/api/web/login?as=streamer"><b>I'm the streamer</b><span>Sign in with Twitch and Yappibot joins your chat.</span></a>
    <a class="choice" href="/api/web/login?as=mod"><b>I'm a mod</b><span>Sign in with Twitch and pick the channel you mod for.</span></a>
    <p class="tiny">Works on Mac too. <a href="/webguide">See how to set it up</a>. Want AI chat and voice? <a href="/download">Get the Windows app</a></p>
    <p class="tiny">By signing in you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy policy</a>.</p></div></div>`;
}

// ---------------------------------------------------------------- start
async function boot() {
  const me = await api('me').catch(() => null);
  if (!me) return;
  S.me = me;
  if (!me.channels.length) {
    $('#main').innerHTML = `<h1>Hey ${esc(me.login)}</h1><div class="card"><h2>No channels yet</h2>
      <p class="muted" style="margin:0">Sign in as the streamer to set Yappi up for your channel. Mods: ask your streamer to sign in once, then sign in as a mod.</p>
      <div class="row"><a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="/api/web/login?as=streamer">Sign in as the streamer</a><a class="btn ghost" style="display:inline-flex;align-items:center;text-decoration:none" href="/api/web/logout">Sign out</a></div></div>`;
    return;
  }
  const want = new URLSearchParams(location.search).get('c');
  S.uid = (me.channels.find(c => c.uid === want) || me.channels[0]).uid;
  if (me.channels.length > 1) {
    $('#chPick').innerHTML = `<label class="sr" for="chSel">Channel</label><select id="chSel">${me.channels.map(c => `<option value="${c.uid}"${c.uid === S.uid ? ' selected' : ''}>${esc(c.login)}${c.role === 'mod' ? ' (mod)' : ''}</option>`).join('')}</select>`;
    $('#chSel').onchange = async e => { const uid = e.target.value; await save().catch(() => {}); S.uid = uid; load(); };      // save to the old channel first
  }
  addEventListener('hashchange', route);
  await load();
}
async function load() {
  const d = await api('channel');
  if (!d.ok) { $('#main').innerHTML = `<p class="muted">${esc(d.error)}</p>`; return; }
  S.info = d; S.cfg = d.cfg; S.base = copy(d.cfg); S.fun = null; S.songs = null; S.logs = [];
  route();
}
function route() {
  const p = location.hash.slice(1);
  S.page = PAGES.some(x => x[0] === p) ? p : 'home';
  const lit = UNDER[S.page] || S.page;
  const menu = PAGES.filter(x => x[3]);
  $('#menu').innerHTML = menu.map(([k, l, c]) => `<a class="nav" href="#${k}" style="--c:${c}" title="${l}"${k === lit ? ' aria-current="page"' : ''}><i class="ic">${icon(k)}</i><span>${l}</span></a>`).join('');
  $('#tabbar').innerHTML = PAGES.filter(x => x[4]).map(([k, l, c]) => `<a href="#${k}" style="--c:${c}"${k === lit || (k === 'mod' && lit === 'logs') ? ' aria-current="page"' : ''}>${icon(k)}<span>${l.replace('Mod tools', 'Mod')}</span></a>`).join('');
  if (S.page === 'fun' && !S.fun) loadFun();
  if (S.page === 'logs' && !S.logs.length) loadLogs();
  if (S.page === 'home') loadBotLog();
  if (S.page === 'viewers') loadViewers();
  if (S.page === 'settings' && !S.mods) loadMods();
  if (S.page === 'songs' && !S.songs) loadSongs();
  if (S.page === 'overlay') loadOv();
  draw();
  scrollTo(0, 0);
}
async function loadFun() { S.fun = await api('fun'); draw(); }
async function loadLogs() { const d = await api('logs?q=' + encodeURIComponent(S.logQ) + '&f=' + S.logF); S.logs = d.logs || []; draw(); }
async function loadOv(post) {      // the Overlay page: the link, is OBS showing it, the goal now
  if (!owner()) return;
  const d = await api('overlayinfo', post).catch(() => null); if (!d || !d.ok) return;
  if (d.on && !S.media) await loadMedia();
  const was = S.ov && S.ov.on; S.ov = d;
  if (d.on) { S.cfg.overlay.on = true; S.base.overlay.on = true; }
  if (S.page !== 'overlay') return;
  if (was !== d.on || !$('#ovTop')) draw(); else { ovTop(); ovSend(); const n = $('#ovTiltN'); if (n) n.innerHTML = tiltNote(S.ov); }
}
async function loadSongs() { const was = JSON.stringify(S.songs); S.songs = await api('songs'); if (S.page === 'songs' && (JSON.stringify(S.songs) !== was || musLast !== loadSongs.k)) { loadSongs.k = musLast; draw(); } }
async function loadViewers() { const d = await api('viewers?s=' + (S.vSort || '') + '&q=' + encodeURIComponent(S.vQ || '')).catch(() => null); S.viewers = d && d.ok ? d : { viewers: [], total: 0, week: 0 }; if (S.page === 'viewers') draw(); }
async function loadMods() { const d = await api('mods').catch(() => null); S.mods = d && d.ok ? d.mods : []; if (S.page === 'settings') draw(); }
async function loadBotLog() { const d = await api('logs?f=flagged&n=8').catch(() => null); S.botlog = (d && d.logs) || []; if (S.page === 'home') draw(); }
setInterval(() => { if (document.hidden) return; if (S.page === 'fun') loadFun(); if (S.page === 'songs') loadSongs(); if (S.page === 'overlay' && S.ov && S.ov.on) loadOv(); }, 5000);
// keep Home's status fresh (live, app open or closed) without losing what someone is typing
async function refreshInfo() {
  if (document.hidden || !S.info || S.page !== 'home' || saveT && document.activeElement && document.activeElement.matches('input,textarea')) return;
  const d = await api('channel').catch(() => null);
  if (d && d.ok) { S.info = { ...d, cfg: S.info.cfg }; loadBotLog(); }
}
setInterval(refreshInfo, 20000);
addEventListener('focus', refreshInfo);

// ---------------------------------------------------------------- bits
const sw = (on, key, label) => `<button type="button" class="sw" data-sw="${key}" aria-pressed="${!!on}" aria-label="${esc(label)}"></button>`;
const seg = (key, cur, opts, label) => `<div class="seg" role="radiogroup" aria-label="${esc(label)}" style="--n:${opts.length}">${opts.map(([v, t, s]) =>
  `<button type="button" role="radio" data-seg="${key}" data-v="${esc(v)}" aria-checked="${String(cur) === String(v)}">${esc(t)}${s ? `<small>${esc(s)}</small>` : ''}</button>`).join('')}</div>`;
const get = (path) => path.split('.').reduce((o, k) => o == null ? o : o[k], S.cfg);
function set(path, v) { const ks = path.split('.'); let o = S.cfg; for (const k of ks.slice(0, -1)) o = o[k] = o[k] || {}; o[ks.at(-1)] = v; }
const owner = () => S.info && S.info.role === 'owner';
const head = (t, sub) => (S.info && S.info.app && S.cfg.on && !S.cfg.paused ? `<div class="banner">${icon('live')}<span><b>The Yappi app is open on your PC, so the app is running your chat.</b> The web bot rests until the app closes, so nothing replies twice. Changes here still save.</span></div>` : '') +
  `<header>${UNDER[S.page] ? `<a class="back" href="#features">${icon('back')} Features</a>` : ''}<h1>${t}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</header>`;
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd'; };
const dur = t => { const m = Math.max(0, Math.floor((Date.now() - t) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; };

// ---------------------------------------------------------------- pages
const FEATS = [      // [section, name, what it does, page, switch, icon, colour]
  ['In chat', 'Commands', '!discord, !socials, !lurk and your own', 'commands', 'cmdsOn', 'commands', '#A78BFA'],
  ['In chat', 'Spam filters', 'Links, caps, symbols and banned words', 'mod', 'filters.on', 'filter', '#FF5CAA'],
  ['In chat', 'Regulars & !permit', 'Trusted viewers skip the filters', 'mod', 'permit', 'star', '#FF5CAA'],
  ['In chat', 'Votekick', 'Chat votes to time out a troll', 'mod', 'votekick', 'vote', '#FF5CAA'],
  ['Fun', 'Giveaways', 'Viewers type !join, you pick a winner', 'fun', 'giveaway.on', 'gift', '#FBBF24'],
  ['Fun', 'Counters', 'Deaths, wins, anything you count', 'fun', 'countersOn', 'count', '#FBBF24'],
  ['Fun', 'Quotes', 'Save funny moments with !quote', 'fun', 'builtins.quote', 'quote', '#FBBF24'],
  ['Fun', 'Viewer queue', 'Viewers line up to play with you', 'fun', 'queue.on', 'queue', '#FBBF24'],
  ['Fun', 'Polls & predictions', 'Twitch polls started from here', 'fun', '', 'poll', '#FBBF24'],
  ['Auto messages', 'Thank-yous in chat', 'Thanks follows, subs and raids', 'auto', 'thanksOn', 'heart', '#34D399'],
  ['Auto messages', 'Timers', 'Reminders that post on their own', 'auto', 'timersOn', 'auto', '#34D399'],
  ['Auto messages', 'Go-live post', 'Tells your Discord when you go live', 'auto', 'golive.on', 'live', '#34D399'],
  ['Auto messages', 'Welcome first-timers', 'Says hi the first time someone chats', 'auto', 'welcome.on', 'wave', '#34D399'],
  ['Auto messages', 'Raid shoutout', 'Raiders get a shoutout by themselves', 'auto', 'raidSo', 'rocket', '#34D399'],
  ['Auto messages', 'Channel point rewards', 'The bot answers when one is redeemed', 'auto', '', 'points', '#34D399'],
  ['Auto messages', 'Ads', 'Runs ads and warns chat first', 'auto', '', 'ad', '#34D399'],
  ['On stream', 'Alerts in OBS', 'Follows, subs, bits, raids and donations pop up', 'overlay', '', 'overlay', '#22D3EE'],
  ['On stream', 'Goal bar', 'Followers, subs, bits or donations', 'overlay', '', 'poll', '#22D3EE'],
  ['On stream', 'Chat on screen', 'Your chat over the game, with emotes', 'overlay', '', 'logs', '#22D3EE'],
  ['On stream', 'Now playing', 'The song that\'s on, from song requests', 'overlay', '', 'songs', '#22D3EE'],
  ['On stream', 'Recent events', 'Your latest follows, subs and bits', 'overlay', '', 'overlay', '#22D3EE'],
  ['Music', 'Music player', 'Song requests with !sr, and your playlists', 'songs', 'songs.on', 'songs', '#F472B6'],
  ['Music', 'Your page', 'yappi.uk/c/you for viewers', 'page', 'page.on', 'page', '#B8B2CC'],
];
const PACKS = {
  chill: c => { c.filters = { ...c.filters, level: 'relaxed', caps: false, repeats: false, symbols: true, emotes: false, long: false, lang: false };
    c.songs.on = true; c.timersOn = true; c.thanksOn = true; c.builtins.quote = true; },
  gaming: c => { c.filters = { ...c.filters, level: 'normal', links: true, caps: true, symbols: true, repeats: true, long: true };
    c.countersOn = true; if (!c.counters.some(x => x.key === 'death')) c.counters.push({ key: 'death', name: 'Deaths', val: 0 });
    if (!c.counters.some(x => x.key === 'win')) c.counters.push({ key: 'win', name: 'Wins', val: 0 }); c.queue.on = true; c.timersOn = true; c.thanksOn = true; },
  chatting: c => { c.filters = { ...c.filters, level: 'normal' }; c.builtins.quote = true; c.songs.on = true; c.giveaway.on = true; c.timersOn = true; c.thanksOn = true; },
};

function home() {
  const i = S.info, c = S.cfg, st = i.stream;
  const resting = i.app, off = !c.on || c.paused;
  const dot = off ? 'grey' : resting ? 'amber' : '';
  const title = off ? (c.paused ? 'Bot is paused' : 'Bot is off') : resting ? 'The app is running your chat' : 'Web bot is running';
  const text = off ? 'Nothing is replying in your chat right now.' : resting ? 'Yappi is open on your PC, so the app replies. The web bot rests so nothing replies twice.' : 'Working in your chat 24/7, even with your PC off.';
  const steps = [true, !!i.bot && i.subsOk !== false, !!c.pack];
  const done = steps.filter(Boolean).length;
  let hide = false; try { hide = localStorage.getItem('yd_setup_' + i.uid) === '1'; } catch (e) {}
  const EV = { follow: '💜', subscribe: '⭐', message: '⭐', gift: '🎁', cheer: '💎', raid: '🚀' };
  const evs = (i.events || []).slice(0, 7), bl = (S.botlog || []).slice(0, 7);
  return head(`Hey ${esc(S.me.login)}`, `twitch.tv/${esc(i.login)}${i.role === 'mod' ? ' · you\'re a mod here' : ''}`) +
  (done < 3 && owner() && !hide ? `<section class="card hi"><div class="head"><h2>Get set up in 1 minute</h2><a class="tiny" href="/webguide" target="_blank" rel="noopener">Step-by-step guide</a><span style="color:#C4B5FD;font-size:13px">${done} of 3 done</span>
      <button class="btn link r" data-hidesetup style="min-height:30px">Hide</button></div>
    <div class="bar"><i style="width:${done / 3 * 100}%"></i></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
      <div class="item">✓ Signed in with Twitch</div>
      <div class="item">${steps[1] ? '✓ Yappibot joined your chat' : `Yappibot couldn't join yet <button class="btn soft r sm" data-do="resubscribe" style="margin-left:auto">Try again</button>`}</div>
      <div class="item" style="flex-wrap:wrap">${steps[2] ? '✓ Starter pack picked' : 'Pick a starter pack'}</div>
    </div>
    <div class="field"><span class="lb">Starter packs switch on the right things for you. You can change anything later.</span>
    ${seg('pack', c.pack, [['chill', 'Chill', 'Music, relaxed filters'], ['gaming', 'Gaming', 'Counters, play with viewers'], ['chatting', 'Just chatting', 'Quotes, songs, giveaways']], 'Starter pack')}</div></section>` : '') +
  `<section class="hero" aria-label="Right now">
    <div class="card ${st ? 'hi' : ''}"><div class="head"><span class="dot ${st ? 'live' : 'grey'}"></span><b>${st ? 'Live now' : 'Offline'}</b>${st ? `<span class="tiny r">for ${dur(st.since)}</span>` : ''}</div>
      ${st ? `<div class="stats" style="grid-template-columns:repeat(2,1fr)"><div class="stat"><span class="v">${st.viewers ?? '–'}</span><span class="k">watching</span></div>
        <div class="stat"><span class="v">${dur(st.since)}</span><span class="k">live for</span></div></div>
        <span class="muted" style="font-size:13px;line-height:1.45">${esc(st.title || '')}${st.game ? ` · <b style="color:var(--dim2)">${esc(st.game)}</b>` : ''}</span>`
      : `<span class="muted" style="font-size:13px;line-height:1.5">When you go live, how long you've been on, viewers, title and game show here.</span>`}</div>
    <div class="card"><div class="head"><span class="dot ${dot}"></span><b>${title}</b></div><p class="muted" style="margin:0;line-height:1.5;font-size:13px">${text}</p>
      ${owner() ? `<div class="row" style="gap:8px"><button class="btn ghost sm" data-toggle="paused">${c.paused ? 'Resume bot' : 'Pause bot'}</button></div>` : ''}</div>
    <div class="card"><span class="cap">Last 24 hours</span><div class="stats"><div class="stat"><span class="v">${i.stats.msgs}</span><span class="k">messages</span></div>
      <div class="stat"><span class="v">${i.stats.chatters}</span><span class="k">chatters</span></div><div class="stat"><span class="v" style="color:#86EFAC">${i.stats.stopped}</span><span class="k">spam stopped</span></div></div>
      <span class="tiny">Bot account: ${esc(i.bot || 'not set up yet')}</span></div>
  </section>
  <section class="card"><div class="head"><h2>Stream info</h2><span class="tiny r">Changes your Twitch title and game straight away</span></div>
    <form data-title class="quick"><label class="sr" for="sTitle">Stream title</label><input class="in" id="sTitle" maxlength="140" placeholder="Stream title" value="${esc((i.info || {}).title || '')}" style="flex:3 1 260px;width:auto">
      <label class="sr" for="sGame">Game</label><input class="in" id="sGame" placeholder="Game or category" value="${esc((i.info || {}).game || '')}" style="flex:1 1 160px;width:auto"><button class="btn">Update</button></form></section>
  <section class="card"><div class="head"><h2>Quick actions</h2><span class="tiny r">They work straight away in your chat</span></div>
    <form data-modform class="quick"><label class="sr" for="mUser">Twitch name</label><input class="in" id="mUser" placeholder="Twitch name" style="flex:1 1 180px;width:auto">
      <button type="button" class="btn" data-mod="shoutout">Shoutout</button><button type="button" class="btn soft" data-mod="timeout">Time out</button></form>
    <div class="quick">${owner() ? `<button class="btn ghost sm" data-do="ad">Run a 60s ad</button>` : ''}
      <button class="btn ghost sm" data-do="clear">Clear chat</button><a class="btn ghost sm" style="display:inline-flex;align-items:center;text-decoration:none" href="/dash/mod.html?c=${i.uid}">Phone mod controls</a></div></section>
  <section class="grid">
    <div class="card"><div class="head"><h2>Just happened</h2><span class="tiny r">Follows, subs, bits and raids</span></div>
      <div class="feed">${evs.map(e => `<div class="ev"><span class="e">${EV[e.kind] || '✨'}</span><span class="x">${esc(e.text)}</span><span class="w">${ago(e.at)}</span></div>`).join('') || '<p class="muted" style="margin:0">Nothing yet. New follows, subs and raids show here.</p>'}</div></div>
    <div class="card"><div class="head"><h2>What the bot did</h2><a class="r tiny" href="#logs" data-logs-bot>See all</a></div>
      <div class="feed">${S.botlog === null ? '<p class="muted" style="margin:0">Loading…</p>' : bl.map(l => `<div class="ev"><span class="e">${l.tag ? '🛡️' : '💬'}</span><span class="x">${l.tag ? `<b>${esc(l.tag)}</b> ${esc(l.user)}: ` : ''}${esc(l.msg)}</span><span class="w">${ago(l.at)}</span></div>`).join('') || '<p class="muted" style="margin:0">Nothing yet. Replies, thank-yous and spam it stopped show here.</p>'}</div></div>
  </section>`;
}

function features() {
  const c = S.cfg, on = FEATS.filter(f => f[4] && get(f[4]) !== false).length, all = FEATS.filter(f => f[4]).length;
  const secs = [...new Set(FEATS.map(f => f[0]))];
  return head('Features', `${on} of ${all} on. Flip a switch, or click a feature to change how it works.`) + secs.map(sec => `<div class="sect">${sec}</div>
    <div class="tiles">${FEATS.filter(f => f[0] === sec).map(([, n, t, pg, key, ic, col]) => { const isOn = !key || get(key) !== false;
      return `<a class="tile${isOn ? '' : ' off'}" href="#${pg}" data-go="${n}"${pg === 'overlay' ? ` data-ovgo="${{ 'Goal bar': 'goal', 'Chat on screen': 'chat', 'Recent events': 'events', 'Now playing': 'song' }[n] || 'alerts'}"` : ''} style="--c:${col}"><i class="ic">${icon(ic)}</i><span class="t"><b>${n}</b><span>${t}</span></span>${key ? sw(isOn, key, 'Turn ' + n + ' on or off') : ''}</a>`; }).join('')}</div>`).join('') +
    `<p class="tiny">Chat logs are always on and kept for 7 days. AI chat, voice and the clip player are in the <a href="/download">Windows app</a>. New here? <a href="/webguide" target="_blank" rel="noopener">Read the web guide</a>.</p>`;
}

function viewers() {
  const V = S.viewers, c = S.cfg, regs = (c.regulars || []).map(x => x.toLowerCase());
  if (!V) return head('Viewers', 'Who chats in your channel.') + '<p class="muted">Loading…</p>';
  return head('Viewers', 'Who chats in your channel. The bot remembers everyone who has said something since it joined.') + `<section class="hero">
    <div class="card"><span class="cap">Chatters</span><div class="stats" style="grid-template-columns:repeat(2,1fr)"><div class="stat"><span class="v">${V.total}</span><span class="k">ever</span></div>
      <div class="stat"><span class="v">${V.week}</span><span class="k">this week</span></div></div></div>
    <div class="card"><span class="cap">Regulars</span><div class="stat"><span class="v">${regs.length}</span><span class="k">trusted viewers who skip the spam filters</span></div>
      <a class="tiny" href="#mod" data-go-sec="Regulars">Change regulars</a></div></section>
  <section class="card"><div class="head"><div class="tabs">${[['', 'Most messages'], ['recent', 'Recently here']].map(([k, l]) => `<button data-vsort="${k}" aria-selected="${(S.vSort || '') === k}">${l}</button>`).join('')}</div>
      <label class="sr" for="vQ">Search viewers</label><input class="in r" id="vQ" placeholder="Search a name" value="${esc(S.vQ || '')}" style="width:220px;max-width:100%"></div>
    <div>${V.viewers.map((v, n) => `<div class="ev"><span class="e" style="font-size:12px;font-weight:700">${n + 1}</span><span class="x"><b>${esc(v.login)}</b>${regs.includes(String(v.login).toLowerCase()) ? ' <span class="chip" style="padding:2px 8px;font-size:11px">Regular</span>' : ''}<span class="tiny" style="display:block">${v.msgs} messages · last here ${ago(v.last)} ago</span></span>
      ${regs.includes(String(v.login).toLowerCase()) ? '' : `<button class="btn link sm" data-mkreg="${esc(v.login)}">Make regular</button>`}<button class="btn soft sm" data-so="${esc(v.login)}">Shoutout</button></div>`).join('') || '<p class="muted">Nobody yet. People show here once they chat.</p>'}</div>
    <span class="tiny">Showing up to 100. The full app also remembers what people say about themselves, birthdays and more.</span></section>`;
}

function settings() {
  const i = S.info, c = S.cfg;
  return head('Settings', 'Your bot, who can help, and your account.') + `<div class="grid">
  <section class="card"><div class="head"><h2>The web bot</h2>${owner() ? `<span class="r">${sw(c.on !== false, 'on', 'Web bot on or off')}</span>` : ''}</div>
    <p class="muted" style="margin:0;font-size:13px;line-height:1.5">${c.on === false ? 'Off: Yappibot stays in your chat but doesn\'t reply or do anything.' : 'On: Yappibot runs your chat 24/7. When the Yappi app is open on your PC, the app takes over.'}</p>
    ${owner() ? `<div class="row" style="gap:8px"><button class="btn ghost sm" data-toggle="paused">${c.paused ? 'Resume bot' : 'Pause bot for now'}</button></div>` : ''}
    <span class="tiny">Bot account: <b>${esc(i.bot || 'not set up yet')}</b>${i.subsOk === false ? ` · couldn't join your chat <button class="btn link sm" data-do="resubscribe">Try again</button>` : ''}</span></section>
  ${owner() ? `<section class="card"><h2>Starter pack</h2><span class="lb">Switches on the right things for your kind of stream. You can change anything after.</span>
    ${seg('pack', c.pack, [['chill', 'Chill', 'Music, relaxed filters'], ['gaming', 'Gaming', 'Counters, play with viewers'], ['chatting', 'Just chatting', 'Quotes, songs, giveaways']], 'Starter pack')}</section>` : ''}
  <section class="card"><h2>Who can help</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Every Twitch mod of your channel can sign in at <b>yappi.uk/dash</b> as a mod and help, on a computer or their phone. Take mod away on Twitch and their access goes too.</p>
    <div class="chips">${S.mods === undefined || S.mods === null ? '<span class="tiny">Loading…</span>' : S.mods.map(m => `<span class="chip">${esc(m)}</span>`).join('') || '<span class="tiny">No mods found.</span>'}</div>
    <a class="tiny" href="/dash/mod.html?c=${i.uid}">Open the phone mod page</a></section>
  ${owner() && i.rewardsOk === false ? `<section class="card hi"><h2>Channel point rewards</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">To let the bot answer channel point rewards, sign in once more so Twitch can give it permission.</p>
    <a class="btn" style="display:inline-flex;align-items:center;justify-content:center;text-decoration:none;align-self:flex-start" href="/api/web/login?as=streamer">Sign in again</a></section>` : ''}
  <section class="card"><h2>Your page</h2><p class="muted" style="margin:0;font-size:13px">One link for viewers: commands, the song queue and top chatters.</p><a class="tiny" href="#page">Open Your page settings</a></section>
  <section class="card"><h2>Account</h2><a class="tiny" href="/webguide" target="_blank" rel="noopener">Web guide: how everything works</a><span class="muted" style="font-size:13px">Signed in as <b style="color:var(--text)">${esc(S.me.login)}</b>${i.role === 'mod' ? ` · mod for ${esc(i.login)}` : ''}</span>
    <div class="row" style="gap:8px"><a class="btn ghost sm" style="display:inline-flex;align-items:center;text-decoration:none" href="/api/web/logout">Sign out</a><a class="btn ghost sm" style="display:inline-flex;align-items:center;text-decoration:none" href="/download">Get the Windows app</a></div>
    <span class="tiny"><a href="/privacy">Privacy policy</a> · <a href="/terms">Terms</a> · <a href="mailto:support@yappi.uk">support@yappi.uk</a></span></section>
  ${owner() ? `<section class="card" style="border-color:#4A1F2C"><h2>Delete my data</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Stops the web bot in your chat, takes mod away from Yappibot and deletes everything kept for <b style="color:var(--text)">${esc(i.login)}</b>: settings, commands, chat logs, viewers, quotes, songs and donations. This can't be undone. The Yappi app on your PC isn't touched.</p>
    <label class="lb" for="delC">Type <b style="color:var(--text)">${esc(i.login)}</b> to confirm</label><input class="in" id="delC" autocomplete="off" placeholder="${esc(i.login)}">
    <button class="btn" data-deleteme style="background:#BE123C;align-self:flex-start">Delete everything</button></section>` : ''}
  </div>`;
}

function logs() {
  return head('Chat logs', 'Everything said in your chat for the last 7 days, and everything the bot did.') + `<section class="card"><div class="head">
      <div class="tabs">${[['', 'Everything'], ['flagged', 'What the bot did'], ['deleted', 'Deleted'], ['mod', 'Time outs and bans']].map(([k, l]) => `<button data-logf="${k}" aria-selected="${S.logF === k}">${l}</button>`).join('')}</div>
      <label class="sr" for="logQ">Search chat logs</label><input class="in r" id="logQ" placeholder="Search a name or word" value="${esc(S.logQ)}" style="width:240px;max-width:100%"></div>
    <div>${S.logs.map(l => `<div class="log"><span class="tm">${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</span><span class="u">${esc(l.user)}</span>
      <span class="m"${l.tag.startsWith('Deleted') || l.tag.startsWith('Timed') ? ' style="text-decoration:line-through"' : ''}>${esc(l.msg)}</span><span class="tg">${esc(l.tag)}</span></div>`).join('') || '<p class="muted">Nothing yet. Messages show here once Yappibot is in your chat.</p>'}</div></section>`;
}

function commands() {
  const c = S.cfg, list = c.commands;
  const cur = list[S.sel] || null;
  const built = [['!commands', 'Link to your Yappi page', 'commands'], ['!so name', 'Shoutout (mods)', 'so'], ['· Twitch shoutout', 'Also sends Twitch\'s own shoutout card with !so', 'soTwitch'], ['· Shoutout message', 'Says "Go show them some love" in chat with !so', 'soChat'], ['!quote', 'Random quote · mods & VIPs: !quote add ...', 'quote'],
    ['!sr song', 'Song request', 'sr'], ['!top', 'Most active chatters', 'top']];
  const extra = '<p class="tiny">Also built in: !permit, !join, !queue, !song, !skip, !votekick, !command add/edit/del (mods) and each counter like !death.</p>';
  return head('Commands', 'What the bot says when someone types a command.') +
  `<div class="tabs" role="tablist">${[['yours', `Yours (${list.length})`], ['built', 'Built in']].map(([k, l]) => `<button role="tab" data-ctab="${k}" aria-selected="${S.cmdTab === k}">${l}</button>`).join('')}
   <button class="btn r" data-add="cmd" style="margin-left:auto">New command</button></div>` +
  (S.cmdTab === 'built' ? `<section class="card">${built.map(([n, t, k]) => `<div class="item"><div class="t"><b>${n}</b><span>${t}</span></div>${sw(c.builtins[k] !== false, 'builtins.' + k, 'Turn ' + n + ' on or off')}</div>`).join('')}${extra}</section>` :
  `<div class="row"><section style="flex:3 1 420px;min-width:0;display:flex;flex-direction:column;gap:8px" aria-label="Your commands">
    ${list.map((x, i) => `<button class="cmd" data-sel="${i}" aria-current="${i === S.sel}"><b>${esc(x.name)}</b><span class="rp">${esc(x.reply)}</span>
      <span class="chip" style="font-size:12px">${{ all: 'Everyone', subs: 'Subs', vips: 'VIPs', mods: 'Mods' }[x.who] || 'Everyone'}</span>${x.on === false ? '<span class="tiny">off</span>' : ''}</button>`).join('') || '<p class="muted">No commands yet.</p>'}
    <p class="tiny">Mods can also add one from chat: <code>!command add !hello Hi there!</code></p></section>
   ${cur ? `<aside class="card hi" style="flex:2 1 340px" aria-label="Edit command">
    <div class="head"><h2>Edit ${esc(cur.name)}</h2><span class="r">${sw(cur.on !== false, 'cmd.on', 'Turn this command on or off')}</span></div>
    <div class="field"><label class="lb" for="cName">Command</label><input class="in" id="cName" data-cmd="name" value="${esc(cur.name)}"></div>
    <div class="field"><label class="lb" for="cReply">Bot replies</label><textarea class="in" id="cReply" data-cmd="reply">${esc(cur.reply)}</textarea>
      <span class="tiny">Tap to add live info:</span><div class="chips">${[['Their name', '{name}'], ['Follow age', '{followage}'], ['Uptime', '{uptime}'], ['Game', '{game}'], ['Title', '{title}'], ['Now playing', '{song}'], ['Count', '{count}'], ['Person they typed', '{touser}'], ['Random pick', '{random:yes|no|maybe}']]
        .map(([l, v]) => `<button type="button" class="btn soft" style="min-height:32px;padding:0 10px;font-size:12px;font-weight:500" data-ins="${esc(v)}">${l}</button>`).join('')}</div></div>
    <div class="field"><span class="lb">Who can use it</span>${seg('cmd.who', cur.who, [['all', 'Everyone'], ['subs', 'Subs'], ['vips', 'VIPs'], ['mods', 'Mods']], 'Who can use it')}</div>
    <div class="field"><span class="lb">Wait between uses</span>${seg('cmd.cd', cur.cd, [[0, 'None'], [5, '5 sec'], [30, '30 sec'], [60, '1 min']], 'Wait between uses')}</div>
    <div class="preview"><span class="tiny">Preview in chat</span><p style="margin:4px 0 0"><b style="color:#a78bfa">${esc(S.info.bot || 'Yappibot')}:</b> ${esc(preview(cur.reply))}</p></div>
    <button class="btn bad" data-del="cmd" style="align-self:flex-start">Delete command</button></aside>` : ''}</div>`);
}
function preview(t) {
  return String(t || '').replace(/\{name\}/g, S.me.login).replace(/\{touser\}/g, 'StarlitSam').replace(/\{followage\}/g, '1 year, 2 months').replace(/\{uptime\}/g, '1h 32m')
    .replace(/\{game\}/g, 'Just Chatting').replace(/\{title\}/g, 'your stream title').replace(/\{song\}/g, 'Midnight Drive').replace(/\{count\}/g, '12')
    .replace(/\{random:([^}]+)\}/g, (_, o) => o.split('|')[0]).replace(/\{args\}/g, '');
}

function mod() {
  const c = S.cfg, f = c.filters;
  const FL = [['links', 'Links', 'Posts with a link', 'Delete'], ['caps', 'Caps', 'MESSAGES LIKE THIS', 'Warn'], ['symbols', 'Symbols', 'Symbol and ASCII spam', 'Delete'],
    ['repeats', 'Repeats', 'Same message again and again', 'Warn'], ['emotes', 'Emote spam', 'More than 10 emotes', 'Delete'], ['long', 'Long messages', 'Walls of text', 'Delete'],
    ['lang', 'Other languages', 'Asks to keep chat in English', 'Remind']];
  return head('Mod tools', 'Keep chat clean without lifting a finger.') + `<div class="row">
  <div style="flex:2 1 440px;min-width:0;display:flex;flex-direction:column;gap:16px">
    <section class="card"><div class="head"><h2>How strict should the bot be?</h2><span class="r">${sw(f.on !== false, 'filters.on', 'Spam filters on or off')}</span></div>
      ${seg('level', f.level, [['relaxed', 'Relaxed', 'Only links and banned words'], ['normal', 'Normal', 'Good for most streams'], ['strict', 'Strict', 'Big chats, no messing']], 'Strictness')}
      <div>${FL.map(([k, n, w, a]) => `<div class="item" style="background:none;padding:10px 0;border-top:1px solid #241f33;border-radius:0"><div class="t"><b>${n}</b><span>${w}</span></div>
        <span style="font-size:12.5px;color:#c4b5fd">${f[k] ? a : ''}</span>${sw(f[k], 'filters.' + k, 'Turn the ' + n + ' filter on or off')}</div>`).join('')}</div>
      <p class="tiny" style="margin:0">First time: a friendly warning. Again within 10 minutes: a time out (1 min, or 5 min on Strict). Mods, VIPs and regulars are never filtered.</p></section>
    <a class="card" href="#logs" style="text-decoration:none;color:inherit;flex-direction:row;align-items:center"><i class="ic" style="color:#22D3EE">${icon('logs')}</i><span style="flex:1"><b>Chat logs</b><span class="tiny" style="display:block">Search everything said, and see what the bot removed</span></span><span class="muted">›</span></a>
  </div>
  <div style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:16px">
    <section class="card"><h2>Banned words</h2><div class="chips">${(c.banned || []).map((w, i) => `<span class="chip">${esc(w)}<button data-rm="banned" data-i="${i}" aria-label="Remove ${esc(w)}">✕</button></span>`).join('')}</div>
      <form data-addto="banned" class="row" style="gap:8px"><label class="sr" for="bw">Add a banned word</label><input class="in" id="bw" placeholder="Add a word or phrase" style="flex:1"><button class="btn soft">Add</button></form>
      <span class="tiny">Slurs and common follower-selling scams are blocked already.</span></section>
    <section class="card"><h2>Regulars</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Trusted viewers. They can post links and skip the filters.</p>
      <div class="chips">${(c.regulars || []).map((w, i) => `<span class="chip">${esc(w)}<button data-rm="regulars" data-i="${i}" aria-label="Remove ${esc(w)}">✕</button></span>`).join('')}</div>
      <form data-addto="regulars" class="row" style="gap:8px"><label class="sr" for="rg">Add a regular</label><input class="in" id="rg" placeholder="Twitch name" style="flex:1"><button class="btn soft">Add</button></form>
      <label class="chk"><input type="checkbox" data-chk="autoRegOn" ${c.autoReg > 0 ? 'checked' : ''}>Make chatters regulars after 200 messages</label></section>
    <section class="card"><div class="head"><h2>!permit</h2><span class="r">${sw(c.permit, 'permit', '!permit on or off')}</span></div>
      <p class="muted" style="margin:0;font-size:13px;line-height:1.5">A mod types <code>!permit name</code> and that viewer can post one link in the next 60 seconds.</p></section>
    <section class="card"><div class="head"><h2>Votekick</h2><span class="r">${sw(c.votekick, 'votekick', 'Votekick on or off')}</span></div>
      <p class="muted" style="margin:0;font-size:13px;line-height:1.5">When no mod is around, chat types <code>!votekick name</code>. 5 votes in 2 minutes = a 5 minute time out.</p></section>
    <section class="card"><h2>Quick mod actions</h2>
      <form data-modform class="field"><label class="lb" for="mUser">Twitch name</label><input class="in" id="mUser" placeholder="name">
      <div class="seg" style="--n:4"><button type="button" data-mod="shoutout">Shoutout</button><button type="button" data-mod="permit">Allow a link</button><button type="button" data-mod="timeout">Time out</button><button type="button" data-mod="ban">Ban</button></div></form>
      <button class="btn ghost" data-do="clear">Clear chat</button></section>
  </div></div>`;
}

function fun() {
  const c = S.cfg, F = S.fun;
  if (!F) return head('Fun', 'Things that get chat involved.') + '<p class="muted">Loading…</p>';
  const g = F.giveaway;
  return head('Fun', 'Things that get chat involved.') + `<div class="grid">
  <section class="card hi"><div class="head"><h2>Giveaway</h2><span class="r" style="font-size:12px;font-weight:700;color:${g.state === 'open' ? '#86efac' : g.state === 'won' ? '#fcd34d' : '#a9a3bb'}">${{ open: 'Open', won: 'Winner picked', ready: 'Not started' }[g.state]}</span></div>
    ${g.state === 'ready' ? `<div class="field"><label class="lb" for="gwPrize">Prize</label><input class="in" id="gwPrize" placeholder="e.g. a Steam key"></div>` : `<p style="margin:0"><b>${esc(g.prize || 'Giveaway')}</b></p>`}
    <div class="chips"><label class="chk chip"><input type="checkbox" data-chk="giveaway.followers" ${c.giveaway.followers ? 'checked' : ''}>Followers only</label>
      <label class="chk chip"><input type="checkbox" data-chk="giveaway.subsDouble" ${c.giveaway.subsDouble ? 'checked' : ''}>Subs get 2 entries</label></div>
    <div class="preview" style="display:flex;align-items:center;gap:10px"><span class="big-num">${g.entries}</span><span class="muted">people typed <code>!join</code></span></div>
    ${g.state === 'won' ? `<div class="item" style="background:#14281c;border:1px solid #22c55e;display:block">Winner: <b>${esc(g.winner)}</b> ${g.claimed ? '· claimed it ✓' : '· has 60 seconds to say something in chat'}</div>` : ''}
    <div class="row" style="gap:8px"><button class="btn big" style="flex:1" data-gw="${g.state === 'ready' ? 'start' : 'pick'}">${g.state === 'ready' ? 'Start giveaway' : g.state === 'open' ? 'Pick a winner' : 'Pick again'}</button>
      <button class="btn ghost big" data-gw="reset">Reset</button></div></section>
  <section class="card"><div class="head"><h2>Counters</h2><button class="btn ghost r" data-add="counter" style="min-height:34px">New counter</button></div>
    ${c.counters.map((k, i) => `<div class="item"><div class="t"><input class="in" style="min-height:34px;font-weight:600" data-ctr="${i}" data-f="name" value="${esc(k.name)}" aria-label="Counter name"><span>Chat: <code>!${esc(k.key)}</code> · mods: <code>!${esc(k.key)} +</code></span></div>
      <button class="btn soft" style="width:40px;padding:0" data-cnt="${i}" data-by="-1" aria-label="Take one off ${esc(k.name)}">−</button>
      <span class="big-num" style="font-size:22px;min-width:36px;text-align:center">${k.val}</span>
      <button class="btn" style="width:40px;padding:0" data-cnt="${i}" data-by="1" aria-label="Add one to ${esc(k.name)}">+</button>
      <button class="btn link" data-rmctr="${i}" aria-label="Delete ${esc(k.name)}">✕</button></div>`).join('') || '<p class="muted">No counters yet.</p>'}</section>
  <section class="card"><div class="head"><h2>Play with viewers</h2><span class="r" style="font-size:12px;font-weight:600;color:${F.queue.open ? '#86efac' : '#a9a3bb'}">${F.queue.open ? 'Queue open' : 'Queue closed'}</span></div>
    <p class="muted" style="margin:0;font-size:13px">Viewers type <code>!queue</code> to get in line, <code>!leave</code> to leave.</p>
    <ol style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px">${F.queue.list.map((q, i) => `<li class="item" style="${q.user === F.queue.now ? 'background:#241d38' : ''}"><b>${i + 1}</b><span class="t">${esc(q.user)}</span>
      ${q.user === F.queue.now ? '<span class="tiny">Playing now</span>' : q.w > 1 ? '<span class="tiny" style="color:#fcd34d">Sub · skips ahead</span>' : ''}<button class="btn link" data-qrm="${esc(q.user)}" aria-label="Remove ${esc(q.user)}">✕</button></li>`).join('') || '<li class="muted">Nobody in line.</li>'}</ol>
    <label class="chk"><input type="checkbox" data-chk="queue.subSkip" ${c.queue.subSkip ? 'checked' : ''}>Subs skip ahead</label>
    <div class="row" style="gap:8px"><button class="btn" style="flex:1" data-q="next">Next person</button><button class="btn ghost" data-q="${F.queue.open ? 'close' : 'open'}">${F.queue.open ? 'Close queue' : 'Open queue'}</button></div></section>
  <section class="card"><h2>Polls & predictions</h2><p class="muted" style="margin:0;font-size:13px">Starts Twitch's own poll, so it shows on stream for everyone. Needs affiliate or partner.</p>
    ${owner() ? `<form data-poll class="field"><label class="lb" for="pT">Question</label><input class="in" id="pT" placeholder="Which map next?" maxlength="60">
      <label class="lb" for="pC">Answers (one per line)</label><textarea class="in" id="pC" placeholder="Ascent\nBind\nHaven"></textarea>
      ${seg('pollKind', S.pollKind || 'poll', [['poll', 'Poll'], ['prediction', 'Prediction']], 'Poll or prediction')}
      <button class="btn">Start it</button></form>
      <span class="tiny">Quick ones: <button class="btn link" data-qp="Win or lose?|Win|Lose">Win or lose?</button><button class="btn link" data-qp="Will I die first?|Yes|No">Will I die first?</button></span>` : '<p class="tiny">Only the streamer can start these.</p>'}</section>
  <section class="card"><div class="head"><h2>Quotes</h2><span class="r tiny">${F.quoteCount} saved</span></div>
    ${F.quotes.map(q => `<blockquote class="item" style="margin:0;display:block">"${esc(q.text)}"<span class="tiny" style="display:block;margin-top:4px">#${q.n} · added by ${esc(q.by)}</span></blockquote>`).join('') || '<p class="muted">No quotes yet.</p>'}
    <p class="muted" style="margin:0;font-size:13px">Chat: <code>!quote add ...</code> to save one (mods and VIPs), <code>!quote</code> for a random one.</p></section>
  </div>`;
}

function auto() {
  const c = S.cfg, th = c.thanks;
  return head('Auto messages', 'Messages the bot posts on its own: thank-yous, timers, ads and your go-live post.') + `<div class="grid">
  <div style="display:flex;flex-direction:column;gap:16px">
  <section class="card"><div class="head"><h2>Timers</h2><button class="btn r" data-add="timer" style="min-height:36px">New timer</button></div>
    ${c.timers.map((t, i) => `<div class="item" style="flex-direction:column;align-items:stretch;gap:8px"><div class="head"><input class="in" style="flex:1;min-height:36px;font-weight:600" data-tm="${i}" data-f="name" value="${esc(t.name)}" aria-label="Timer name">
        ${sw(t.on !== false, 'timers.' + i + '.on', 'Turn ' + t.name + ' on or off')}<button class="btn link" data-rmtm="${i}" aria-label="Delete ${esc(t.name)}">✕</button></div>
      <textarea class="in" style="min-height:54px" data-tm="${i}" data-f="msg" aria-label="Message">${esc(t.msg)}</textarea>
      ${seg('timers.' + i + '.every', t.every, [[10, 'Every 10 min'], [20, '20 min'], [30, '30 min'], [60, '60 min']], 'How often')}</div>`).join('') || '<p class="muted">No timers yet.</p>'}
    <label class="chk"><input type="checkbox" data-chk="timerActive" ${c.timerActive ? 'checked' : ''}>Only post if chat has been active (5+ messages since the last one)</label></section>
    <section class="card"><div class="head"><h2>Welcome first-timers</h2><span class="r">${sw(c.welcome && c.welcome.on, 'welcome.on', 'Welcome first-timers on or off')}</span></div>
      <p class="muted" style="margin:0;font-size:13px">Says hi the first time someone ever chats in your channel. Other bots are skipped.</p>
      <label class="sr" for="wMsg">Welcome message</label><input class="in" id="wMsg" data-welcome value="${esc((c.welcome || {}).msg || '')}"><span class="tiny">{name} is filled in.</span></section>
    <section class="card"><div class="head"><h2>Channel point rewards</h2><button class="btn ghost sm r" data-add="reward">Add a reward</button></div>
      <p class="muted" style="margin:0;font-size:13px">When someone redeems a reward, the bot replies. Type the reward's name exactly as it is on Twitch.</p>
      ${(c.rewards || []).map((r, n) => `<div class="item" style="flex-direction:column;align-items:stretch;gap:8px"><div class="head"><input class="in" style="flex:1;min-height:36px;font-weight:600" data-rw="${n}" data-f="name" value="${esc(r.name)}" placeholder="Reward name" aria-label="Reward name">
        ${sw(r.on !== false, 'rewards.' + n + '.on', 'Turn this reward reply on or off')}<button class="btn link" data-rmrw="${n}" aria-label="Delete">✕</button></div>
        <input class="in" style="min-height:36px" data-rw="${n}" data-f="reply" value="${esc(r.reply)}" placeholder="What the bot says" aria-label="Reply"></div>`).join('') || '<p class="tiny" style="margin:0">None yet. Example: "Hydrate" → "{name} says drink some water! 💧"</p>'}
      <span class="tiny">{name} is who redeemed it, {input} is what they typed.${S.info.rewardsOk === false ? ' Needs one more sign-in: see Settings.' : ''}</span></section>
  </div>
  <div style="display:flex;flex-direction:column;gap:16px">
    <section class="card"><h2>Thank-yous in chat</h2>
      ${[['follow', 'Follow'], ['sub', 'Sub'], ['gift', 'Gift subs'], ['raid', 'Raid'], ['bits', 'Bits'], ['donation', 'Donation']].map(([k, n]) => `<div class="item" style="background:none;padding:8px 0;border-top:1px solid #241f33;border-radius:0">
        <b style="flex:none;width:70px;font-size:13px">${n}</b><input class="in" style="flex:1;min-height:36px" data-th="${k}" value="${esc(th[k].msg)}" aria-label="${n} message">${sw(th[k].on, 'thanks.' + k + '.on', 'Turn the ' + n + ' thank-you on or off')}</div>`).join('')}
      <span class="tiny">Lots of follows at once? The bot groups them into one message. Donations come from Ko-fi and Fourthwall (connect them on the <a href="#overlay">Overlay</a> page), and say thanks even when your PC is off.</span>
      <div class="item" style="background:none;padding:8px 0;border-top:1px solid #241f33;border-radius:0"><div class="t"><b>Raid shoutout</b><span>Also gives raiders a shoutout, like !so</span></div>${sw(c.raidSo !== false, 'raidSo', 'Raid shoutout on or off')}</div>
      ${owner() ? '<button class="btn ghost" data-do="donation_test" style="align-self:flex-start">Test a donation</button>' : ''}</section>

    ${owner() ? `<section class="card"><h2>Ads</h2>${seg('ads.every', c.ads.every, [[0, 'Off'], [60, 'Every hour'], [30, 'Every 30 min']], 'Ads')}
      <label class="chk"><input type="checkbox" data-chk="ads.warn" ${c.ads.warn ? 'checked' : ''}>Warn chat 1 minute before</label>
      <button class="btn ghost" data-do="ad">Run a 60 second ad now</button><span class="tiny">Ads only run while you're live. Needs affiliate or partner.</span></section>
    <section class="card"><div class="head"><h2>Going live</h2><span class="r">${sw(c.golive.on !== false, 'golive.on', 'Go-live post on or off')}</span></div>
      <p class="muted" style="margin:0;font-size:13px">Posts in your Discord when you start streaming.</p>
      <div class="field"><label class="lb" for="gWh">Discord webhook link</label><input class="in" id="gWh" data-golive="webhook" value="${esc(c.golive.webhook || '')}" placeholder="https://discord.com/api/webhooks/...">
        <span class="tiny">In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL.</span></div>
      <div class="field"><label class="lb" for="gMsg">Message</label><input class="in" id="gMsg" data-golive="msg" value="${esc(c.golive.msg)}"><span class="tiny">{channel}, {title} and {game} are filled in.</span></div></section>` : ''}
  </div></div>`;
}

// The music player lives outside the page, so it keeps playing while you look at other pages
let MU = null;
const mm = n => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
const MI = { prev: '<path d="M7 5v14M19 6l-9 6 9 6z"/>', next: '<path d="M17 5v14M5 6l9 6-9 6z"/>', play: '<path d="M7 5l12 7-12 7z"/>', pause: '<path d="M8 5v14M16 5v14"/>', shuffle: '<path d="M4 7h3l10 10h3M4 17h3l3-3M14 10l3-3h3M18 5l2 2-2 2M18 15l2 2-2 2"/>', vol: '<path d="M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6"/>' };
const mi = k => `<svg class="i" viewBox="0 0 24 24">${MI[k]}</svg>`;
function musStart() {
  if (MU) { MU.here(); return; }
  const Q = S.songs; if (!Q || !Q.key) return;
  const b = $('#mus'); b.hidden = false; document.body.classList.add('hasmus');
  b.innerHTML = `<div class="mv"><div id="ytm"></div></div><div class="mt"><b id="muT">Starting…</b><span id="muB"></span></div>
    <div class="mc"><button data-mus="shuffle" id="muS" aria-label="Shuffle" title="Shuffle">${mi('shuffle')}</button><button data-mus="prev" aria-label="Previous">${mi('prev')}</button><button class="pp" data-mus="toggle" id="muP" aria-label="Play or pause">${mi('pause')}</button><button data-mus="next" aria-label="Skip">${mi('next')}</button></div>
    <div class="mp"><span id="muA">0:00</span><input type="range" id="muR" min="0" max="1" value="0" step="1" aria-label="Where in the song"><span id="muD">0:00</span></div>
    <label class="ml">${mi('vol')}<input type="range" id="muV" min="0" max="100" value="${Q.vol}" aria-label="Volume"></label><button class="mx" data-mus="stop" aria-label="Close the player" title="Close the player">✕</button>`;
  MU = YMusic({ login: Q.login, key: Q.key, el: 'ytm', size: [160, 90], on: musDraw });
}
let musDrag = false, musLast = '';
function musDraw(i) {
  if (!MU || !$('#muT')) return;
  $('#muT').textContent = i.app ? 'The Yappi app is playing songs right now' : i.other ? 'Playing in another player' : i.broken ? 'YouTube isn\'t letting these songs play' : i.vid ? i.title : 'Nothing to play yet';
  $('#muB').innerHTML = i.other ? '<button class="btn link" data-mus="here">Play it here instead</button>' : i.broken ? '<button class="btn link" data-mus="here">Try again</button>' : i.vid ? esc(i.by ? 'asked by ' + i.by : 'From your playlist') : i.app ? 'It carries on here when the app closes' : 'Add a song or a playlist, or let chat type !sr';
  const pi = mi(i.paused ? 'play' : 'pause'), P = $('#muP'); if (P._k !== pi) { P._k = pi; P.innerHTML = pi; }
  $('#muS').setAttribute('aria-pressed', !!i.shuffle);
  if (!musDrag) { $('#muR').max = Math.max(1, Math.floor(i.dur)); $('#muR').value = i.pos; $('#muA').textContent = mm(i.pos); }
  $('#muD').textContent = mm(i.dur);
  if (document.activeElement !== $('#muV')) $('#muV').value = i.vol;
  const k = [i.vid, i.title, i.paused, i.other, i.app].join('|'); if (k !== musLast) { musLast = k; if (S.page === 'songs') loadSongs(); }
}
function musStop() { if (MU) MU.end(); MU = null; $('#mus').hidden = true; $('#mus').innerHTML = ''; document.body.classList.remove('hasmus'); if (S.page === 'songs') draw(); }
async function musDo(k) {
  if (k === 'here') return musStart();
  if (k === 'stop') return musStop();
  const Q = S.songs || {}, local = MU && !MU.info().other && !MU.info().app;
  if (k === 'toggle') { const r = await act({ do: 'song_pause' }); if (r.ok && MU) MU.pause(r.paused); }
  if (k === 'next') { await act({ do: 'song_skip' }); if (MU) await MU.tick(); }
  if (k === 'prev') { if (local) MU.prev(); else await act({ do: 'song_prev' }); }
  if (k === 'shuffle') { const v = !(MU ? MU.info().shuffle : Q.shuffle); if (MU) MU.shuffle(v); await act({ do: 'music_set', shuffle: v }); }
  if (S.page === 'songs') loadSongs();
}
let volT = 0;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'muV' || t.dataset.musvol !== undefined) { if (MU) MU.vol(+t.value); if (S.songs) S.songs.vol = +t.value; clearTimeout(volT); volT = setTimeout(() => act({ do: 'music_set', vol: +t.value }), 400); }
  if (t.id === 'muR') { musDrag = true; $('#muA').textContent = mm(+t.value); }
  if (t.dataset.keep) S[t.dataset.keep] = t.value;
});
document.addEventListener('change', e => { if (e.target.id === 'muR' && MU) { MU.seek(+e.target.value); musDrag = false; } });
function songs() {
  const c = S.cfg, s = c.songs, Q = S.songs;
  if (!Q) return head('Music') + '<p class="muted">Loading…</p>';
  const cur = Q.queue[0], i = MU ? MU.info() : null, here = i && !i.other && !i.app, np = here ? (i.vid ? { title: i.title, by: i.by } : null) : Q.playing, up = np && !np.by ? Q.queue : Q.queue.slice(1);
  const song = (x, btns) => `<div class="item sg"><img src="https://i.ytimg.com/vi/${esc(x.vid)}/default.jpg" alt="" width="56" height="42" loading="lazy"><div class="t"><b>${esc(x.title)}</b><span>${[x.by, x.secs ? mm(x.secs) : ''].filter(Boolean).map(esc).join(' · ')}</span></div>${btns}</div>`;
  return head('Music', 'Plays what chat asks for with <code>!sr</code>, then your playlist.') + `<div class="row">
  <div style="flex:3 1 440px;min-width:0;display:flex;flex-direction:column;gap:16px">
    <section class="card hi"><div class="head"><div style="flex:1;min-width:180px"><span class="tiny" style="color:#c4b5fd;text-transform:uppercase;letter-spacing:.06em">${np ? (Q.paused ? 'Paused' : 'Playing now') : cur ? 'Up next' : 'Music'}</span>
      <div style="font-size:17px;font-weight:700;margin-top:4px">${np ? esc(np.title) : cur ? esc(cur.title) : 'Nothing playing'}</div><div class="muted" style="font-size:13px">${np ? (np.by ? 'asked by ' + esc(np.by) : 'From your playlist') : cur ? 'asked by ' + esc(cur.by) : 'Add a song, or let chat type !sr'}</div></div>
      ${np || MU ? `<div class="mc"><button data-mus="shuffle" aria-pressed="${!!(i ? i.shuffle : Q.shuffle)}" aria-label="Shuffle" title="Shuffle">${mi('shuffle')}</button><button data-mus="prev" aria-label="Previous">${mi('prev')}</button><button class="pp" data-mus="toggle" aria-label="Play or pause">${mi(Q.paused ? 'play' : 'pause')}</button><button data-mus="next" aria-label="Skip">${mi('next')}</button></div>` : ''}</div>
      ${Q.app ? '<p class="muted" style="margin:0;font-size:13px">The Yappi app is open on your PC, so it plays the music.</p>' : owner() && !here ? `<button class="btn big" data-mus="here" style="align-self:flex-start">${np ? 'Play it here instead' : 'Play music here'}</button>` : ''}
      ${here ? '' : `<div class="field"><span class="lb">Volume</span><div class="rng"><input type="range" min="0" max="100" value="${Q.vol}" data-musvol aria-label="Volume"></div></div>`}
      <span class="tiny">Keep this page open while it plays. Viewers only hear it if OBS picks up your computer's sound. Copyrighted songs can get parts of your VODs muted.</span></section>
    <section class="card"><h2>Add a song</h2><form data-find class="row" style="gap:8px"><label class="sr" for="sq">Song name or YouTube link</label><input class="in" id="sq" data-keep="sq" value="${esc(S.sq || '')}" placeholder="Song name or YouTube link" style="flex:1 1 220px;width:auto"><button class="btn">Search</button></form>
      ${S.found ? S.found.map(x => song(x, `<button class="btn soft sm" data-songadd="${esc(x.vid)}">Add</button><button class="btn ghost sm" data-songadd="${esc(x.vid)}" data-first="1">Play now</button>`)).join('') || '<p class="muted" style="margin:0">Nothing found. Try other words.</p>' : ''}</section>
    <section class="card"><div class="head"><h2>Up next</h2><span class="tiny">${up.length} song${up.length === 1 ? '' : 's'}</span><button class="btn bad r" data-song="clear">Clear all</button></div>
      ${up.map(x => song(x, `<button class="btn link" data-songrm="${x.id}" aria-label="Remove ${esc(x.title)}">Remove</button>`)).join('') || '<p class="muted" style="margin:0">Nothing queued. Your playlist plays instead.</p>'}</section>
  </div>
  <div style="flex:2 1 320px;min-width:0;display:flex;flex-direction:column;gap:16px">
    <section class="card"><h2>Playlists</h2><p class="muted" style="margin:0;font-size:13px">The one you pick plays when nobody has asked for a song.</p>
      ${(Q.lists || []).map(l => `<div class="item"><div class="t"><b>${esc(l.name)}</b><span>${l.n} songs</span></div>${l.on ? '<span class="tiny" style="color:#86efac">In use</span>' : `<button class="btn soft sm" data-plist="use" data-id="${l.id}">Use</button>`}<button class="btn link" data-plist="rm" data-id="${l.id}" aria-label="Remove ${esc(l.name)}">✕</button></div>`).join('')}
      <form data-playlist class="field"><label class="lb" for="pln">Name</label><input class="in" id="pln" data-keep="pln" maxlength="40" value="${esc(S.pln || '')}" placeholder="Chill"><label class="lb" for="pl">YouTube playlist link</label><input class="in" id="pl" data-keep="pl" value="${esc(S.pl || '')}" placeholder="https://youtube.com/playlist?list=..."><button class="btn soft">Add playlist</button><span class="tiny">It has to be Public or Unlisted on YouTube.</span></form></section>
    <section class="card"><h2>Rules</h2>
      <div class="field"><span class="lb">Longest song</span>${seg('songs.maxLen', s.maxLen, [[4, '4 min'], [6, '6 min'], [10, '10 min']], 'Longest song')}</div>
      <div class="field"><span class="lb">Songs per person in the queue</span>${seg('songs.perUser', s.perUser, [[1, '1'], [2, '2'], [3, '3']], 'Songs per person')}</div>
      <div class="field"><span class="lb">Queue size</span>${seg('songs.max', s.max, [[10, '10'], [20, '20'], [50, '50']], 'Queue size')}</div>
      <label class="chk"><input type="checkbox" data-chk="songs.badwords" ${s.badwords ? 'checked' : ''}>Skip songs with bad words in the title</label>
      <label class="chk"><input type="checkbox" data-chk="songs.voteskip" ${s.voteskip ? 'checked' : ''}>Chat can vote to skip (!voteskip, 3 votes)</label></section>
    ${owner() ? `<section class="card"><h2>Play it in OBS instead</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Add this link to OBS as a Browser source and tick <b>Control audio via OBS</b>. The buttons here still control it. Only one player plays at a time.</p>
      <div class="row" style="gap:8px"><input class="in" type="password" readonly value="${esc(Q.player)}" style="flex:1 1 160px;width:auto" aria-label="Player link"><button class="btn soft" data-copy="${esc(Q.player)}">Copy link</button></div></section>` : ''}
  </div></div>`;
}

// ---------------------------------------------------------------- Overlay: alerts and a goal bar in OBS, on any computer
const OVK = [['follow', 'Follow', 'PixelPanda', ''], ['sub', 'New sub', 'StarlitSam', ''], ['resub', 'Resub', 'kaizo_kev', 7], ['gift', 'Gift subs', 'pixelmia', 5], ['bits', 'Bits', 'moonbyte', 100], ['raid', 'Raid', 'NiceTryCal', 42], ['donation', 'Donation', 'PixelPanda', '£5']];
const rng = (key, v, min, max, step, unit, label) => `<div class="rng"><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-rng="${key}" data-unit="${unit}" aria-label="${esc(label)}"><b>${v}${unit}</b></div>`;
const SWATCH = ['', '#8B5CF6', '#FF5CAA', '#22D3EE', '#22C55E', '#F59E0B', '#EF4444'];
const swatches = (key, v) => `<div class="sws" role="radiogroup" aria-label="Colour">${SWATCH.map(x => `<button type="button" role="radio" data-seg="${key}" data-v="${x}" aria-checked="${(v || '') === x}" aria-label="${x ? 'Colour ' + x : 'The look\'s own colours'}" style="--s:${x || 'conic-gradient(#8B5CF6,#FF5CAA,#FFB020,#22D3EE,#8B5CF6)'}"></button>`).join('')}
  <label class="cust${v && !SWATCH.includes(v) ? ' on' : ''}" title="Your own colour"><input type="color" data-col="${key}" value="${v || '#8B5CF6'}" aria-label="Your own colour"></label></div>`;
function overlay() {
  if (!owner()) return head('Overlay', 'Alerts and a goal bar in OBS.') + '<section class="card"><p class="muted" style="margin:0">Only the streamer can set up the overlay.</p></section>';
  const o = S.ov;
  if (!o) return head('Overlay') + '<p class="muted">Loading…</p>';
  if (!o.on) return head('Overlay', 'Alerts, a goal bar and chat on your stream. Works in OBS on Mac, Windows and Linux.') + `<section class="card hi" style="max-width:720px"><h2>Put Yappi on your stream</h2>
    <p class="muted" style="margin:0;line-height:1.55">Follows, subs, bits, raids and donations pop up on screen with a sound, a goal bar fills up as you grow, and your chat can show over the game. There's nothing to download: you get one link and paste it into OBS. <a href="/webguide#obs" target="_blank" rel="noopener">See the steps</a>.</p>
    <button class="btn big" data-ovstart style="align-self:flex-start">Get my overlay link</button></section>`;
  return head('Overlay', 'Everything Yappi shows in OBS. Changes show on your stream within a few seconds.') + `<div id="ovTop"></div>
  <div class="ovgrid"><div id="ovSide" class="ovside"></div>
    <div class="ovprev"><div class="ovscreen"><iframe id="ovFrame" src="/overlay/?preview=1" title="Preview of your overlay" tabindex="-1"></iframe></div>
      <div class="row" style="gap:10px;align-items:center;flex-wrap:nowrap"><span class="tiny" style="flex:1"><b>Drag</b> anything to move it. Pull the white dot to make it bigger or smaller.</span><button class="btn soft sm" data-ovbig>Make it bigger</button></div></div></div>`;
}
function ovTop() {
  const o = S.ov, el = $('#ovTop'); if (!el || !o) return;
  const st = o.app ? ['amber', 'The Yappi app is open, so it shows your overlays. This one hides until the app closes.'] : o.inObs ? ['', 'Showing in OBS'] : ['grey', 'Not in OBS yet'];
  const h = `<section class="card hi" style="margin-bottom:16px"><div class="head"><h2>Add it to OBS</h2><span class="r ovst"><span class="dot ${st[0]}"></span>${st[1]}</span></div>
    <div class="row" style="gap:8px"><input class="in" id="ovLink" type="password" readonly value="${esc(o.link)}" style="flex:1 1 260px;width:auto" aria-label="Your overlay link"><button class="btn" data-copy="${esc(o.link)}">Copy link</button><button class="btn ghost" data-ovnew>New link</button></div>
    ${o.inObs ? '' : `<ol class="steps"><li>In OBS, press <b>+</b> under <b>Sources</b> and pick <b>Browser</b>.</li><li>Paste the link into <b>URL</b>. Set <b>Width</b> to 1920 and <b>Height</b> to 1080.</li><li>Tick <b>Control audio via OBS</b>, so viewers hear the alert sounds, and press <b>OK</b>.</li><li>Drag it above your game in the list, then send a test from below.</li></ol>`}
    <span class="tiny">Keep this link private: anyone who has it can see your alerts. If it was on stream, press New link and paste the new one into OBS.</span></section>`;
  if (el._h !== h) { el._h = h; el.innerHTML = h; }
}
function ovSide() {
  const el = $('#ovSide'); if (!el) return;
  const c = S.cfg.overlay, a = c.alerts, gk = GKEY(), g = c[gk], G = 'overlay.' + gk, now = (S.ov.goals || {})[gk] || {};
  const T = {
  alerts: () => `<section class="card"><div class="head"><h2>Alerts</h2><span class="r">${sw(a.on, 'overlay.alerts.on', 'Alerts on or off')}</span></div>
    <div class="${a.on ? '' : 'offed'}"><div class="field"><span class="lb">Look</span>${seg('overlay.alerts.look', a.look, [['pop', 'Pop'], ['slide', 'Slide'], ['minimal', 'Words only'], ['neon', 'Neon'], ['arcade', 'Arcade']], 'Look')}</div>
    <div class="field"><span class="lb">Where</span>${seg('overlay.alerts.pos', a.at ? '' : a.pos, [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], 'Where')}${moved('alerts', a)}</div>
    <div class="field"><span class="lb">Colour</span>${swatches('overlay.alerts.color', a.color)}</div>
    <div class="two"><div class="field"><span class="lb">Sound</span>${rng('overlay.alerts.vol', a.vol, 0, 100, 5, '%', 'Sound volume')}</div><div class="field"><span class="lb">On screen for</span>${rng('overlay.alerts.secs', a.secs, 3, 15, 1, 's', 'Seconds on screen')}</div></div>
    <div class="field"><span class="lb">Background (0% is see-through)</span>${rng('overlay.alerts.solid', a.solid, 0, 100, 5, '%', 'Alert background')}</div>
    <label class="chk"><input type="checkbox" data-chk="overlay.alerts.texts" ${a.texts ? 'checked' : ''}>Show what viewers wrote with resubs, bits and donations</label>
    <div class="ovk">${OVK.map(([k, n]) => `<div class="k"><b>${n}</b>${sw(a.kinds[k].on, `overlay.alerts.kinds.${k}.on`, n + ' alert on or off')}<input class="in" data-ovm="${k}" maxlength="120" value="${esc(a.kinds[k].msg)}" aria-label="${n} alert words">
      <button class="btn soft sm" data-ovshow="${k}">Show</button><button class="btn ghost sm" data-ovtest="${k}">Test in OBS</button><button class="btn ghost sm${S.ovK === k ? ' onn' : ''}" data-ovkind="${k}" aria-expanded="${S.ovK === k}">Customise</button></div>${S.ovK === k ? ovKind(k) : ''}`).join('')}</div>
    ${hasPic(a) ? `<div class="field"><span class="lb">Your picture goes</span>${seg('overlay.alerts.art', a.art, [['side', 'Next to the words'], ['top', 'Above the words'], ['bare', 'Above, no box']], 'Picture')}</div><div class="field"><span class="lb">Picture size</span>${rng('overlay.alerts.artSize', a.artSize, 50, 250, 10, '%', 'Picture size')}</div>` : ''}
    <div class="field"><span class="lb">How it comes in</span>${seg('overlay.alerts.in', a.in, [['', 'Normal'], ['fade', 'Fade'], ['slide', 'Slide'], ['drop', 'Drop'], ['zoom', 'Zoom'], ['bounce', 'Bounce'], ['spin', 'Spin']], 'How it comes in')}</div>
    <div class="field"><span class="lb">How it goes out</span>${seg('overlay.alerts.out', a.out, [['', 'Normal'], ['fade', 'Fade'], ['shrink', 'Shrink'], ['slide', 'Slide'], ['drop', 'Drop']], 'How it goes out')}</div>
    ${more('alerts', a)}
    <span class="tiny">You can use <code>{name}</code>, <code>{amount}</code>, <code>{viewers}</code> and <code>{months}</code>.</span></div></section>`,
  goal: () => `<section class="card"><div class="gpick" role="tablist" aria-label="Which goal bar">${['goal', 'goal2', 'goal3'].map((k, n) => `<button role="tab" data-ovgoal="${n}" aria-selected="${k === gk}">Bar ${n + 1}${c[k].on ? '<i class="ovon"></i>' : ''}</button>`).join('')}</div><div class="head"><h2>Goal bar${gk === 'goal' ? '' : ' ' + gk.slice(4)}</h2><span class="r">${sw(g.on, G + '.on', 'Goal bar on or off')}</span></div>
    <div class="${g.on ? '' : 'offed'}"><div class="field"><span class="lb">What it counts</span>${seg(G + '.type', g.type, [['followers', 'Followers'], ['subs', 'Subs'], ['bits', 'Bits'], ['donations', 'Donations'], ['fundraiser', 'Tiltify'], ['custom', 'My own']], 'What it counts')}</div>
    ${g.type === 'fundraiser' ? `<p class="tiny" style="margin:0">${c.tiltify ? 'The total and the goal come from your Tiltify fundraiser.' : 'Add your fundraiser link in the <b>Donations</b> tab first.'}</p>` : ''}<div class="two"><div class="field"><label class="lb" for="ovTarget">Goal</label><input class="in" id="ovTarget" type="number" min="1" data-ovg="target" value="${g.type === 'fundraiser' && now.target ? now.target : g.target}" ${g.type === 'fundraiser' ? 'disabled' : ''}></div>
      ${g.type === 'custom' ? `<div class="field"><label class="lb" for="ovHave">So far</label><input class="in" id="ovHave" type="number" min="0" data-ovg="have" value="${g.have}"></div>` : `<div class="field"><span class="lb">So far</span><div class="row" style="gap:8px;align-items:center"><b style="font-size:17px">${esc(now.haveText || '0')}</b>${['bits', 'donations'].includes(g.type) ? '<button class="btn ghost sm" data-ovzero>Start from 0</button>' : ''}</div></div>`}</div>
    <div class="field"><label class="lb" for="ovTitle">Title</label><input class="in" id="ovTitle" maxlength="40" data-ovg="title" value="${esc(g.title)}" placeholder="${esc(now.name || 'Goal')}"></div>
    <div class="field"><span class="lb">Look</span>${seg(G + '.look', g.look, [['classic', 'Classic'], ['slim', 'Slim'], ['chunky', 'Chunky'], ['neon', 'Neon']], 'Look')}</div>
    <div class="field"><span class="lb">Where</span><div class="posg" role="radiogroup" aria-label="Where">${[['tl', 'Top left'], ['tc', 'Top middle'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom middle'], ['br', 'Bottom right']].map(([v, t]) => `<button type="button" role="radio" data-seg="${G}.pos" data-v="${v}" aria-checked="${!g.at && g.pos === v}">${t}</button>`).join('')}</div>${moved(gk, g)}</div>
    <div class="field"><span class="lb">Colour</span>${swatches(G + '.color', g.color)}</div>
    <div class="field"><span class="lb">Background (0% is see-through)</span>${rng(G + '.solid', g.solid, 0, 100, 5, '%', 'Goal background')}</div>${more(gk, g)}</div></section>`,
  song: () => ovSong(c.song),
  style: () => ovStyle(c) + ovLayouts(),
  extras: () => ovExtras(c.extras),
  chat: () => ovChat(c.chat),
  events: () => ovEvents(c.events),
  don: () => `<section class="card"><h2>Donations</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Paste your link into the site you use. New donations then show as an alert, fill the goal bar and get a thank-you in chat.</p>
    ${[['Ko-fi', o => o.kofi, 'Ko-fi: Settings › More › API › Webhooks'], ['Fourthwall', o => o.fourthwall, 'Fourthwall: Settings › For developers › Webhooks, tick Donation']].map(([n, f, w]) => `<div class="field"><span class="lb">${w}</span><div class="row" style="gap:8px"><input class="in" type="password" readonly value="${esc(f(S.ov))}" style="flex:1 1 200px;width:auto" aria-label="${n} link"><button class="btn soft" data-copy="${esc(f(S.ov))}">Copy ${n} link</button></div></div>`).join('')}
    <div class="field"><label class="lb" for="ovTilt">Tiltify: your fundraiser's link</label><input class="in" id="ovTilt" maxlength="200" data-ovtilt value="${esc(c.tiltify)}" placeholder="https://tiltify.com/@name/fundraiser"><span class="tiny" id="ovTiltN">${tiltNote(S.ov)}</span></div>
    <span class="tiny">Using the Yappi app too? Ko-fi and Fourthwall use the same links, so you don't need to change anything.</span></section>` };
  const on = { alerts: a.on, goal: c.goal.on || c.goal2.on || c.goal3.on, chat: c.chat.on, events: c.events.on, song: c.song.on, extras: c.extras.some(x => x.on) };
  if (!T[S.ovTab]) S.ovTab = 'alerts';
  el.innerHTML = `<div class="tabs ovtabs" role="tablist">${[['style', 'Style'], ['alerts', 'Alerts'], ['goal', 'Goals'], ['chat', 'Chat'], ['events', 'Recent'], ['song', 'Song'], ['extras', 'Pictures & text'], ['don', 'Donations']].map(([k, n]) => `<button role="tab" data-ovtab="${k}" aria-selected="${S.ovTab === k}">${n}${on[k] ? '<i class="ovon" title="On"></i>' : ''}</button>`).join('')}</div>` + T[S.ovTab]();
}
// ---- their own files: pictures, GIFs and sounds
async function loadMedia() { const d = await api('media').catch(() => null); if (d && d.ok) S.media = d; return S.media; }
const mb = n => (n / 1048576).toFixed(1) + ' MB', isSnd = f => /\.(mp3|ogg|wav)$/.test(f), fileUrl = f => '/api/web/file/' + f;
const fileName = f => { const x = S.media && S.media.files.find(y => y.ref === f); return x ? x.name : isSnd(f) ? 'Your sound' : 'Your picture'; };
const fileRow = (label, path, f, kind) => `<div class="frow"><span class="lb">${label}</span>${f ? (kind === 'pic' ? `<img src="${fileUrl(f)}" alt="">` : `<button class="btn ghost sm" data-hear="${f}" aria-label="Play this sound">▶</button>`) + `<span class="fn">${esc(fileName(f))}</span>` : `<span class="fn muted">${kind === 'pic' ? 'The normal icon' : 'The normal chime'}</span>`}<button class="btn soft sm" data-pick="${path}" data-want="${kind}">${f ? 'Change' : 'Choose'}</button>${f ? `<button class="btn link" data-unpick="${path}" aria-label="Remove ${label}">✕</button>` : ''}</div>`;
let pickTo = '', pickWant = 'pic', heard = null;
function hear(f) { if (heard) { heard.pause(); const same = heard._f === f; heard = null; if (same) return; } heard = new Audio(fileUrl(f)); heard._f = f; heard.volume = S.cfg.overlay.alerts.vol / 100 || .5; heard.play().catch(() => toast('Couldn\'t play that one')); }
async function pickFile(path, want) {
  pickTo = path; pickWant = want;
  let D = $('#fp'); if (!D) { D = document.createElement('dialog'); D.id = 'fp'; document.body.appendChild(D); D.addEventListener('click', e => { if (e.target === D) D.close(); }); D.addEventListener('close', () => { if (heard) { heard.pause(); heard = null; } }); }
  D.innerHTML = '<p class="muted">Loading…</p>'; D.showModal(); await loadMedia(); pickDraw();
}
function pickDraw(note) {
  const D = $('#fp'), M = S.media || { files: [], used: 0, max: 1 }, l = M.files.filter(f => isSnd(f.ref) === (pickWant === 'snd')), snd = pickWant === 'snd';
  D.innerHTML = `<div class="head"><h2>${snd ? 'Your sounds' : 'Your pictures and GIFs'}</h2><button class="btn link" data-fpclose aria-label="Close">✕</button></div>
    <div class="row" style="gap:12px;align-items:center"><label class="btn up">${snd ? 'Upload a sound' : 'Upload a picture or GIF'}<input type="file" id="fpUp" accept="${snd ? '.mp3,.ogg,.wav,audio/mpeg,audio/ogg,audio/wav' : '.png,.jpg,.jpeg,.gif,.webp,image/png,image/jpeg,image/gif,image/webp'}"></label><span class="tiny">${snd ? 'MP3, OGG or WAV' : 'PNG, JPG, GIF or WebP'}, up to 5 MB. Used ${mb(M.used)} of ${mb(M.max)}.</span></div>
    ${note ? `<p style="margin:0;color:#fca5a5;font-size:13px">${esc(note)}</p>` : ''}
    <div class="${snd ? 'fl' : 'fg'}">${l.map(f => `<div class="ff"><button class="fb" data-fpuse="${f.ref}" aria-label="Use ${esc(f.name)}">${snd ? '' : `<img src="${fileUrl(f.ref)}" alt="" loading="lazy">`}<span>${esc(f.name)}</span></button>${snd ? `<button class="btn ghost sm" data-hear="${f.ref}" aria-label="Play ${esc(f.name)}">▶</button>` : ''}<button class="btn link fx" data-fprm="${f.ref}" aria-label="Delete ${esc(f.name)}">✕</button></div>`).join('') || `<p class="muted" style="margin:0">Nothing here yet. Upload your first ${snd ? 'sound' : 'picture'}.</p>`}</div>
    <span class="tiny">Only upload things you're allowed to use on stream.</span>`;
}
async function upload(file) {
  if (file.size > 5 * 1048576) return pickDraw('That file is too big. The most is 5 MB.');
  const b = $('#fp .up'); if (b) { b.firstChild.textContent = 'Uploading…'; b.style.opacity = .6; }
  const d = await fetch('/api/web/media?name=' + encodeURIComponent(file.name.replace(/\.[^.]+$/, '').slice(0, 60)) + (S.uid ? '&c=' + S.uid : ''), { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file }).then(x => x.json()).catch(() => ({ error: 'That didn\'t upload. Try again.' }));
  if (!d.ok) return pickDraw(d.error || 'That didn\'t upload. Try again.');
  S.media = d; if (isSnd(d.ref) !== (pickWant === 'snd')) return pickDraw(pickWant === 'snd' ? 'That one is a picture. Pick a sound here.' : 'That one is a sound. Pick a picture here.');
  usePick(d.ref);
}
function usePick(ref) { set(pickTo, ref); $('#fp').close(); ovChanged(true); }
// ---- the extra controls every piece has
const more = (key, x, chat) => `<details class="more" data-more="${key}" ${(S.more || {})[key] ? 'open' : ''}><summary>More options</summary><div>
    <div class="field"><span class="lb">Text colour</span>${swatches(`overlay.${key}.tx`, x.tx)}</div>
    ${chat ? '' : `<div class="field"><span class="lb">Text size</span>${rng(`overlay.${key}.ts`, x.ts, 60, 200, 10, '%', 'Text size')}</div>`}
    <div class="field"><span class="lb">Corners</span>${seg(`overlay.${key}.rd`, x.rd, [[-1, 'Normal'], [0, 'Square'], [12, 'Soft'], [35, 'Round']], 'Corners')}</div></div></details>`;
// ---- alerts: a picture and sound for each kind, and bigger ones for big moments
const hasPic = a => Object.values(a.kinds).some(k => k.pic) || a.bigs.some(b => b.pic);
const BIGU = { resub: 'months or more', gift: 'gift subs or more', bits: 'bits or more', raid: 'viewers or more', donation: 'or more' };
const OVS = { follow: 0, sub: 0, resub: 12, gift: 10, bits: 1000, raid: 50, donation: 20 };
const ovKind = k => {
  const a = S.cfg.overlay.alerts, x = a.kinds[k], P = `overlay.alerts.kinds.${k}.`;
  return `<div class="kx">${fileRow('Picture', P + 'pic', x.pic, 'pic')}${fileRow('Sound', P + 'snd', x.snd, 'snd')}
    ${BIGU[k] ? a.bigs.map((b, i) => (b.kind !== k ? '' : `<div class="bigx"><div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><b style="font-size:13px">Bigger alert for</b><input class="in" type="number" min="1" value="${b.min}" data-ovp="overlay.alerts.bigs.${i}.min" style="width:96px;min-height:36px" aria-label="How many"><span class="tiny">${BIGU[k]}</span>${sw(b.on, `overlay.alerts.bigs.${i}.on`, 'Bigger alert on or off')}<button class="btn soft sm" data-ovshowbig="${i}">Show</button><button class="btn ghost sm" data-ovtestbig="${i}">Test in OBS</button></div>
      <input class="in" maxlength="120" value="${esc(b.msg)}" placeholder="${esc(x.msg)}" data-ovp="overlay.alerts.bigs.${i}.msg" aria-label="Words for the bigger alert">${fileRow('Picture', `overlay.alerts.bigs.${i}.pic`, b.pic, 'pic')}${fileRow('Sound', `overlay.alerts.bigs.${i}.snd`, b.snd, 'snd')}<label class="chk"><input type="checkbox" data-chk="overlay.alerts.bigs.${i}.conf" ${b.conf ? 'checked' : ''}>Confetti</label><button class="btn bad sm" data-ovbigrm="${i}" style="align-self:flex-start">Remove this bigger alert</button></div>`)).join('') + `<button class="btn soft sm" data-ovbigadd="${k}" style="align-self:flex-start">Add a bigger alert</button>` : ''}</div>`;
};
// ---- their own pictures, text and webcam frames
const XN = { img: 'Picture', text: 'Text', frame: 'Webcam frame' };
const ovExtras = l => `<section class="card"><h2>Pictures, text and webcam frames</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Add your logo, your socials or a frame for your webcam. Then drag it into place on the preview.</p>
    <div class="row" style="gap:8px">${Object.entries(XN).map(([k, n]) => `<button class="btn soft sm" data-xadd="${k}">Add ${n.toLowerCase()}</button>`).join('')}</div>
    ${l.map((x, i) => { const P = `overlay.extras.${i}.`, open = S.ovX === x.id; return `<div class="xi${open ? ' open' : ''}"><div class="xh"><button class="xt" data-xopen="${x.id}" aria-expanded="${open}"><b>${esc(x.type === 'text' ? x.text.split('\n')[0] || 'Text' : x.type === 'img' && x.file ? fileName(x.file) : XN[x.type])}</b><span class="tiny">${XN[x.type]}</span></button>${sw(x.on, P + 'on', 'Show or hide')}<button class="btn link" data-xrm="${i}" aria-label="Remove">✕</button></div>${!open ? '' : `<div class="xb">
      ${x.type === 'img' ? fileRow('Picture', P + 'file', x.file, 'pic').replace('The normal icon', 'Nothing picked yet') : ''}
      ${x.type === 'text' ? `<div class="field"><label class="lb" for="xT${i}">Words</label><textarea class="in" id="xT${i}" rows="2" maxlength="200" data-ovp="${P}text">${esc(x.text)}</textarea></div><div class="field"><label class="lb" for="xF${i}">Font</label><select class="in" id="xF${i}" data-ovp="${P}font">${OVF.map(f => `<option value="${f}" ${x.font === f ? 'selected' : ''}>${f || 'Same as the rest'}</option>`).join('')}</select></div><div class="field"><span class="lb">Background (0% is see-through)</span>${rng(P + 'solid', x.solid, 0, 100, 5, '%', 'Background')}</div>` : ''}
      ${x.type === 'frame' ? `<div class="field"><span class="lb">Shape</span>${seg(P + 'shape', x.shape, [['16:9', 'Wide'], ['4:3', '4:3'], ['1:1', 'Square'], ['circle', 'Circle']], 'Shape')}</div><div class="field"><span class="lb">Look</span>${seg(P + 'look', x.look, [['line', 'Line'], ['glow', 'Glow'], ['double', 'Double']], 'Look')}</div>` : ''}
      ${x.type !== 'img' ? `<div class="field"><span class="lb">Colour</span>${swatches(P + 'color', x.color)}</div>` : ''}
      ${x.type === 'frame' && x.shape === 'circle' ? '' : `<div class="field"><span class="lb">Round corners</span>${rng(P + 'rd', x.rd, 0, 50, 1, '', 'Round corners')}</div>`}
      <div class="field"><span class="lb">Movement</span>${seg(P + 'anim', x.anim, [['', 'Still'], ['float', 'Float'], ['pulse', 'Pulse'], ['spin', 'Spin']], 'Movement')}</div>
      <label class="chk"><input type="checkbox" data-chk="${P}front" ${x.front ? 'checked' : ''}>Keep it in front of everything else</label></div>`}</div>`; }).join('')}</section>`;
// ---- saved layouts
const ovLayouts = () => `<section class="card"><h2>Saved layouts</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Keep a set-up for each kind of stream, like Gaming or Just Chatting, and switch in one press.</p>
    ${(S.ov.layouts || []).map(l => `<div class="item"><div class="t"><b>${esc(l.name)}</b></div><button class="btn soft sm" data-lay="use" data-id="${l.id}">Use</button><button class="btn ghost sm" data-lay="over" data-id="${l.id}" title="Save how it looks now into this layout">Update</button><button class="btn link" data-lay="rm" data-id="${l.id}" aria-label="Remove ${esc(l.name)}">✕</button></div>`).join('')}
    <div class="row" style="gap:8px"><input class="in" id="layN" maxlength="30" data-keep="layN" value="${esc(S.layN || '')}" placeholder="Name, like Gaming" aria-label="Layout name" style="flex:1 1 160px;width:auto"><button class="btn soft" data-lay="save">Save how it looks now</button></div></section>`;
async function layDo(k, id) {
  const c = S.cfg;
  if (k === 'rm' && !confirm('Remove this layout?')) return;
  await save();
  if (k === 'use') {
    const d = await act({ do: 'layout_get', id }); if (!d.ok) return;
    const was = c.overlay, have = Object.fromEntries(['goal', 'goal2', 'goal3'].map(g => [g, was[g].have]));
    c.overlay = { ...d.o, on: true, tiltify: was.tiltify }; for (const g in have) c.overlay[g].have = have[g];
    ovChanged(true); await save(); return loadOv();
  }
  const r = k === 'rm' ? await act({ do: 'layout_rm', id }, 'Removed') : await act({ do: 'layout_save', id: id || '', name: S.layN || '' }, 'Layout saved');
  if (r.ok) { S.layN = ''; await loadOv(); ovSide(); }
}
const GKEY = () => ['goal', 'goal2', 'goal3'][S.ovGoal || 0];
const moved = (k, x) => (x.at ? `<span class="tiny mvd">You moved this by hand${x.at.s !== 100 ? ' (' + Math.round(x.at.s) + '% size)' : ''}. <button type="button" class="btn link" data-ovreset="${k}">Put it back</button></span>` : '');
// one-click styles: the same look, font and colour on every piece. What's on, the words and where things are stay as they are
const STYLES = {
  clean: ['Clean', '', 'pop', 'classic', 'panel', 'list', 'card', '', 100], soft: ['Soft', 'Fredoka', 'pop', 'chunky', 'bubbles', 'compact', 'pill', '#FF8FC8', 100],
  neon: ['Neon', 'Orbitron', 'neon', 'neon', 'neon', 'compact', 'neon', '#22D3EE', 100], arcade: ['Arcade', 'Share Tech Mono', 'arcade', 'classic', 'panel', 'list', 'card', '#22C55E', 100],
  bold: ['Bold', 'Bebas Neue', 'slide', 'chunky', 'bubbles', 'ticker', 'card', '#EF4444', 100], minimal: ['Minimal', 'Outfit', 'minimal', 'slim', 'clean', 'list', 'pill', '', 0] };
const OVF = ['', 'Inter', 'Outfit', 'Fredoka', 'Quicksand', 'Nunito', 'Baloo 2', 'Rajdhani', 'Bebas Neue', 'Orbitron', 'Space Grotesk', 'Share Tech Mono'];
const ovAll = c => [c.alerts, c.goal, c.goal2, c.goal3, c.chat, c.events, c.song];
const sty = k => { const [name, font, al, go, ch, ev, so, col, solid] = STYLES[k]; return { name, font, col, solid, looks: [al, go, go, go, ch, ev, so] }; };
const styleNow = c => Object.keys(STYLES).find(k => { const y = sty(k); return y.font === c.font && ovAll(c).every((p, i) => p.look === y.looks[i]); });
function useStyle(k) { const c = S.cfg.overlay, y = sty(k); c.font = y.font; ovAll(c).forEach((p, i) => { p.look = y.looks[i]; p.color = y.col; p.tx = ''; p.solid = p === c.chat ? 62 : y.solid; }); }
const allCol = c => { const l = ovAll(c).map(p => p.color || ''); return l.every(x => x === l[0]) ? l[0] : 'mixed'; };
const ovStyle = c => `<section class="card"><h2>Style</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Pick one and everything on your overlay matches. You can still change each piece after.</p>
    <div class="styg" role="radiogroup" aria-label="Style">${Object.keys(STYLES).map(k => { const y = sty(k); return `<button type="button" role="radio" data-ovstyle="${k}" aria-checked="${styleNow(c) === k}" class="sy-${k}" style="--s:${y.col || '#8B5CF6'};font-family:${y.font ? `'${y.font}'` : 'inherit'}"><span>${y.name}</span></button>`; }).join('')}</div>
    <div class="field"><span class="lb">Colour for everything</span>${swatches('overlay.all', allCol(c) === 'mixed' ? '#' : allCol(c))}</div>
    <div class="field"><span class="lb">Font for everything</span><div class="fontg" role="radiogroup" aria-label="Font">${OVF.map(f => `<button type="button" role="radio" data-seg="overlay.font" data-v="${f}" aria-checked="${c.font === f}" style="font-family:${f ? `'${f}'` : 'inherit'}">${f || 'Normal'}</button>`).join('')}</div></div></section>`;
const ovSong = h => `<section class="card"><div class="head"><h2>Now playing</h2><span class="r">${sw(h.on, 'overlay.song.on', 'Now playing on or off')}</span></div>
    <div class="${h.on ? '' : 'offed'}"><p class="muted" style="margin:0;font-size:13px;line-height:1.5">Shows the song while your <a href="#songs">song request</a> player is open and playing. It hides when nothing plays.</p>
    <div class="field"><span class="lb">Look</span>${seg('overlay.song.look', h.look, [['card', 'Card'], ['pill', 'Pill'], ['neon', 'Neon']], 'Look')}</div>
    <div class="field"><span class="lb">Where</span>${corners('overlay.song.pos', h.at ? '' : h.pos)}${moved('song', h)}</div>
    <div class="field"><span class="lb">Colour</span>${swatches('overlay.song.color', h.color)}</div>
    <div class="field"><span class="lb">Background (0% is see-through)</span>${rng('overlay.song.solid', h.solid, 0, 100, 5, '%', 'Now playing background')}</div>
    <label class="chk"><input type="checkbox" data-chk="overlay.song.cover" ${h.cover ? 'checked' : ''}>Show the picture</label>
    <label class="chk"><input type="checkbox" data-chk="overlay.song.by" ${h.by ? 'checked' : ''}>Show who asked for it</label>${more('song', h)}</div></section>`;
const tiltNote = o => { const t = o.tiltify, l = S.cfg.overlay.tiltify; return !l ? 'It looks like tiltify.com/@name/fundraiser. Donations show while your overlay is open in OBS.' : t && t.error ? `<span style="color:#fca5a5">${esc(t.error)}</span>` : t && t.name ? `<span style="color:#86efac">Found: ${esc(t.name)}, ${esc(t.raised)}${t.goal ? ' of ' + esc(t.goal) : ''}</span>` : 'Looking…'; };
const corners = (key, v) => seg(key, v, [['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']], 'Where');
const ovChat = h => `<section class="card"><div class="head"><h2>Chat on screen</h2><span class="r">${sw(h.on, 'overlay.chat.on', 'Chat on screen on or off')}</span></div>
    <div class="${h.on ? '' : 'offed'}"><div class="field"><span class="lb">Look</span>${seg('overlay.chat.look', h.look, [['clean', 'Words only'], ['bubbles', 'Bubbles'], ['panel', 'Panel'], ['neon', 'Neon']], 'Look')}</div>
    <div class="field"><span class="lb">Where</span>${corners('overlay.chat.pos', h.at ? '' : h.pos)}${moved('chat', h)}</div>
    <div class="field"><span class="lb">Name colours</span>${seg('overlay.chat.names', h.names, [['twitch', 'From Twitch'], ['one', 'All the same']], 'Name colours')}${h.names === 'one' ? swatches('overlay.chat.color', h.color) : ''}</div>
    <div class="two"><div class="field"><span class="lb">Text size</span>${rng('overlay.chat.size', h.size, 60, 200, 10, '%', 'Text size')}</div><div class="field"><span class="lb">Width</span>${rng('overlay.chat.width', h.width, 15, 45, 1, '%', 'Width')}</div></div>
    <div class="two"><div class="field"><span class="lb">Most messages</span>${rng('overlay.chat.max', h.max, 3, 20, 1, '', 'Most messages on screen')}</div><div class="field"><span class="lb">Fade after (0 = stay)</span>${rng('overlay.chat.fade', h.fade, 0, 120, 5, 's', 'Seconds before a message fades')}</div></div>
    ${h.look === 'clean' ? '' : `<div class="field"><span class="lb">Background (0% is see-through)</span>${rng('overlay.chat.solid', h.solid, 0, 100, 5, '%', 'Chat background')}</div>`}
    <label class="chk"><input type="checkbox" data-chk="overlay.chat.badges" ${h.badges ? 'checked' : ''}>Show mod, VIP and sub badges</label>
    <label class="chk"><input type="checkbox" data-chk="overlay.chat.cmds" ${h.cmds ? 'checked' : ''}>Hide commands like !song</label>
    <label class="chk"><input type="checkbox" data-chk="overlay.chat.bot" ${h.bot ? 'checked' : ''}>Show Yappibot's messages</label>
    <div class="field"><label class="lb" for="ovHide">Hide these names</label><input class="in" id="ovHide" maxlength="300" data-ovhide value="${esc(h.hide)}" placeholder="name1, name2"></div>
    <span class="tiny">Messages you, your mods or the filters remove come off the screen too. Emotes from Twitch, 7TV, BTTV and FFZ show as pictures.</span>${more('chat', h, true)}</div></section>`;
const ovEvents = e => `<section class="card"><div class="head"><h2>Recent events</h2><span class="r">${sw(e.on, 'overlay.events.on', 'Recent events on or off')}</span></div>
    <div class="${e.on ? '' : 'offed'}"><p class="muted" style="margin:0;font-size:13px;line-height:1.5">A small list of your latest follows, subs, bits, raids and donations.</p>
    <div class="field"><span class="lb">Look</span>${seg('overlay.events.look', e.look, [['list', 'List'], ['compact', 'Pills'], ['ticker', 'One line']], 'Look')}</div>
    <div class="field"><span class="lb">Where</span>${corners('overlay.events.pos', e.at ? '' : e.pos)}${moved('events', e)}</div>
    <div class="field"><span class="lb">Colour</span>${swatches('overlay.events.color', e.color)}</div>
    <div class="two"><div class="field"><span class="lb">How many</span>${rng('overlay.events.max', e.max, 2, 8, 1, '', 'How many to show')}</div><div class="field"><span class="lb">Background (0% is see-through)</span>${rng('overlay.events.solid', e.solid, 0, 100, 5, '%', 'Recent events background')}</div></div>${more('events', e)}</div></section>`;

const GN = { followers: 'Followers', subs: 'Subs', bits: 'Bits', donations: 'Donations', fundraiser: 'Fundraiser', custom: 'Goal' };
function ovGoal(k) {      // what a goal bar shows in the preview, before the server has had its say
  const g = S.cfg.overlay[k], n = (S.ov.goals || {})[k] || {}, same = n.type === g.type, fund = g.type === 'fundraiser', cash = fund || g.type === 'donations';
  const have = g.type === 'custom' ? +g.have || 0 : same ? n.have : 0, target = fund && same ? n.target : +g.target || 1;
  const t = x => (cash && same ? (String(n.targetText || '').match(/^[^\d]*/) || [''])[0] : '') + Number(x).toLocaleString('en-GB', cash && x % 1 ? { minimumFractionDigits: 2 } : {});
  return { have, target, name: GN[g.type], haveText: t(have), targetText: t(target) };
}
function ovSend(test, pick) {      // tell the preview what to show
  const f = $('#ovFrame'); if (!f || !f.contentWindow || !S.ov) return;
  f.contentWindow.postMessage({ cfg: S.cfg.overlay, goals: { goal: ovGoal('goal'), goal2: ovGoal('goal2'), goal3: ovGoal('goal3') }, test, sound: !!test, ...(pick === undefined ? {} : { sel: pick }) }, location.origin);
}
const TAB_OF = { alerts: 'alerts', goal: 'goal', goal2: 'goal', goal3: 'goal', chat: 'chat', events: 'events', song: 'song' };
addEventListener('message', e => {
  const m = e.data, f = $('#ovFrame'); if (e.origin !== location.origin || !m || !f || e.source !== f.contentWindow) return;
  if (m.ready) return ovSend();
  if (!S.cfg || !S.ov) return;
  const xid = /^x:/.test(m.pick || m.moved || '') ? (m.pick || m.moved).slice(2) : '';
  if (xid) { const x = S.cfg.overlay.extras.find(y => y.id === xid); if (!x) return; if (m.pick) { S.ovTab = 'extras'; S.ovX = xid; return ovSide(); } x.at = m.at; return ovChanged(); }
  if (m.pick && TAB_OF[m.pick]) { S.ovTab = TAB_OF[m.pick]; if (S.ovTab === 'goal') S.ovGoal = ['goal', 'goal2', 'goal3'].indexOf(m.pick); ovSide(); }      // pressed a piece: its settings open
  if (m.moved && TAB_OF[m.moved]) { S.cfg.overlay[m.moved].at = m.at; ovChanged(true); }
});
const rid = () => Math.random().toString(36).slice(2, 10).padEnd(6, '0');
function forget(f) {       // a deleted file: whatever used it goes back to normal
  const o = S.cfg.overlay; for (const x of [...Object.values(o.alerts.kinds), ...o.alerts.bigs]) { if (x.pic === f) x.pic = ''; if (x.snd === f) x.snd = ''; }
  for (const x of o.extras) if (x.file === f) x.file = ''; ovChanged(true);
}
document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.more; if (k) (S.more = S.more || {})[k] = e.target.open; }, true);
document.addEventListener('change', e => { if (e.target.id === 'fpUp' && e.target.files[0]) upload(e.target.files[0]); });
function ovSet(key, v) {      // "Colour for everything" goes to every piece, and picking a corner puts a dragged piece back
  if (key === 'overlay.all') return ovAll(S.cfg.overlay).forEach(p => { p.color = v; });
  set(key, v); const m = /^overlay\.(\w+)\.pos$/.exec(key); if (m) S.cfg.overlay[m[1]].at = null;
}
function ovChanged(redraw) { changed(false); if (redraw) ovSide(); ovSend(); }

function pageView() {
  const link = location.origin + '/c/' + S.info.login;
  return head('Your page', 'One link for viewers: your commands, the song queue and your most active chatters.') + `<section class="card hi" style="max-width:640px">
    <div class="head"><h2>Page is ${S.cfg.page.on ? 'on' : 'off'}</h2><span class="r">${owner() ? sw(S.cfg.page.on, 'page.on', 'Page on or off') : ''}</span></div>
    <div class="row" style="gap:8px"><input class="in" readonly value="${esc(link)}" style="flex:1" aria-label="Your page link"><button class="btn soft" data-copy="${esc(link)}">Copy</button>
      <a class="btn ghost" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(link)}" target="_blank" rel="noopener">Open</a></div>
    <span class="tiny">Tip: put it in a Twitch panel, or let chat type <code>!commands</code>.</span></section>`;
}

function draw() {
  if (!S.info) return;
  const m = $('#main');
  const keep = document.activeElement && document.activeElement.id;
  m.innerHTML = ({ home, features, logs, viewers, settings, commands, mod, fun, auto, songs, page: pageView, overlay })[S.page]();
  if (S.page === 'overlay' && S.ov && S.ov.on) { ovTop(); ovSide(); }
  if (S.flash) { const want = S.flash; S.flash = ''; const h = [...m.querySelectorAll('h2,.tile b,.item b')].find(x => x.textContent.trim().toLowerCase().startsWith(want.toLowerCase()));
    const box = h && (h.closest('.card,.tile,.item') || h); if (box) { box.scrollIntoView({ block: 'center' }); box.classList.add('flash'); } }
  if (keep && document.getElementById(keep)) { const el = document.getElementById(keep); el.focus(); if (el.setSelectionRange && el.value !== undefined) { const n = el.value.length; try { el.setSelectionRange(n, n); } catch (e) {} } }
}

// ---------------------------------------------------------------- search, like Ask Yappi in the app: type and jump to the setting
const FIND = [      // [what, page, part to light up, more words]
  ['Starter packs', 'home', 'Get set up', 'setup chill gaming chatting'], ['Pause the bot', 'home', 'Web bot', 'stop resume off quiet'],
  ['Shoutout', 'home', 'Quick actions', 'so time out ban clear chat ad'], ['Just happened', 'home', 'Just happened', 'follows subs raids events'],
  ['Your commands', 'commands', '', 'command reply !discord !socials !lurk'], ['Built-in commands', 'commands', '', '!so !quote !sr !top twitch shoutout message'],
  ['Spam filters', 'mod', 'How strict', 'links caps symbols repeats emotes strict relaxed'], ['Banned words', 'mod', 'Banned words', 'slurs words block'],
  ['Regulars', 'mod', 'Regulars', 'trusted viewers'], ['!permit', 'mod', '!permit', 'allow link'], ['Votekick', 'mod', 'Votekick', 'troll vote'],
  ['Quick mod actions', 'mod', 'Quick mod actions', 'ban time out clear'], ['Chat logs', 'logs', '', 'history search deleted messages'],
  ['Giveaway', 'fun', 'Giveaway', '!join prize winner raffle'], ['Counters', 'fun', 'Counters', 'deaths wins !death'], ['Viewer queue', 'fun', 'Play with viewers', 'queue play !queue'],
  ['Polls & predictions', 'fun', 'Polls', 'poll prediction vote'], ['Quotes', 'fun', 'Quotes', '!quote'],
  ['Alerts in OBS', 'overlay', 'Alerts', 'overlay obs mac browser source follow sub raid donation sound look'], ['Goal bar', 'overlay', 'Goal bar', 'overlay obs followers subs bits donations target'], ['Chat on screen', 'overlay', 'Chat on screen', 'overlay obs chat box messages emotes 7tv bttv'], ['Recent events', 'overlay', 'Recent events', 'overlay obs latest follower sub list ticker'], ['Now playing', 'overlay', 'Now playing', 'overlay obs song music title'], ['Your own pictures and sounds', 'overlay', 'Alerts', 'overlay upload gif image mp3 custom alert big'], ['Logo, text and webcam frame', 'overlay', 'Pictures', 'overlay image socials camera border'], ['Saved layouts', 'overlay', 'Saved layouts', 'overlay scenes preset switch'], ['Overlay style and font', 'overlay', 'Style', 'overlay look theme fonts colour neon arcade drag move resize'], ['Ko-fi, Fourthwall and Tiltify', 'overlay', 'Donations', 'kofi donate link webhook charity fundraiser'],
  ['Timers', 'auto', 'Timers', 'follow reminder discord link every'], ['Thank-yous in chat', 'auto', 'Thank-yous', 'follow sub gift raid bits donation thanks'],
  ['Ads', 'auto', 'Ads', 'commercial ad break warn'], ['Go-live post', 'auto', 'Going live', 'discord webhook announce live'],
  ['Song requests', 'songs', '', '!sr music youtube queue skip'], ['Music player', 'songs', '', 'play music volume shuffle skip add song search'], ['Playlists', 'songs', 'Playlists', 'youtube backup playlist'], ['Song rules', 'songs', 'Rules', 'length per person'],
  ['Your page', 'page', '', 'viewer page link commands'],
  ['Stream title and game', 'home', 'Stream info', 'title game category change'], ['Viewers', 'viewers', '', 'chatters top regulars leaderboard'],
  ['Welcome first-timers', 'auto', 'Welcome first-timers', 'welcome new first hello'], ['Raid shoutout', 'auto', 'Thank-yous', 'raid shoutout raiders'],
  ['Channel point rewards', 'auto', 'Channel point rewards', 'redeem points reward redemption'], ['Settings', 'settings', '', 'account sign out bot on off'],
  ['Who can help (mods)', 'settings', 'Who can help', 'mods access team'], ['Sign out', 'settings', 'Account', 'logout log out'],
  ['Delete my data', 'settings', 'Delete my data', 'remove account gdpr privacy erase'], ['Privacy policy', 'settings', 'Account', 'privacy terms data'],
];
let hits = [], hl = 0;
function findDraw() {
  const q = $('#q').value.trim().toLowerCase(), box = $('#results');
  if (!q) { box.classList.remove('on'); return; }
  const words = q.split(/\s+/);
  hits = FIND.map(f => { const hay = (f[0] + ' ' + f[3]).toLowerCase(); let sc = 0; for (const w of words) { if (f[0].toLowerCase().includes(w)) sc += 3; else if (hay.includes(w)) sc += 1; else return null; } return [sc, f]; })
    .filter(Boolean).sort((a, b) => b[0] - a[0]).slice(0, 7).map(x => x[1]);
  hl = 0;
  box.innerHTML = hits.map((f, n) => `<button type="button" role="option" data-hit="${n}"${n === hl ? ' class="hl"' : ''}><b>${esc(f[0])}</b><small>${esc((PAGES.find(p => p[0] === f[1]) || [])[1] || '')}</small></button>`).join('') || '<p>Nothing found. Try another word.</p>';
  box.classList.add('on');
}
function findGo(n) {
  const f = hits[n]; if (!f) return;
  $('#q').value = ''; $('#results').classList.remove('on'); $('#q').blur();
  if (f[1] === 'commands') S.cmdTab = /built/i.test(f[0]) ? 'built' : 'yours';
  if (f[1] === 'overlay') S.ovTab = { Alerts: 'alerts', 'Goal bar': 'goal', 'Chat on screen': 'chat', 'Recent events': 'events', 'Now playing': 'song', Style: 'style', 'Saved layouts': 'style', Pictures: 'extras', Donations: 'don' }[f[2]] || 'alerts';
  S.flash = f[2];
  if (location.hash.slice(1) === f[1]) draw(); else location.hash = f[1];
}
$('#q').addEventListener('input', findDraw);
$('#q').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hl = (hl + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length); $('#results').querySelectorAll('button').forEach((b, n) => b.classList.toggle('hl', n === hl)); }
  if (e.key === 'Enter') { e.preventDefault(); findGo(hl); }
  if (e.key === 'Escape') { $('#q').value = ''; findDraw(); }
});
$('#results').addEventListener('mousedown', e => { const b = e.target.closest('[data-hit]'); if (b) { e.preventDefault(); findGo(+b.dataset.hit); } });
$('#q').addEventListener('blur', () => setTimeout(() => $('#results').classList.remove('on'), 120));
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (document.body.classList.contains('folded')) foldSet(false); $('#q').focus(); } });
// the side menu folds to icons, like the app (remembered)
function foldSet(on) { document.body.classList.toggle('folded', on); try { localStorage.setItem('yd_fold', on ? '1' : ''); } catch (e) {} $('#fold').setAttribute('aria-label', on ? 'Open the menu' : 'Fold the menu'); }
try { if (localStorage.getItem('yd_fold') === '1') foldSet(true); } catch (e) {}
$('#fold').addEventListener('click', () => foldSet(!document.body.classList.contains('folded')));
$('#searchIc').addEventListener('click', () => { if (document.body.classList.contains('folded')) { foldSet(false); setTimeout(() => $('#q').focus(), 260); } });

// ---------------------------------------------------------------- clicks and typing
document.addEventListener('click', async e => {
  const t = e.target.closest('button,a');
  if (!t || !S.cfg) return;
  const c = S.cfg, d = t.dataset;
  if (d.sw && t.closest('.tile')) e.preventDefault();
  if (d.vsort !== undefined) { S.vSort = d.vsort; return loadViewers(); }
  if (d.mkreg) { c.regulars.push(d.mkreg); toast(d.mkreg + ' is a regular now'); return changed(); }
  if (d.so) return act({ do: 'shoutout', user: d.so }, 'Shoutout sent');
  if (d.goSec) { S.flash = d.goSec; return; }
  if (d.add === 'reward') { (c.rewards = c.rewards || []).push({ name: '', reply: '', on: true }); return changed(); }
  if (d.rmrw !== undefined) { c.rewards.splice(+d.rmrw, 1); return changed(); }
  if (d.deleteme !== undefined) {
    const v = ($('#delC') || {}).value || '';
    if (v.trim().toLowerCase() !== String(S.info.login).toLowerCase()) return toast('Type your channel name first');
    const r = await api('action', { do: 'deleteme', confirm: v.trim() }).catch(() => null);
    if (r && r.ok) { document.body.innerHTML = '<div class="signin"><div class="box"><h1>All deleted</h1><p class="muted" style="line-height:1.55">Your Yappi web data is gone and Yappibot has stopped in your chat. To also remove Yappi from your Twitch account, go to Twitch › Settings › Connections.</p><a class="btn" style="display:inline-flex;align-items:center;justify-content:center;text-decoration:none" href="/">Back to yappi.uk</a></div></div>'; fetch('/api/web/logout').catch(() => {}); }
    else toast((r && r.error) || 'Couldn\'t delete. Try again.');
    return;
  }
  if (d.hidesetup !== undefined) { try { localStorage.setItem('yd_setup_' + S.info.uid, '1'); } catch (x) {} return draw(); }
  if (d.logsBot !== undefined) { S.logF = 'flagged'; S.logs = []; return; }
  if (d.ovstart !== undefined) { t.disabled = true; await save(); return loadOv({}); }
  if (d.ovnew !== undefined) { if (!confirm('Make a new link? The old one stops working, so paste the new one into OBS.')) return; const r = await act({ do: 'overlay_newkey' }, 'New link made. Paste it into OBS'); if (r.ok) loadOv(); return; }
  if (d.ovzero !== undefined) { if (!confirm('Start the goal from 0?')) return; const r = await act({ do: 'goal_zero', kind: c.overlay[GKEY()].type }, 'Starting from 0'); if (r.ok) { await loadOv(); ovSide(); } return; }
  if (d.ovshow) { const k = OVK.find(x => x[0] === d.ovshow); return ovSend({ kind: k[0], name: k[2], amount: k[3], msg: c.overlay.alerts.texts && ['resub', 'bits', 'donation'].includes(k[0]) ? 'Love the streams!' : '' }); }
  if (d.ovtest) { await save(); const r = await act({ do: 'overlay_test', kind: d.ovtest }); if (r.ok) toast(r.inObs ? (r.quick ? 'Sent: it shows in OBS in a few seconds' : 'Sent: it shows in OBS in about 10 seconds') : 'Sent, but OBS isn\'t showing your overlay yet'); return; }
  if (S.page === 'overlay' && (d.sw || d.seg)) { ovSet(d.sw || d.seg, d.sw ? t.getAttribute('aria-pressed') !== 'true' : d.v); ovChanged(true); if (/^overlay\.goal\d?\.(type|on)$/.test(d.seg || d.sw)) { await save(); loadOv().then(ovSide); } return; }
  if (d.sw) {
    if (d.sw === 'cmd.on') { c.commands[S.sel].on = t.getAttribute('aria-pressed') !== 'true'; return changed(); }
    set(d.sw, t.getAttribute('aria-pressed') !== 'true'); return changed();
  }
  if (d.seg) {
    let v = d.v; if (/^\d+$/.test(v)) v = +v;
    if (d.seg === 'pack') { PACKS[v](c); c.pack = v; return changed(); }
    if (d.seg === 'level') {
      c.filters.level = v;
      Object.assign(c.filters, v === 'relaxed' ? { caps: false, symbols: false, repeats: false, emotes: false, long: false } :
        v === 'strict' ? { links: true, caps: true, symbols: true, repeats: true, emotes: true, long: true } : { links: true, caps: true, symbols: true, repeats: true, emotes: false, long: true });
      return changed();
    }
    if (d.seg === 'pollKind') { S.pollKind = v; return draw(); }
    if (d.seg.startsWith('cmd.')) { c.commands[S.sel][d.seg.slice(4)] = v; return changed(); }
    set(d.seg, v); return changed();
  }
  if (d.toggle) { c[d.toggle] = !c[d.toggle]; return changed(); }
  if (d.ovgo) { S.ovTab = d.ovgo; return; }
  if (d.ovtab) { S.ovTab = d.ovtab; ovSide(); ovSend(null, { alerts: 'alerts', goal: GKEY(), chat: 'chat', events: 'events', song: 'song', extras: S.ovX ? 'x:' + S.ovX : '' }[d.ovtab] || ''); return; }
  if (d.pick) return pickFile(d.pick, d.want);
  if (d.unpick) { set(d.unpick, ''); return ovChanged(true); }
  if (d.hear) return hear(d.hear);
  if (d.fpclose !== undefined) return $('#fp').close();
  if (d.fpuse) return usePick(d.fpuse);
  if (d.fprm) { if (!confirm('Delete this file? Anything using it goes back to normal.')) return; const r = await act({ do: 'media_rm', ref: d.fprm }); if (r.ok) { S.media = r; forget(d.fprm); pickDraw(); } return; }
  if (d.ovkind) { S.ovK = S.ovK === d.ovkind ? '' : d.ovkind; return ovSide(); }
  if (d.ovbigadd) { const l = c.overlay.alerts.bigs; if (l.length >= 12) return toast('12 bigger alerts is the most'); const top = Math.max(0, ...l.filter(x => x.kind === d.ovbigadd).map(x => +x.min)); l.push({ id: rid(), kind: d.ovbigadd, min: top ? top * 2 : OVS[d.ovbigadd], msg: '', pic: '', snd: '', on: true, conf: true }); return ovChanged(true); }
  if (d.ovbigrm) { c.overlay.alerts.bigs.splice(+d.ovbigrm, 1); return ovChanged(true); }
  if (d.ovshowbig) { const b = c.overlay.alerts.bigs[+d.ovshowbig], k = OVK.find(x => x[0] === b.kind); return ovSend({ kind: k[0], name: k[2], amount: (b.kind === 'donation' ? '£' : '') + b.min, msg: '' }); }
  if (d.ovtestbig) { const b = c.overlay.alerts.bigs[+d.ovtestbig]; await save(); const r = await act({ do: 'overlay_test', kind: b.kind, amount: +b.min }); if (r.ok) toast(r.inObs ? 'Sent: it shows in OBS in a few seconds' : 'Sent, but OBS isn\'t showing your overlay yet'); return; }
  if (d.xadd) { const l = c.overlay.extras; if (l.length >= 12) return toast('12 is the most'); const x = { id: rid(), type: d.xadd, on: true, name: '', file: '', text: d.xadd === 'text' ? 'Your text' : '', color: '', font: '', solid: 0, rd: 12, look: 'line', shape: '16:9', anim: '', front: false, at: { x: 50, y: 50, s: 100, a: 'mc' } }; l.push(x); S.ovX = x.id; ovChanged(true); ovSend(null, 'x:' + x.id); if (d.xadd === 'img') pickFile(`overlay.extras.${l.length - 1}.file`, 'pic'); return; }
  if (d.xopen) { S.ovX = S.ovX === d.xopen ? '' : d.xopen; ovSide(); return ovSend(null, S.ovX ? 'x:' + S.ovX : ''); }
  if (d.xrm) { if (!confirm('Remove this from your overlay?')) return; c.overlay.extras.splice(+d.xrm, 1); return ovChanged(true); }
  if (d.lay) return layDo(d.lay, d.id);
  if (d.ovgoal) { S.ovGoal = +d.ovgoal; ovSide(); ovSend(null, GKEY()); return; }
  if (d.ovstyle) { useStyle(d.ovstyle); return ovChanged(true); }
  if (d.ovreset) { c.overlay[d.ovreset].at = null; return ovChanged(true); }
  if (d.ovbig !== undefined) { const b = $('.ovprev').classList.toggle('big'); t.textContent = b ? 'Done' : 'Make it bigger'; return; }
  if (d.ctab) { S.cmdTab = d.ctab; return draw(); }
  if (d.sel !== undefined) { S.sel = +d.sel; return draw(); }
  if (d.add === 'cmd') { c.commands.push({ name: '!new', reply: 'Type what the bot should say', who: 'all', cd: 5, on: true }); S.sel = c.commands.length - 1; S.cmdTab = 'yours'; return changed(); }
  if (d.del === 'cmd') { if (confirmDel()) { c.commands.splice(S.sel, 1); S.sel = 0; changed(); } return; }
  if (d.ins) { const ta = $('#cReply'); const p = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, p) + d.ins + ta.value.slice(p); c.commands[S.sel].reply = ta.value; return changed(); }
  if (d.add === 'timer') { c.timers.push({ name: 'New timer', msg: '', every: 20, on: true }); return changed(); }
  if (d.rmtm !== undefined) { c.timers.splice(+d.rmtm, 1); return changed(); }
  if (d.add === 'counter') { const n = prompt('Counter name (e.g. Wins)'); if (!n) return; const key = n.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'count'; c.counters.push({ key, name: n.slice(0, 30), val: 0 }); return changed(); }
  if (d.rmctr !== undefined) { c.counters.splice(+d.rmctr, 1); return changed(); }
  if (d.cnt !== undefined) { const k = c.counters[+d.cnt]; const r = await act({ do: 'counter', key: k.key, by: +d.by }); if (r.ok) { k.val = r.val; const b = (S.base.counters || []).find(x => x.key === k.key); if (b) b.val = r.val; draw(); } return; }
  if (d.rm) { c[d.rm].splice(+d.i, 1); return changed(); }
  if (d.logf !== undefined) { S.logF = d.logf; return loadLogs(); }
  if (d.mod) { const u = $('#mUser').value.trim(); if (!u) return toast('Type a Twitch name first'); return act({ do: d.mod, user: u, secs: 600 }, { shoutout: 'Shoutout sent', permit: 'Link allowed', timeout: 'Timed out for 10 min', ban: 'Banned' }[d.mod]); }
  if (d.do === 'clear') { if (confirm('Clear chat for everyone?')) act({ do: 'clear' }, 'Chat cleared'); return; }
  if (d.do === 'ad') return act({ do: 'ad', secs: 60 }, 'Ad started');
  if (d.do === 'donation_test') { const r = await act({ do: 'donation_test' }); if (r.ok) toast(r.app ? 'Test sent: watch for the alert in the app' : 'Test sent: Yappibot will thank "Test donation" in chat'); return; }
  if (d.do === 'resubscribe') { const r = await act({ do: 'resubscribe' }, 'Yappibot joined'); if (r.ok) load(); return; }
  if (d.gw) {
    const body = d.gw === 'start' ? { do: 'gw_start', prize: ($('#gwPrize') || {}).value || '' } : { do: 'gw_' + d.gw };
    const r = await act(body, d.gw === 'start' ? 'Giveaway started' : d.gw === 'reset' ? 'Reset' : '');
    if (d.gw === 'pick' && r.ok && !r.winner) toast('Nobody has joined yet');
    return loadFun();
  }
  if (d.q) { await act({ do: 'q_' + d.q }); return loadFun(); }
  if (d.qrm) { await act({ do: 'q_remove', user: d.qrm }); return loadFun(); }
  if (d.qp) { const [q, ...a] = d.qp.split('|'); $('#pT').value = q; $('#pC').value = a.join('\n'); return; }
  if (d.mus) return musDo(d.mus);
  if (d.songadd) { t.disabled = true; const r = await act({ do: 'song_add', vid: d.songadd, first: !!d.first }); if (r.ok) { toast(d.first ? 'Playing it next' : 'Added'); S.found = null; S.sq = ''; if (MU) MU.tick(); await loadSongs(); draw(); } else t.disabled = false; return; }
  if (d.plist) { if (d.plist === 'rm' && !confirm('Remove this playlist from Yappi?')) return; await act({ do: 'plist_' + d.plist, id: d.id }); if (MU) MU.tick(); return loadSongs(); }
  if (d.song) { await act({ do: 'song_' + d.song }); return loadSongs(); }
  if (d.songrm) { await act({ do: 'song_remove', id: +d.songrm }); return loadSongs(); }
  if (d.copy) { try { await navigator.clipboard.writeText(d.copy); toast('Copied'); } catch (x) { toast('Copy it from the box'); } return; }
});
const confirmDel = () => confirm('Delete this command?');
document.addEventListener('input', e => {
  const t = e.target, c = S.cfg, d = t.dataset;
  if (!c) return;
  if (d.cmd) { c.commands[S.sel][d.cmd] = t.value; changed(false); const p = document.querySelector('.preview p'); if (p && d.cmd === 'reply') p.lastChild.textContent = ' ' + preview(t.value); return; }
  if (d.tm !== undefined) { c.timers[+d.tm][d.f] = t.value; return changed(false); }
  if (d.ctr !== undefined) { c.counters[+d.ctr][d.f] = t.value; return changed(false); }
  if (d.rng) { set(d.rng, +t.value); t.nextElementSibling.textContent = t.value + d.unit; return ovChanged(); }
  if (d.col) { ovSet(d.col, t.value); t.parentElement.classList.add('on'); t.closest('.sws').querySelectorAll('[role=radio]').forEach(b => b.setAttribute('aria-checked', 'false')); return ovChanged(); }
  if (d.ovm) { c.overlay.alerts.kinds[d.ovm].msg = t.value; return ovChanged(); }
  if (d.ovp) { set(d.ovp, t.type === 'number' ? Math.max(1, +t.value || 1) : t.value); return ovChanged(); }
  if (d.ovtilt !== undefined) { c.overlay.tiltify = t.value.trim(); clearTimeout(S.tl); S.tl = setTimeout(async () => { await save(); loadOv(); }, 1200); return ovChanged(); }
  if (d.ovhide !== undefined) { c.overlay.chat.hide = t.value; return ovChanged(); }
  if (d.ovg) { const n = d.ovg === 'title' ? t.value : Math.max(d.ovg === 'target' ? 1 : 0, +t.value || 0); c.overlay[GKEY()][d.ovg] = n; return ovChanged(); }
  if (d.th) { c.thanks[d.th].msg = t.value; return changed(false); }
  if (d.rw !== undefined) { c.rewards[+d.rw][d.f] = t.value; return changed(false); }
  if (d.welcome !== undefined) { c.welcome = { ...(c.welcome || {}), msg: t.value }; return changed(false); }
  if (t.id === 'vQ') { S.vQ = t.value; clearTimeout(S.vt); S.vt = setTimeout(loadViewers, 300); return; }
  if (d.golive) { c.golive[d.golive] = t.value.trim(); return changed(false); }
  if (t.id === 'logQ') { S.logQ = t.value; clearTimeout(S.lt); S.lt = setTimeout(loadLogs, 300); }
});
document.addEventListener('change', e => {
  const t = e.target, c = S.cfg, d = t.dataset;
  if (!c || !d.chk) return;
  if (d.chk === 'autoRegOn') c.autoReg = t.checked ? 200 : 0; else set(d.chk, t.checked);
  if (S.page === 'overlay') return ovChanged();
  changed();
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, c = S.cfg;
  if (f.dataset.addto) { const inp = f.querySelector('input'); const v = inp.value.trim(); if (!v) return; c[f.dataset.addto].push(v); inp.value = ''; return changed(); }
  if (f.dataset.title !== undefined) { const r = await act({ do: 'title', title: $('#sTitle').value.trim(), game: $('#sGame').value.trim() }, 'Stream info updated'); if (r.ok) refreshInfo(); return; }
  if (f.dataset.find !== undefined) { const q = $('#sq').value.trim(); if (!q) return; const r = await act({ do: 'song_find', q }); if (r.ok) { S.found = r.found; draw(); } return; }
  if (f.dataset.playlist !== undefined) { const r = await act({ do: 'plist_add', link: $('#pl').value.trim(), name: $('#pln').value.trim() }); if (r.ok) { toast(r.n + ' songs found'); S.pl = S.pln = ''; if (MU) MU.tick(); await loadSongs(); draw(); } return; }
  if (f.dataset.poll !== undefined) {
    const choices = $('#pC').value.split('\n').map(x => x.trim()).filter(Boolean);
    if (!$('#pT').value.trim() || choices.length < 2) return toast('Add a question and at least 2 answers');
    return act({ do: S.pollKind === 'prediction' ? 'prediction' : 'poll', title: $('#pT').value, choices, secs: 120 }, 'Started');
  }
});

boot();
})();
