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
const V = 2;                                   // the server says when there's a newer page, and the overlay reloads itself (OBS keeps old ones)
const Q = new URLSearchParams(location.search), C = Q.get('c') || '', K = Q.get('k') || '', PREVIEW = Q.has('preview');
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COLORS = { follow: ['#8B5CF6', '#C084FC'], sub: ['#FF5CAA', '#A855F7'], resub: ['#FF5CAA', '#A855F7'], gift: ['#FFB020', '#FF5CAA'],
  bits: ['#22D3EE', '#8B5CF6'], raid: ['#FF7A45', '#FF5CAA'], donation: ['#FF5CAA', '#FFB020'] };
const ICON = { follow: '💜', sub: '⭐', resub: '⭐', gift: '🎁', bits: '💎', raid: '🚀', donation: '💝' };
const LABEL = { follow: 'New follower', sub: 'New sub', resub: 'Resub', gift: 'Gift subs', bits: 'Cheer', raid: 'Raid', donation: 'Donation' };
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
async function next() {
  if (busy || !q.length || hidden) return;
  busy = true;
  const a = q.shift(), A = cfg.alerts, st = $('#stage'), own = A.color;
  const [c1, c2] = own ? [own, own] : COLORS[a.kind] || COLORS.follow;
  document.documentElement.style.setProperty('--c', c1); document.documentElement.style.setProperty('--c2', c2);
  const secs = Math.max(3, Math.min(15, +A.secs || 6)); document.documentElement.style.setProperty('--dur', secs + 's');
  const gc = cfg.goal, under = gc.on && lastGoal && (gc.pos[0] === 't' && A.pos === 'top' || gc.pos[0] === 'b' && A.pos === 'bottom');      // make room for the goal bar
  st.className = A.pos + (A.look === 'slide' ? ' slide' : '') + (under ? ' room' : '');
  st.innerHTML = `<div class="al ${esc(A.look)}"><div class="card"><div class="av"><div class="ic">${ICON[a.kind] || '💜'}</div></div><div class="tx"><span class="chip">${LABEL[a.kind] || ''}</span>
    <div class="hl">${words((A.kinds[a.kind] || {}).msg || '{name}', a)}</div>${a.msg ? `<div class="msg">${esc(a.msg)}</div>` : ''}</div><div class="bar"></div></div></div>`;
  const el = st.firstElementChild;
  fade();
  void el.offsetWidth; el.classList.add('on');
  if (!a.quiet && +A.vol > 0) chime(a.kind, +A.vol);
  await sleep(secs * 1000);
  el.classList.remove('on'); el.style.opacity = 1; void el.offsetWidth; el.style.opacity = ''; el.classList.add('out');
  await sleep(480);
  st.innerHTML = ''; busy = false; await sleep(250); next();
}
function fade() {
  try { YPFade(['#stage .card'], cfg.alerts.solid); YPFade(['#goal', '#goal.chunky .bar'], cfg.goal.solid); YPFade(['#ev', '#ev.compact .e'], cfg.events.solid); } catch (e) {}
}
function goal(g) {
  const G = $('#goal'), c = cfg.goal;
  if (!c.on || !g || hidden) { G.className = ''; return; }
  const pct = Math.max(0, Math.min(100, g.have / Math.max(1, g.target) * 100));
  G.className = `on ${c.look} p-${c.pos}${pct >= 100 ? ' hit' : ''}`;
  if (c.color) G.style.setProperty('--gc', c.color); else G.style.removeProperty('--gc');
  $('#gt').textContent = c.title || g.name; $('#gn').textContent = `${g.haveText} / ${g.targetText}`;
  $('#gb').style.width = pct + '%'; fade();
}
let lastGoal = null;

// ---- the last follows, subs, bits, raids and donations
let evKey = '', evTop = 0;
const EVS = [['PixelPanda', 'followed'], ['moonbyte', 'cheered 100 bits'], ['StarlitSam', 'subscribed'], ['NiceTryCal', 'raided with 42'], ['pixelmia', 'gifted 5 subs'], ['kaizo_kev', 'resubscribed'], ['PixelPanda', 'donated £5'], ['StarlitSam', 'followed']];
function events(list) {
  const E = $('#ev'), c = cfg.events;
  if (PREVIEW) list = EVS.slice(0, c.max).map(([name, text], i) => ({ at: 100 - i, name, text }));
  if (!c.on || hidden || !list || !list.length) { E.className = ''; return; }
  E.className = `on ${c.look}${c.pos[1] === 'r' ? ' r' : ''}`;
  if (c.color) E.style.setProperty('--acc', c.color); else E.style.removeProperty('--acc');
  const k = JSON.stringify(list);
  if (k !== evKey) { evKey = k; $('#evl').innerHTML = list.map(e => `<div class="e${e.at > evTop ? ' new' : ''}"><i></i><b>${esc(e.name)}</b><span>${esc(e.text)}</span></div>`).join(''); evTop = list[0].at; }
}

// ---- chat on screen: read straight from Twitch, without signing in, so it costs Yappi nothing
const BOTS = ['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'botrixoficial', 'sery_bot', 'soundalerts'];
let ws = null, chan = '', heard = 0, tries = 0, emotes = {}, emoteAt = 0, again = 0;
const waiting = new Map();       // a moment's wait before a message shows, so what a filter removes never gets on stream
const okColor = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '');
function nameColor(l) {
  if (cfg.chat.names === 'one') return '#A78BFA';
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
  B.className = `on ${c.look}${c.pos[0] === 'b' ? ' b' : ''}${c.pos[1] === 'r' ? ' r' : ''}`;
  B.style.width = c.width + 'vw'; B.style.setProperty('--sz', c.size / 100); B.style.setProperty('--bgo', c.solid / 100);
  const k = JSON.stringify(c);
  if (PREVIEW && k !== chatKey) { B.innerHTML = ''; [['pixelmia', 'hey everyone!', '#FF7AB8', ['subscriber']], ['NiceTryCal', 'that was so close', '#5AD1FF', []], ['kaizo_kev', 'one more game?', '#8BE28B', ['moderator']], ['moonbyte', 'yes please!', '#FFC857', ['vip']]]
    .forEach(([name, text, color, badges], i) => line({ id: 'p' + i, login: name, name, text, color, badges, emotes: '' })); }
  chatKey = k;
}
function place() {      // pieces in the same corner stack up instead of covering each other
  const used = {}, g = cfg.goal, gOn = $('#goal').classList.contains('on');
  if (gOn) used[g.pos] = $('#goal').offsetHeight / innerHeight * 100 + 1.6;
  for (const [id, c] of [['#ev', cfg.events], ['#chat', cfg.chat]]) {
    const e = $(id); if (!e.classList.contains('on')) continue;
    const wide = e.offsetWidth > innerWidth * .25, mid = c.pos[0] + 'c', off = 2.5 + (used[c.pos] || (wide && used[mid]) || 0);
    for (const s of ['left', 'right', 'top', 'bottom']) e.style[s] = 'auto';
    e.style[c.pos[1] === 'l' ? 'left' : 'right'] = '2vw'; e.style[c.pos[0] === 't' ? 'top' : 'bottom'] = off + 'vh';
    used[c.pos] = off - 2.5 + e.offsetHeight / innerHeight * 100 + 1.6;
  }
}
function pieces(d) { events(d.events); chat(d.login); place(); fade(); }
function apply(d) {
  cfg = d.cfg; hidden = !!d.app; lastGoal = d.goal;
  if (hidden) { q.length = 0; }
  goal(d.goal); pieces(d);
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
    if (r.status === 403) { $('#bad').style.display = 'block'; if (cfg) { hidden = true; goal(null); pieces({}); } return setTimeout(poll, 60000); }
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
    cfg = e.data.cfg; lastGoal = e.data.goal; goal(e.data.goal); pieces({});
    if (e.data.test) { q.length = 0; q.push({ ...e.data.test, quiet: !e.data.sound }); next(); }
  });
  parent.postMessage({ ready: 1 }, location.origin);
} else poll();
})();
