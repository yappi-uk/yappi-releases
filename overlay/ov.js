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
const V = 1;                                   // the server says when there's a newer page, and the overlay reloads itself (OBS keeps old ones)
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
  try { YPFade(['#stage .card'], cfg.alerts.solid); YPFade(['#goal', '#goal.chunky .bar'], cfg.goal.solid); } catch (e) {}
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
function apply(d) {
  cfg = d.cfg; hidden = !!d.app; lastGoal = d.goal;
  if (hidden) { q.length = 0; }
  goal(d.goal);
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
    if (r.status === 403) { $('#bad').style.display = 'block'; $('#goal').className = ''; return setTimeout(poll, 60000); }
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
    cfg = e.data.cfg; lastGoal = e.data.goal; goal(e.data.goal); fade();
    if (e.data.test) { q.length = 0; q.push({ ...e.data.test, quiet: !e.data.sound }); next(); }
  });
  parent.postMessage({ ready: 1 }, location.origin);
} else poll();
})();
