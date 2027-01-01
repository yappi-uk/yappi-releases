// how solid a piece's background is (v0.4.2): 100 = as its look has it, 0 = only the words. Works with every look: it reads the colours the
// look ends up with and makes them more see-through, in a stylesheet of its own so nothing else on the page is touched
window.YPFade=(function(){
  var all={};
  function col(v,p){ return String(v).replace(/rgba?\(([^)]+)\)|color\(srgb ([^)]+)\)/g,function(m,a,b){
    if(a){ var n=a.split(/[\s,\/]+/).filter(Boolean); return 'rgba('+n[0]+','+n[1]+','+n[2]+','+(+(n[3]===undefined?1:parseFloat(n[3])*(/%/.test(n[3])?.01:1))*p).toFixed(3)+')'; }
    var c=b.split('/'); return 'color(srgb '+c[0].trim()+' / '+(+(c[1]===undefined?1:parseFloat(c[1]))*p).toFixed(3)+')'; }); }
  return function(sels,pct){
    pct=pct===undefined||pct===null?100:Math.max(0,Math.min(100,+pct)); var p=pct/100, h=document.documentElement;
    sels.forEach(function(sel){
      var s=all[sel]; if(pct>=100||h.classList.contains('own-art')){ if(s&&s.key){ s.key=''; s.el.textContent=''; } return; }
      var el=document.querySelector(sel); if(!s){ s=all[sel]={key:'',at:0,el:document.createElement('style')}; document.head.appendChild(s.el); }
      if(!el){ return; }
      var key=[pct,el.className,h.dataset.look,h.dataset.own,h.style.cssText,el.getAttribute('style')].join('|');
      if(key===s.key&&Date.now()-s.at<5000) return; s.key=key; s.at=Date.now();
      s.el.textContent=''; var c=getComputedStyle(el), o='';
      var R=function(q,b){ return 'html:root '+q+'{'+b+'}'; }, x=':not(#_1):not(#_2)';
      o='background-color:'+col(c.backgroundColor,p)+'!important;';
      if(c.backgroundImage!=='none'&&c.backgroundImage.indexOf('url(')<0) o+='background-image:'+col(c.backgroundImage,p)+'!important;';
      if(c.boxShadow!=='none') o+='box-shadow:'+col(c.boxShadow,p)+'!important;';
      ['Top','Right','Bottom','Left'].forEach(function(k){ if(parseFloat(c['border'+k+'Width'])) o+='border-'+k.toLowerCase()+'-color:'+col(c['border'+k+'Color'],p)+'!important;'; });
      if(p<.5&&c.backdropFilter&&c.backdropFilter!=='none') o+='backdrop-filter:none!important;';
      if(p<.7) o+='text-shadow:0 .2vh .8vh rgba(0,0,0,.9),0 0 .3vh rgba(0,0,0,.8);';
      var t=R(sel+x,o);
      ['::before','::after'].forEach(function(q){ var f=getComputedStyle(el,q); if(f.content!=='none'&&f.content!=='normal') t+=R(sel+x+q,'opacity:'+(parseFloat(f.opacity)*p).toFixed(3)+'!important;animation:none!important'); });
      s.el.textContent=t;
    });
  };
})();

(() => {
const V = 4;                                   // the server says when there's a newer page, and the overlay reloads itself (OBS keeps old ones)
const Q = new URLSearchParams(location.search), C = Q.get('c') || '', K = Q.get('k') || '', PREVIEW = Q.has('preview');
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COLORS = { follow: ['#8B5CF6', '#C084FC'], sub: ['#FF5CAA', '#A855F7'], resub: ['#FF5CAA', '#A855F7'], gift: ['#FFB020', '#FF5CAA'],
  bits: ['#22D3EE', '#8B5CF6'], raid: ['#FF7A45', '#FF5CAA'], donation: ['#FF5CAA', '#FFB020'] };
const ICON = { follow: '💜', sub: '⭐', resub: '⭐', gift: '🎁', bits: '💎', raid: '🚀', donation: '💝' };
const LABEL = { follow: 'New follower', sub: 'New sub', resub: 'Resub', gift: 'Gift subs', bits: 'Cheer', raid: 'Raid', donation: 'Donation' };
const GK = ['goal', 'goal2', 'goal3'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let cfg = null, after = -1, busy = false, hidden = false, quietUntil = 0;
const q = [];

function chime(kind, vol) {
  try {
    const X = chime.c || (chime.c = new (window.AudioContext || window.webkitAudioContext)()); if (X.state === 'suspended') X.resume();
    const N = { follow: [659, 880], sub: [523, 659, 784, 1047], resub: [523, 659, 784, 1047], gift: [784, 988, 1175, 1568],
      bits: [880, 1175, 1568, 1760], raid: [392, 523, 659, 784, 1047], donation: [659, 831, 988, 1319] }[kind] || [659, 880];
    const out = X.createGain(); out.gain.value = Math.max(0, Math.min(1, vol / 100)) * .32; out.connect(X.destination);
    N.forEach((f, i) => { const t = X.currentTime + i * .11, o = X.createOscillator(), o2 = X.createOscillator(), g = X.createGain();
      o.type = 'triangle'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .9);
      o.connect(g); o2.connect(g); g.connect(out); o.start(t); o2.start(t); o.stop(t + 1); o2.stop(t + 1); });
  } catch (e) {}
}
function words(tpl, a) {       // the streamer's words, with the name in colour
  const m = { name: `<span class="nm">${esc(a.name)}</span>`, amount: esc(a.amount), viewers: esc(a.amount), months: esc(a.amount) };
  return esc(tpl).replace(/\{(name|amount|viewers|months)\}/g, (x, k) => m[k]);
}
const FILE = f => '/api/web/file/' + f;
const extraPieces = () => (cfg && cfg.extras || []).filter(x => x.on);
function ex(e, c) {       // text colour, text size and corners they picked for a piece
  const S = e.style; c.tx ? S.setProperty('--tx', c.tx) : S.removeProperty('--tx'); S.setProperty('--ts', (c.ts || 100) / 100);
  e.classList.toggle('rd', c.rd >= 0); if (c.rd >= 0) S.setProperty('--rd', c.rd / 10 + 'vh');
}
function look(a) {        // this alert's words, picture and sound: a bigger alert wins over the normal one when it's big enough
  const A = cfg.alerts, k = A.kinds[a.kind] || {}, n = parseFloat(String(a.amount == null ? '' : a.amount).replace(/[^\d.]/g, '')) || 0;
  const b = (A.bigs || []).filter(x => x.on && x.kind === a.kind && n >= x.min).sort((x, y) => y.min - x.min)[0];
  return { msg: (b && b.msg) || k.msg || '{name}', pic: (b && b.pic) || k.pic || '', snd: (b && b.snd) || k.snd || '', big: !!b, conf: !!(b && b.conf) };
}
function alertHtml(a, L) {
  const A = cfg.alerts;
  const pic = L.pic ? `<div class="pic"><img src="${esc(FILE(L.pic))}" alt=""></div>` : `<div class="av"><div class="ic">${ICON[a.kind] || '💜'}</div></div>`;
  return `<div class="card"${A.rd >= 0 ? ` style="border-radius:${A.rd / 10}vh"` : ''}>${pic}<div class="tx"><span class="chip">${LABEL[a.kind] || ''}</span>
    <div class="hl">${words(L.msg, a)}</div>${a.msg ? `<div class="msg">${esc(a.msg)}</div>` : ''}</div><div class="bar"></div></div>`;
}
const alertCls = L => { const A = cfg.alerts; return `al ${esc(A.look)}${A.in ? ' i-' + A.in : ''}${A.out ? ' o-' + A.out : ''} art-${L.pic ? A.art : 'side'}${L.big ? ' big' : ''}`; };
function alertVars(el) { const A = cfg.alerts; ex(el, { ...A, rd: -1 }); el.style.setProperty('--art', A.artSize / 100); }
let playingSnd = null;
function sound(a, L, vol) {
  if (playingSnd) { playingSnd.pause(); playingSnd = null; }
  if (!L.snd) return chime(a.kind, vol);
  const s = playingSnd = new Audio(FILE(L.snd)); s.volume = Math.max(0, Math.min(1, vol / 100)); s.play().catch(() => {});
}
function confetti() {
  const C = [...Array(70)].map((_, i) => `<i style="left:${Math.random() * 100}%;background:hsl(${i * 47 % 360},90%,62%);animation-delay:${(Math.random() * .9).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.8).toFixed(2)}s;--r:${Math.round(Math.random() * 900 - 450)}deg;--x:${Math.round(Math.random() * 16 - 8)}vw"></i>`).join('');
  const d = document.createElement('div'); d.id = 'conf'; d.innerHTML = C; document.body.appendChild(d); setTimeout(() => d.remove(), 5200);
}
const warm = new Set();       // fetched ahead, so a picture or sound is there the moment an alert needs it
function preload() {
  const A = cfg.alerts;
  for (const x of [...Object.values(A.kinds), ...(A.bigs || [])]) for (const f of [x.pic, x.snd]) if (f && !warm.has(f)) { warm.add(f); fetch(FILE(f)).catch(() => warm.delete(f)); }
}
async function next() {
  if (busy || !q.length || hidden) return;
  busy = true;
  const a = q.shift(), A = cfg.alerts, st = $('#stage'), own = A.color;
  const [c1, c2] = own ? [own, own] : COLORS[a.kind] || COLORS.follow;
  document.documentElement.style.setProperty('--c', c1); document.documentElement.style.setProperty('--c2', c2);
  const secs = Math.max(3, Math.min(15, +A.secs || 6)); document.documentElement.style.setProperty('--dur', secs + 's');
  stageAt();
  const L = look(a);
  st.innerHTML = `<div class="${alertCls(L)}">${alertHtml(a, L)}</div>`;
  const el = st.firstElementChild; alertVars(el);
  if (L.pic) await Promise.race([el.querySelector('.pic img').decode().catch(() => {}), sleep(1500)]);       // not half a picture
  fade(); mark();
  void el.offsetWidth; el.classList.add('on');
  if (!a.quiet && +A.vol > 0) sound(a, L, +A.vol);
  if (L.conf) confetti();
  await sleep(secs * 1000);
  el.classList.remove('on'); el.style.opacity = 1; void el.offsetWidth; el.style.opacity = ''; el.classList.add('out');
  await sleep(480);
  st.innerHTML = ''; busy = false; await sleep(250); if (q.length) next(); else rest();
}
function stageAt() {       // where alerts pop up
  const st = $('#stage'), A = cfg.alerts;
  const under = !A.at && GK.some(k => { const c = cfg[k]; return c.on && lastGoals[k] && !c.at && (c.pos[0] === 't' && A.pos === 'top' || c.pos[0] === 'b' && A.pos === 'bottom'); });      // make room for the goal bar
  st.className = A.pos + (A.look === 'slide' ? ' slide' : '') + (under ? ' room' : '') + (A.at ? ' free' : '');
  if (A.at) return free(st, A.at);
  st.removeAttribute('style');
  if (under) st.style.setProperty('--room', Math.max(0, ...GK.map(k => { const c = cfg[k], r = $('#' + k).getBoundingClientRect(); return !r.height || c.at || c.pos[0] !== A.pos[0] ? 0 : (A.pos === 'top' ? r.bottom : innerHeight - r.top) / innerHeight * 100; })) + 4 + 'vh');
}
function rest() {          // the dashboard's preview: an alert that stands still, so there's something to drag
  if (!PREVIEW || busy || !cfg) return;
  const A = cfg.alerts, st = $('#stage'), [c1, c2] = A.color ? [A.color, A.color] : COLORS.follow;
  if (!A.on) { st.innerHTML = ''; return mark(); }
  document.documentElement.style.setProperty('--c', c1); document.documentElement.style.setProperty('--c2', c2);
  const a = { kind: 'follow', name: 'PixelPanda' }, L = look(a), h = `<div class="${alertCls(L)} still">${alertHtml(a, L)}</div>`;
  if (st._h !== h || !st.firstElementChild) { st._h = h; st.innerHTML = h; const i = st.querySelector('.pic img'); if (i) i.onload = mark; }
  alertVars(st.firstElementChild);
  stageAt(); fade(); mark();
}
function fade() {
  try { YPFade(['#stage .card'], cfg.alerts.solid); for (const k of GK) YPFade(['#' + k, `#${k}.chunky .bar`], cfg[k].solid); YPFade(['#song'], cfg.song.solid); YPFade(['#ev', '#ev.compact .e'], cfg.events.solid); } catch (e) {}
}
function goals(d) { lastGoals = d || {}; for (const k of GK) goal(k, lastGoals[k]); }
function goal(k, g) {
  const G = $('#' + k), c = cfg[k];
  if (!c.on || !g || hidden) { G.className = ''; return; }
  const pct = Math.max(0, Math.min(100, g.have / Math.max(1, g.target) * 100));
  G.className = `on ${c.look} p-${c.pos}${pct >= 100 ? ' hit' : ''}`;
  if (c.color) G.style.setProperty('--gc', c.color); else G.style.removeProperty('--gc');
  ex(G, c);
  G.querySelector('.gt').textContent = c.title || g.name; G.querySelector('.gn').textContent = `${g.haveText} / ${g.targetText}`;
  G.querySelector('.gb').style.width = pct + '%';
}
let lastGoals = {};

// ---- now playing
let songKey = '';
function song(s) {
  const E = $('#song'), c = cfg.song;
  if (PREVIEW) s = { vid: '', title: 'Midnight Drive', by: 'pixelmia' };
  if (!c.on || hidden || !s) { E.className = ''; songKey = ''; return; }
  const k = s.vid + s.title, fresh = k !== songKey && !PREVIEW;
  E.className = `on so-${c.look}${c.cover ? '' : ' nocover'}${fresh ? ' new' : E.classList.contains('new') ? ' new' : ''}`;
  if (c.color) E.style.setProperty('--acc', c.color); else E.style.removeProperty('--acc');
  ex(E, c);
  $('#st').textContent = s.title; $('#sb').textContent = c.by && s.by ? 'asked by ' + s.by : ''; $('#sb').hidden = !(c.by && s.by);
  if (k !== songKey) { songKey = k; if (/^[\w-]{11}$/.test(s.vid)) $('#sc').src = `https://i.ytimg.com/vi/${s.vid}/mqdefault.jpg`; else $('#sc').src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; }
}

// ---- the last follows, subs, bits, raids and donations
let evKey = '', evTop = 0;
const EVS = [['PixelPanda', 'followed'], ['moonbyte', 'cheered 100 bits'], ['StarlitSam', 'subscribed'], ['NiceTryCal', 'raided with 42'], ['pixelmia', 'gifted 5 subs'], ['kaizo_kev', 'resubscribed'], ['PixelPanda', 'donated £5'], ['StarlitSam', 'followed']];
function events(list) {
  const E = $('#ev'), c = cfg.events;
  if (PREVIEW) list = EVS.slice(0, c.max).map(([name, text], i) => ({ at: 100 - i, name, text }));
  if (!c.on || hidden || !list || !list.length) { E.className = ''; return; }
  E.className = `on ${c.look}${side(c)[1] === 'r' ? ' r' : ''}`;
  if (c.color) E.style.setProperty('--acc', c.color); else E.style.removeProperty('--acc');
  ex(E, c);
  const k = JSON.stringify(list);
  if (k !== evKey) { evKey = k; $('#evl').innerHTML = list.map(e => `<div class="e${e.at > evTop ? ' new' : ''}"><i></i><b>${esc(e.name)}</b><span>${esc(e.text)}</span></div>`).join(''); evTop = list[0].at; }
}

// ---- chat on screen: read straight from Twitch, without signing in, so it costs Yappi nothing
const BOTS = ['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'botrixoficial', 'sery_bot', 'soundalerts'];
let ws = null, chan = '', heard = 0, tries = 0, emotes = {}, emoteAt = 0, again = 0;
const waiting = new Map();       // a moment's wait before a message shows, so what a filter removes never gets on stream
const okColor = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '');
function nameColor(l) {
  if (cfg.chat.names === 'one') return cfg.chat.color || '#A78BFA';
  const c = okColor(l.color);
  if (c) { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return .3 * r + .59 * g + .11 * b < 90 ? `color-mix(in srgb,${c} 40%,#fff)` : c; }       // dark names are hard to read on a game
  let h = 0; for (const x of l.login) h = (h * 31 + x.charCodeAt(0)) % 360; return `hsl(${h},75%,68%)`;
}
function parts(text, tag) {      // words and emote pictures
  const ch = [...text], spots = []; let out = '', pos = 0;
  for (const g of String(tag || '').split('/')) { const [id, r] = g.split(':'); if (r && /^[\w]+$/.test(id)) for (const x of r.split(',')) { const [a, b] = x.split('-').map(Number); if (b >= a) spots.push([a, b, id]); } }
  const plain = t => t.split(' ').map(w => Object.hasOwn(emotes, w) ? `<img src="${esc(emotes[w])}" alt="${esc(w)}">` : esc(w)).join(' ');
  for (const [a, b, id] of spots.sort((x, y) => x[0] - y[0])) {
    if (a < pos || b >= ch.length) continue;
    out += plain(ch.slice(pos, a).join('')) + `<img src="https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0" alt="${esc(ch.slice(a, b + 1).join(''))}">`; pos = b + 1;
  }
  return out + plain(ch.slice(pos).join(''));
}
function gone(d) {
  if (d.classList.contains('gone')) return;
  d.classList.add('gone');
  setTimeout(() => { d.style.maxHeight = d.offsetHeight + 'px'; void d.offsetHeight; d.classList.add('shut'); }, 400);
  setTimeout(() => d.remove(), 760);
}
function trim() {
  const B = $('#chat'), live = [...B.querySelectorAll('.m:not(.gone)')], room = innerHeight * .56; let used = 0, keep = 0;
  for (let i = live.length - 1; i >= 0 && keep < cfg.chat.max; i--) { used += live[i].offsetHeight + innerHeight * .007; if (used > room && keep) break; keep++; }
  live.slice(0, live.length - keep).forEach(gone);
}
function line(l) {
  const c = cfg.chat, d = document.createElement('div');
  d.className = 'm'; d.dataset.id = l.id; d.dataset.login = l.login; d.style.setProperty('--nc', nameColor(l));
  d.innerHTML = (c.badges ? l.badges.map(b => `<span class="bd ${b}"></span>`).join('') : '') + `<span class="n">${esc(l.name)}</span>${parts(l.text, l.emotes)}`;
  $('#chat').appendChild(d); trim();
  if (!PREVIEW && c.fade > 0) setTimeout(() => gone(d), Math.max(5, c.fade) * 1000);
}
function heardLine(raw) {
  if (raw.startsWith('PING')) return ws.send('PONG' + raw.slice(4));
  const m = /^(?:@(\S+) )?(?::(\S+) )?(\S+)(?: (#\S+|\S+))?(?: :([\s\S]*))?$/.exec(raw); if (!m) return;
  const cmd = m[3], text = m[5] || '', T = {};
  for (const x of (m[1] || '').split(';')) { const i = x.indexOf('='); if (i > 0) T[x.slice(0, i)] = x.slice(i + 1).replace(/\\s/g, ' ').replace(/\\:/g, ';'); }
  if (cmd === 'RECONNECT') return ws.close();
  if (cmd === 'ROOMSTATE' && T['room-id']) return loadEmotes(T['room-id']);
  if (cmd === 'CLEARMSG') return drop(l => l.id === T['target-msg-id']);
  if (cmd === 'CLEARCHAT') return drop(l => !text || l.login === text.toLowerCase());
  if (cmd !== 'PRIVMSG') return;
  const c = cfg.chat, login = String(m[2] || '').split('!')[0].toLowerCase(), said = text.replace(/^\x01ACTION (.*)\x01$/, '$1');
  if (BOTS.includes(login) || c.hide.toLowerCase().split(/[\s,]+/).includes(login) || (login === 'yappibot' ? !c.bot : c.cmds && said.startsWith('!'))) return;
  const l = { id: T.id || String(Math.random()), login, name: T['display-name'] || login, color: T.color, emotes: said === text ? T.emotes : '', text: said.slice(0, 500),
    badges: (T.badges || '').split(',').map(b => b.split('/')[0]).filter(b => ['broadcaster', 'moderator', 'vip', 'subscriber'].includes(b)) };
  waiting.set(l.id, l); setTimeout(() => { if (waiting.delete(l.id) && cfg.chat.on && !hidden) line(l); }, 1200);
}
function drop(is) {      // deleted, timed out or cleared: off the screen too
  for (const [id, l] of waiting) if (is(l)) waiting.delete(id);
  document.querySelectorAll('#chat .m').forEach(d => { if (is({ id: d.dataset.id, login: d.dataset.login })) gone(d); });
}
async function loadEmotes(id) {      // 7TV, BTTV and FFZ. Any that don't answer are left out
  if (!/^\d+$/.test(id) || Date.now() - emoteAt < 600000) return; emoteAt = Date.now();
  const m = {}, J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null), put = (n, u) => { if (n && /^https:\/\//.test(u || '')) m[n] = u; };
  const ffz = d => Object.values((d && d.sets) || {}).forEach(s => (s.emoticons || []).forEach(e => { const u = e.urls && (e.urls[2] || e.urls[1]); put(e.name, u && u.startsWith('//') ? 'https:' + u : u); }));
  const bttv = l => (l || []).forEach(e => put(e.code, `https://cdn.betterttv.net/emote/${encodeURIComponent(e.id)}/2x`));
  const seven = s => ((s && s.emotes) || []).forEach(e => { const h = e.data && e.data.host; if (h && h.url) put(e.name, 'https:' + h.url + '/2x.webp'); });
  const [a, b, c, d, e, f] = await Promise.all([J('https://api.frankerfacez.com/v1/set/global'), J('https://api.frankerfacez.com/v1/room/id/' + id), J('https://api.betterttv.net/3/cached/emotes/global'),
    J('https://api.betterttv.net/3/cached/users/twitch/' + id), J('https://7tv.io/v3/emote-sets/global'), J('https://7tv.io/v3/users/twitch/' + id)]);
  try { ffz(a); ffz(b); bttv(c); if (d) { bttv(d.sharedEmotes); bttv(d.channelEmotes); } seven(e); seven(f && f.emote_set); } catch (x) {}
  emotes = m;
}
function connect() {
  if (ws || !chan) return;
  const w = ws = new WebSocket(IRC); heard = Date.now();
  w.onopen = () => { w.send('CAP REQ :twitch.tv/tags twitch.tv/commands'); w.send('NICK justinfan' + (10000 + Math.floor(Math.random() * 80000))); w.send('JOIN #' + chan); };
  w.onmessage = e => { heard = Date.now(); tries = 0; for (const r of String(e.data).split('\r\n')) if (r) try { heardLine(r); } catch (x) {} };
  w.onclose = () => { if (ws !== w) return; ws = null; if (chan) { clearTimeout(again); again = setTimeout(connect, Math.min(60, 2 * 2 ** tries++) * 1000); } };
}
const IRC = 'wss://irc-ws.chat.twitch.tv:443';
setInterval(() => { if (ws && Date.now() - heard > 420000) { const w = ws; ws = null; try { w.close(); } catch (e) {} connect(); } }, 30000);       // Twitch says hello every 5 minutes: silence means the line is dead
let chatKey = '';
function chat(login) {
  const B = $('#chat'), c = cfg.chat, on = c.on && !hidden, want = on && !PREVIEW && /^\w+$/.test(login || '') ? login.toLowerCase() : '';
  if (want !== chan) { chan = want; clearTimeout(again); const w = ws; ws = null; if (w) w.close(); waiting.clear(); emoteAt = 0; if (chan) connect(); }
  if (!on) { B.className = ''; B.innerHTML = ''; chatKey = ''; return; }
  B.className = `on ${c.look}${side(c)[0] === 'b' ? ' b' : ''}${side(c)[1] === 'r' ? ' r' : ''}`;
  B.style.width = c.width + 'vw'; B.style.setProperty('--sz', c.size / 100); B.style.setProperty('--bgo', c.solid / 100); ex(B, c);
  const k = JSON.stringify({ ...c, at: 0 });
  if (PREVIEW && k !== chatKey) { B.innerHTML = ''; [['pixelmia', 'hey everyone!', '#FF7AB8', ['subscriber']], ['NiceTryCal', 'that was so close', '#5AD1FF', []], ['kaizo_kev', 'one more game?', '#8BE28B', ['moderator']], ['moonbyte', 'yes please!', '#FFC857', ['vip']]]
    .forEach(([name, text, color, badges], i) => line({ id: 'p' + i, login: name, name, text, color, badges, emotes: '' })); }
  chatKey = k;
}
// ---- their own pictures, text and webcam frames
let exKey = '';
function extras() {
  const X = $('#extras'), l = hidden ? [] : extraPieces(), k = JSON.stringify(l.map(x => ({ ...x, at: 0 })));
  if (k === exKey) return; exKey = k;
  X.innerHTML = l.map(x => {
    const c = x.color || '#FFFFFF', rd = `border-radius:${x.type === 'frame' && x.shape === 'circle' ? '50%' : x.rd / 10 + 'vh'};`;
    const inner = x.type === 'img' ? (x.file ? `<img src="${esc(FILE(x.file))}" alt="" draggable="false" style="${rd}">` : PREVIEW ? '<div class="noimg">Pick a picture</div>' : '')
      : x.type === 'frame' ? `<div class="fr ${esc(x.look)}" style="${rd}--fc:${esc(x.color || '#A78BFA')};aspect-ratio:${x.shape === 'circle' ? '1' : x.shape.replace(':', '/')}"></div>`
      : `<div class="xt" style="${rd}color:${esc(c)};${x.font ? `font-family:'${esc(x.font)}';` : ''}background:rgba(12,11,18,${x.solid / 100})${x.solid ? '' : ';padding:0;text-shadow:0 .2vh .8vh rgba(0,0,0,.85)'}">${esc(x.text || (PREVIEW ? 'Your text' : ''))}</div>`;
    return `<div class="x x-${esc(x.type)}${x.front ? ' front' : ''}" data-x="${esc(x.id)}"><div class="${x.anim ? 'an-' + esc(x.anim) : ''}">${inner}</div></div>`; }).join('');
  X.querySelectorAll('img').forEach(i => { i.onload = mark; });
}
const side = c => (c.at ? c.at.a : c.pos);
const PIECES = [...GK, 'song', 'events', 'chat'], EL = { events: '#ev', alerts: '#stage .al' }, elOf = k => (k.startsWith('x:') ? document.querySelector(`[data-x="${k.slice(2)}"]`) : $(EL[k] || '#' + k));
const cfgOf = k => (k.startsWith('x:') ? cfg.extras.find(x => x.id === k.slice(2)) : cfg[k]);
function free(e, at) {       // a piece they dragged: one point of it stays where they put it, and it grows away from there
  const tx = { l: 0, c: -50, r: -100 }[at.a[1]], ty = { t: 0, m: -50, b: -100 }[at.a[0]];
  Object.assign(e.style, { left: at.x + '%', top: at.y + '%', right: 'auto', bottom: 'auto', transformOrigin: `${-tx}% ${-ty}%`, transform: `translate(${tx}%,${ty}%) scale(${at.s / 100})` });
}
function place() {      // pieces in the same corner stack up instead of covering each other
  const used = {};
  for (const x of extraPieces()) { const e = elOf('x:' + x.id); if (e) free(e, x.at); }
  for (const k of PIECES) {
    const e = elOf(k), c = cfg[k]; if (!e.classList.contains('on')) continue;
    e.classList.toggle('free', !!c.at);
    if (c.at) { free(e, c.at); continue; }
    const wide = e.offsetWidth > innerWidth * .25, mid = c.pos[0] + 'c', off = 2.5 + (used[c.pos] || (wide && used[mid]) || 0), h = c.pos[1];
    Object.assign(e.style, { left: h === 'l' ? '2vw' : h === 'c' ? '50%' : 'auto', right: h === 'r' ? '2vw' : 'auto', top: 'auto', bottom: 'auto', transformOrigin: '', transform: h === 'c' ? 'translateX(-50%)' : '' });
    e.style[c.pos[0] === 't' ? 'top' : 'bottom'] = off + 'vh';
    used[c.pos] = off - 2.5 + e.offsetHeight / innerHeight * 100 + 1.6;
  }
}
function font() { const R = document.documentElement.style; if (cfg.font) R.setProperty('--font', `'${cfg.font}'`); else R.removeProperty('--font'); }
function pieces(d) { font(); extras(); preload(); goals(d); song(d.song); events(d.events); chat(d.login); place(); fade(); mark(); }

// ---- the preview on the dashboard: drag a piece to move it, pull its dot to resize it
let sel = '', drag = null;
function mark() {      // the frame around the chosen piece
  const S = $('#sel'); if (!S) return;
  const e = sel && elOf(sel), on = e && cfgOf(sel) && (sel === 'alerts' || sel.startsWith('x:') || e.classList.contains('on'));
  S.className = on ? 'on' : ''; if (!on) return;
  const r = e.getBoundingClientRect(), a = (cfgOf(sel).at || { a: 'tl' }).a, d = S.firstElementChild;
  Object.assign(S.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px' });
  Object.assign(d.style, { left: a[1] === 'r' ? '-9px' : 'auto', right: a[1] === 'r' ? 'auto' : '-9px', top: a[0] === 'b' ? '-9px' : 'auto', bottom: a[0] === 'b' ? 'auto' : '-9px' });
}
function atFrom(k, l, t, w, h, s, W = innerWidth, H = innerHeight) {      // the nearest side stays put, so a piece at the right edge grows to the left
  const cx = l + w / 2, cy = t + h / 2, grows = k === 'chat' || k === 'events';
  const x = cx < W * .36 ? 'l' : cx > W * .64 ? 'r' : 'c', y = grows ? (cy < H / 2 ? 't' : 'b') : cy < H * .36 ? 't' : cy > H * .64 ? 'b' : 'm';
  const r2 = n => Math.round(n * 100) / 100, in100 = n => r2(Math.max(0, Math.min(100, n)));
  return { x: in100((x === 'l' ? l : x === 'r' ? l + w : cx) / W * 100), y: in100((y === 't' ? t : y === 'b' ? t + h : cy) / H * 100), s: Math.round(s), a: y + x };
}
function show(k) { if (k === 'alerts') stageAt(); else if (k.startsWith('x:')) place(); else { events(); chat(); place(); } mark(); }
const tell = m => parent.postMessage({ ov: 1, ...m }, location.origin);
function editor() {
  document.documentElement.classList.add('edit');
  document.body.insertAdjacentHTML('beforeend', '<div class="gl x"></div><div class="gl y"></div><div id="sel"><i></i></div>');
  const gx = $('.gl.x'), gy = $('.gl.y');
  addEventListener('pointerdown', e => {
    if (!cfg || e.button) return;
    const dot = e.target.closest('#sel i'), own = e.target.closest('[data-x]'), top = sel && elOf(sel), over = top && document.elementsFromPoint(e.clientX, e.clientY).some(n => top.contains(n)), k = dot || over ? sel : own ? 'x:' + own.dataset.x : ['alerts', ...PIECES].find(n => { const el = elOf(n); return el && el.contains(e.target); });
    if (!k) { sel = ''; return mark(); }
    e.preventDefault(); if (sel !== k) { sel = k; tell({ pick: k }); } mark();
    const r = elOf(k).getBoundingClientRect(), C = cfgOf(k), s = C.at ? C.at.s : 100;
    drag = { k, r, s, x: e.clientX, y: e.clientY, size: !!dot, moved: false, at: C.at || atFrom(k, r.left, r.top, r.width, r.height, 100) };
    try { document.documentElement.setPointerCapture(e.pointerId); } catch (x) {}
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const { k, r, s } = drag, dx = e.clientX - drag.x, dy = e.clientY - drag.y, W = innerWidth, H = innerHeight;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true; document.documentElement.classList.add('moving');
    if (drag.size) {
      const a = drag.at, ax = a.x / 100 * W, ay = a.y / 100 * H, D = (x, y) => Math.hypot(x - ax, y - ay);
      cfgOf(k).at = { ...a, s: Math.round(Math.max(k.startsWith('x:') ? 10 : 40, Math.min(k.startsWith('x:') ? 400 : 300, s * D(e.clientX, e.clientY) / Math.max(8, D(drag.x, drag.y))))) };
    } else {
      let l = r.left + dx, t = r.top + dy, sx = -1, sy = -1; const mx = W * .02, my = H * .025, near = Math.max(5, W * .012);
      const X = [[mx, mx], [(W - r.width) / 2, W / 2], [W - mx - r.width, W - mx]], Y = [[my, my], [(H - r.height) / 2, H / 2], [H - my - r.height, H - my]];
      for (const [p, g] of X) if (Math.abs(l - p) < near) { l = p; sx = g; break; }
      for (const [p, g] of Y) if (Math.abs(t - p) < near) { t = p; sy = g; break; }
      l = Math.max(Math.min(0, W - r.width), Math.min(Math.max(0, W - r.width), l)); t = Math.max(Math.min(0, H - r.height), Math.min(Math.max(0, H - r.height), t));
      gx.classList.toggle('on', sx >= 0); gx.style.left = sx + 'px'; gy.classList.toggle('on', sy >= 0); gy.style.top = sy + 'px';
      cfgOf(k).at = atFrom(k, l, t, r.width, r.height, s);
    }
    show(k);
  });
  const end = () => {
    if (!drag) return; const d = drag; drag = null;
    document.documentElement.classList.remove('moving'); gx.classList.remove('on'); gy.classList.remove('on');
    if (d.moved) tell({ moved: d.k, at: cfgOf(d.k).at });
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('resize', () => { if (cfg) { place(); mark(); } });
}
function apply(d) {
  cfg = d.cfg; hidden = !!d.app;
  if (hidden) { q.length = 0; }
  pieces(d);
  for (const a of d.alerts || []) q.push(a);
  if (q.length > 12) q.splice(0, q.length - 12);
  next();
}
let fails = 0;
async function poll() {
  let wait = 5;
  try {
    const r = await fetch(`/api/web/overlay?c=${encodeURIComponent(C)}&k=${encodeURIComponent(K)}&after=${after}`, { cache: 'no-store' });
    const d = await r.json();
    if (r.status === 403) { $('#bad').style.display = 'block'; if (cfg) { hidden = true; pieces({}); } return setTimeout(poll, 60000); }
    if (!d.ok) throw new Error('busy');
    $('#bad').style.display = 'none'; fails = 0;
    if (d.v !== V && !busy) {      // a newer overlay page is out. Only once every 10 minutes, in case the old one is still cached
      let t = 0; try { t = +sessionStorage.getItem('yv') || 0; } catch (e) { t = Date.now(); }
      if (Date.now() - t > 600000) { try { sessionStorage.setItem('yv', Date.now()); } catch (e) {} return location.reload(); }
    }
    after = d.after; apply(d); wait = d.next || 5;
  } catch (e) { wait = Math.min(60, 5 * ++fails); }       // offline or busy: ask less and less often
  setTimeout(poll, wait * 1000);
}
if (PREVIEW) {        // the small preview in the dashboard: it's told what to show and never asks the server
  document.documentElement.style.background = 'linear-gradient(135deg,#243041,#33264a 50%,#1a2a33)';
  addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || !e.data.cfg) return;
    if (drag) return;
    cfg = e.data.cfg; if ('sel' in e.data) sel = e.data.sel; pieces(e.data.goals || {});
    if (e.data.test) { q.length = 0; q.push({ ...e.data.test, quiet: !e.data.sound }); next(); }
    rest();
  });
  editor();
  parent.postMessage({ ready: 1 }, location.origin);
} else poll();
})();
