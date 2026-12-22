// Yappi web dashboard (yappi.uk/dash). Plain JS, no build step.
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = { me: null, uid: '', info: null, cfg: null, page: 'home', sel: 0, fun: null, logs: [], logF: '', logQ: '', songs: null, cmdTab: 'yours' };

const PAGES = [
  ['home', 'Home', 'Status and setup'], ['commands', 'Commands', 'What the bot replies'], ['mod', 'Mod tools', 'Spam, logs, regulars'],
  ['fun', 'Fun', 'Giveaways, counters, polls'], ['auto', 'Timers & alerts', 'Auto messages, go-live'], ['songs', 'Song requests', 'Queue and limits'],
  ['page', 'Your page', 'What viewers see'],
];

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
    <span class="logo" style="width:64px;height:64px;border-radius:18px"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M3 13v2M21 13v2"/></svg></span>
    <h1 style="font-size:34px;line-height:1.1">Your chat bot, no download</h1>
    <p class="muted" style="line-height:1.55;margin:0">Commands, timers and spam filters that run 24/7. Mods can control the stream from their phone.</p>
    <a class="choice" href="/api/web/login?as=streamer"><b>I'm the streamer</b><span>Sign in with Twitch and Yappibot joins your chat.</span></a>
    <a class="choice" href="/api/web/login?as=mod"><b>I'm a mod</b><span>Sign in with Twitch and pick the channel you mod for.</span></a>
    <p class="tiny">Want AI chat, alerts and overlays? <a href="/download">Get the Windows app</a></p></div></div>`;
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
  $('#menu').innerHTML = PAGES.map(([k, l, s]) => `<a class="nav" href="#${k}"${k === S.page ? ' aria-current="page"' : ''}><span>${l}</span><small>${s}</small></a>`).join('');
  if (S.page === 'fun' && !S.fun) loadFun();
  if (S.page === 'mod' && !S.logs.length) loadLogs();
  if (S.page === 'songs' && !S.songs) loadSongs();
  draw();
  scrollTo(0, 0);
}
async function loadFun() { S.fun = await api('fun'); draw(); }
async function loadLogs() { const d = await api('logs?q=' + encodeURIComponent(S.logQ) + '&f=' + S.logF); S.logs = d.logs || []; draw(); }
async function loadSongs() { S.songs = await api('songs'); draw(); }
setInterval(() => { if (document.hidden) return; if (S.page === 'fun') loadFun(); if (S.page === 'songs') loadSongs(); }, 5000);
// keep Home's status fresh (live, app open or closed) without losing what someone is typing
async function refreshInfo() {
  if (document.hidden || !S.info || S.page !== 'home' || saveT && document.activeElement && document.activeElement.matches('input,textarea')) return;
  const d = await api('channel').catch(() => null);
  if (d && d.ok) { S.info = { ...d, cfg: S.info.cfg }; draw(); }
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
const head = (t, sub) => `<header><h1>${t}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</header>`;

// ---------------------------------------------------------------- pages
const FEATS = [
  ['Commands', '!discord, !socials and more', 'commands', 'cmdsOn'], ['Spam filters', 'Links, caps, symbols, banned words', 'mod', 'filters.on'],
  ['Regulars & !permit', 'Trusted viewers skip the filters', 'mod', 'permit'], ['Votekick', 'Chat votes to time out a troll', 'mod', 'votekick'],
  ['Giveaways', 'Viewers type !join, you pick a winner', 'fun', 'giveaway.on'], ['Counters', 'Deaths, wins, anything you count', 'fun', 'countersOn'],
  ['Quotes', 'Save funny moments with !quote', 'fun', 'builtins.quote'], ['Viewer queue', 'Viewers line up to play with you', 'fun', 'queue.on'],
  ['Chat thank-yous', 'Thanks follows, subs and raids in chat', 'auto', 'thanksOn'], ['Timers', 'Reminders that post on their own', 'auto', 'timersOn'],
  ['Go-live post', 'Tells your Discord when you go live', 'auto', 'golive.on'], ['Song requests', '!sr with a backup playlist', 'songs', 'songs.on'],
  ['Your page', 'yappi.uk/c/you for viewers', 'page', 'page.on'],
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
  const i = S.info, c = S.cfg;
  const resting = i.app, off = !c.on || c.paused;
  const dot = off ? 'grey' : resting ? 'amber' : '';
  const title = off ? (c.paused ? 'Bot is paused' : 'Bot is off') : resting ? 'The app has taken over' : 'Web bot is running';
  const text = off ? 'Nothing is replying in your chat right now.' : resting ? 'Yappi is open on your PC, so the app runs your chat. The web bot rests so nothing replies twice.' : 'Working in your chat 24/7, even with your PC off.';
  const steps = [true, !!i.bot && i.subsOk !== false, !!c.pack];
  const done = steps.filter(Boolean).length;
  return head(`Hey ${esc(S.me.login)}`, `twitch.tv/${esc(i.login)} · ${i.live ? 'Live now' : 'Offline'}${i.role === 'mod' ? ' · you\'re a mod here' : ''}`) +
  (done < 3 && owner() ? `<section class="card hi"><div class="head"><h2>Get set up in 1 minute</h2><span style="color:#c4b5fd;font-size:13px">${done} of 3 done</span></div>
    <div class="bar"><i style="width:${done / 3 * 100}%"></i></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
      <div class="item">✓ Signed in with Twitch</div>
      <div class="item">${steps[1] ? '✓ Yappibot joined your chat' : `Yappibot couldn't join yet <button class="btn soft r" data-do="resubscribe" style="min-height:34px;margin-left:auto">Try again</button>`}</div>
      <div class="item" style="flex-wrap:wrap">${steps[2] ? '✓ Starter pack picked' : 'Pick a starter pack'}</div>
    </div>
    <div class="field"><span class="lb">Starter packs switch on the right things for you. You can change anything later.</span>
    ${seg('pack', c.pack, [['chill', 'Chill', 'Music, relaxed filters'], ['gaming', 'Gaming', 'Counters, play with viewers'], ['chatting', 'Just chatting', 'Quotes, songs, giveaways']], 'Starter pack')}</div></section>` : '') +
  `<section class="grid" aria-label="Bot status">
    <div class="card"><div class="head"><span class="dot ${dot}"></span><b>${title}</b></div><p class="muted" style="margin:0;line-height:1.5">${text}</p>
      ${owner() ? `<div class="row" style="gap:8px"><button class="btn ghost" data-toggle="paused">${c.paused ? 'Resume bot' : 'Pause bot'}</button></div>` : ''}</div>
    <div class="card"><span class="lb">Last 24 hours</span><b style="font-size:18px">${i.stats.msgs} messages · ${i.stats.chatters} chatters</b>
      <span class="muted" style="font-size:13px">Spam stopped: <b style="color:#86efac">${i.stats.stopped}</b></span>
      <span class="tiny">Bot account: ${esc(i.bot || 'not set up yet')}</span></div>
    <div class="card"><span class="lb">Mods</span><span class="muted" style="font-size:13px;line-height:1.5">Every Twitch mod of your channel can sign in and help, on a computer or their phone.</span>
      <a href="/dash/mod.html?c=${i.uid}" style="font-weight:600;font-size:13px">Open mod controls (phone)</a></div>
  </section>
  <section class="field"><div class="head"><h2>Everything in one place</h2><span class="tiny">Flip a switch to turn it on. Tap the name to change it.</span></div>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px">
  ${FEATS.map(([n, t, pg, key]) => `<div class="feat"><div style="flex:1;min-width:0"><a href="#${pg}">${n}</a><span>${t}</span></div>${sw(get(key) !== false, key, 'Turn ' + n + ' on or off')}</div>`).join('')}
  <div class="feat"><div style="flex:1;min-width:0"><a href="#mod">Chat logs</a><span>Kept for 7 days, always on</span></div></div>
  </div></section>`;
}

function commands() {
  const c = S.cfg, list = c.commands;
  const cur = list[S.sel] || null;
  const built = [['!commands', 'Link to your Yappi page', 'commands'], ['!so name', 'Shoutout (mods)', 'so'], ['!quote', 'Random quote · mods & VIPs: !quote add ...', 'quote'],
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
    <section class="card"><div class="head"><h2>Chat logs</h2><label class="sr" for="logQ">Search chat logs</label>
      <input class="in r" id="logQ" placeholder="Search a name or word" value="${esc(S.logQ)}" style="width:220px"></div>
      <div class="tabs">${[['', 'Everything'], ['deleted', 'Deleted only'], ['mod', 'Time outs and bans'], ['flagged', 'Anything the bot did']].map(([k, l]) => `<button data-logf="${k}" aria-selected="${S.logF === k}">${l}</button>`).join('')}</div>
      <div>${S.logs.map(l => `<div class="log"><span class="tm">${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</span><span class="u">${esc(l.user)}</span>
        <span class="m"${l.tag.startsWith('Deleted') || l.tag.startsWith('Timed') ? ' style="text-decoration:line-through"' : ''}>${esc(l.msg)}</span><span class="tg">${esc(l.tag)}</span></div>`).join('') || '<p class="muted">Nothing yet. Messages show here once Yappibot is in your chat.</p>'}</div>
      <span class="tiny">Kept for 7 days.</span></section>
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
  return head('Timers & alerts', 'Messages the bot posts on its own.') + `<div class="grid">
  <section class="card"><div class="head"><h2>Timers</h2><button class="btn r" data-add="timer" style="min-height:36px">New timer</button></div>
    ${c.timers.map((t, i) => `<div class="item" style="flex-direction:column;align-items:stretch;gap:8px"><div class="head"><input class="in" style="flex:1;min-height:36px;font-weight:600" data-tm="${i}" data-f="name" value="${esc(t.name)}" aria-label="Timer name">
        ${sw(t.on !== false, 'timers.' + i + '.on', 'Turn ' + t.name + ' on or off')}<button class="btn link" data-rmtm="${i}" aria-label="Delete ${esc(t.name)}">✕</button></div>
      <textarea class="in" style="min-height:54px" data-tm="${i}" data-f="msg" aria-label="Message">${esc(t.msg)}</textarea>
      ${seg('timers.' + i + '.every', t.every, [[10, 'Every 10 min'], [20, '20 min'], [30, '30 min'], [60, '60 min']], 'How often')}</div>`).join('') || '<p class="muted">No timers yet.</p>'}
    <label class="chk"><input type="checkbox" data-chk="timerActive" ${c.timerActive ? 'checked' : ''}>Only post if chat has been active (5+ messages since the last one)</label></section>
  <div style="display:flex;flex-direction:column;gap:16px">
    <section class="card"><h2>Thank-yous in chat</h2>
      ${[['follow', 'Follow'], ['sub', 'Sub'], ['gift', 'Gift subs'], ['raid', 'Raid'], ['bits', 'Bits'], ['donation', 'Donation']].map(([k, n]) => `<div class="item" style="background:none;padding:8px 0;border-top:1px solid #241f33;border-radius:0">
        <b style="flex:none;width:70px;font-size:13px">${n}</b><input class="in" style="flex:1;min-height:36px" data-th="${k}" value="${esc(th[k].msg)}" aria-label="${n} message">${sw(th[k].on, 'thanks.' + k + '.on', 'Turn the ' + n + ' thank-you on or off')}</div>`).join('')}
      <span class="tiny">Lots of follows at once? The bot groups them into one message. Donations come from Ko-fi and Fourthwall (connect them in the Yappi app under Alerts → Donations), and say thanks even when your PC is off.</span>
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

function songs() {
  const c = S.cfg, s = c.songs, Q = S.songs;
  if (!Q) return head('Song requests') + '<p class="muted">Loading…</p>';
  const cur = Q.queue[0];
  return head('Song requests', 'Viewers type <code>!sr</code> with a song name or YouTube link.') + `<div class="row">
  <div style="flex:3 1 440px;min-width:0;display:flex;flex-direction:column;gap:16px">
    <section class="card hi"><div class="head"><div style="flex:1;min-width:180px"><span class="tiny" style="color:#c4b5fd;text-transform:uppercase;letter-spacing:.06em">Playing now</span>
      <div style="font-size:17px;font-weight:700;margin-top:4px">${cur ? esc(cur.title) : 'Nothing playing'}</div><div class="muted" style="font-size:13px">${cur ? 'asked by ' + esc(cur.by) : 'Chat can type !sr'}</div></div>
      <button class="btn soft" data-song="pause">${Q.paused ? 'Play' : 'Pause'}</button><button class="btn" data-song="skip">Skip</button></div>
      ${owner() ? `<div class="field"><span class="lb">Where the music plays</span><span class="tiny">Open this link in a browser tab you keep open, or add it to OBS as a browser source. When the Yappi app is open, the app plays songs instead (and keeps them out of your VODs).</span>
        <div class="row" style="gap:8px"><input class="in" readonly value="${esc(Q.player)}" style="flex:1" aria-label="Player link"><button class="btn soft" data-copy="${esc(Q.player)}">Copy</button><a class="btn ghost" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(Q.player)}" target="_blank" rel="noopener">Open</a></div></div>` : ''}</section>
    <section class="card"><div class="head"><h2>Up next</h2><span class="tiny">${Math.max(0, Q.queue.length - 1)} songs</span><button class="btn bad r" data-song="clear">Clear all</button></div>
      ${Q.queue.slice(1).map((x, i) => `<div class="item"><span class="tiny" style="width:18px">${i + 1}</span><div class="t"><b>${esc(x.title)}</b><span>${esc(x.by)}${x.secs ? ' · ' + Math.floor(x.secs / 60) + ':' + String(x.secs % 60).padStart(2, '0') : ''}</span></div>
        <button class="btn link" data-songrm="${x.id}" aria-label="Remove ${esc(x.title)}">Remove</button></div>`).join('') || '<p class="muted">Nothing queued.</p>'}</section>
  </div>
  <div style="flex:2 1 320px;min-width:0;display:flex;flex-direction:column;gap:16px">
    <section class="card"><h2>Rules</h2>
      <div class="field"><span class="lb">Longest song</span>${seg('songs.maxLen', s.maxLen, [[4, '4 min'], [6, '6 min'], [10, '10 min']], 'Longest song')}</div>
      <div class="field"><span class="lb">Songs per person in the queue</span>${seg('songs.perUser', s.perUser, [[1, '1'], [2, '2'], [3, '3']], 'Songs per person')}</div>
      <div class="field"><span class="lb">Queue size</span>${seg('songs.max', s.max, [[10, '10'], [20, '20'], [50, '50']], 'Queue size')}</div>
      <label class="chk"><input type="checkbox" data-chk="songs.badwords" ${s.badwords ? 'checked' : ''}>Skip songs with bad words in the title</label>
      <label class="chk"><input type="checkbox" data-chk="songs.voteskip" ${s.voteskip ? 'checked' : ''}>Chat can vote to skip (!voteskip, 3 votes)</label></section>
    <section class="card"><h2>Backup playlist</h2><p class="muted" style="margin:0;font-size:13px">Plays when nobody has asked for a song.</p>
      <form data-playlist class="field"><label class="lb" for="pl">YouTube playlist link</label><input class="in" id="pl" value="${esc(s.backup || '')}" placeholder="https://youtube.com/playlist?list=..."><button class="btn soft">Load playlist</button></form>
      ${(s.backupIds || []).length ? `<span class="tiny" style="color:#86efac">${s.backupIds.length} songs found</span>` : ''}</section>
  </div></div>`;
}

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
  m.innerHTML = ({ home, commands, mod, fun, auto, songs, page: pageView })[S.page]();
  if (keep && document.getElementById(keep)) { const el = document.getElementById(keep); el.focus(); if (el.setSelectionRange && el.value !== undefined) { const n = el.value.length; try { el.setSelectionRange(n, n); } catch (e) {} } }
}

// ---------------------------------------------------------------- clicks and typing
document.addEventListener('click', async e => {
  const t = e.target.closest('button,a');
  if (!t || !S.cfg) return;
  const c = S.cfg, d = t.dataset;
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
  if (d.th) { c.thanks[d.th].msg = t.value; return changed(false); }
  if (d.golive) { c.golive[d.golive] = t.value.trim(); return changed(false); }
  if (t.id === 'logQ') { S.logQ = t.value; clearTimeout(S.lt); S.lt = setTimeout(loadLogs, 300); }
});
document.addEventListener('change', e => {
  const t = e.target, c = S.cfg, d = t.dataset;
  if (!c || !d.chk) return;
  if (d.chk === 'autoRegOn') c.autoReg = t.checked ? 200 : 0; else set(d.chk, t.checked);
  changed();
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, c = S.cfg;
  if (f.dataset.addto) { const inp = f.querySelector('input'); const v = inp.value.trim(); if (!v) return; c[f.dataset.addto].push(v); inp.value = ''; return changed(); }
  if (f.dataset.playlist !== undefined) { const r = await act({ do: 'playlist', link: $('#pl').value.trim() }); if (r.ok) { toast(r.n + ' songs found'); load(); } return; }
  if (f.dataset.poll !== undefined) {
    const choices = $('#pC').value.split('\n').map(x => x.trim()).filter(Boolean);
    if (!$('#pT').value.trim() || choices.length < 2) return toast('Add a question and at least 2 answers');
    return act({ do: S.pollKind === 'prediction' ? 'prediction' : 'poll', title: $('#pT').value, choices, secs: 120 }, 'Started');
  }
});

boot();
})();
