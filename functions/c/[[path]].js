// yappi.uk/c/<channel>          the streamer's page for viewers: commands, song queue, most active chatters
// yappi.uk/c/<channel>/player   the song request player (a browser tab or an OBS browser source)
const esc = s => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const HEAD = (title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="icon" href="/buddy.svg"><style>
@font-face{font-family:Inter;src:url(/inter-500.ttf);font-weight:400 500}@font-face{font-family:Inter;src:url(/inter-600.ttf);font-weight:600 700}
@font-face{font-family:'Space Grotesk';src:url(/space-700.woff2) format('woff2');font-weight:700}
body{margin:0;background:#0B0A12;color:#E9E6F5;font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}a{color:#C4B5FD}h1{font-family:'Space Grotesk',Inter,sans-serif;letter-spacing:-.02em}
code{color:#ddd6fe}button{font:inherit;cursor:pointer}</style></head><body>`;

export async function onRequestGet({ request, params }) {
  const parts = [].concat(params.path || []);
  const login = String(parts[0] || "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (!login) return Response.redirect(new URL("/", request.url), 302);
  if (parts[1] === "player") return new Response(player(login), { headers: { "content-type": "text/html; charset=utf-8" } });
  return new Response(page(login), { headers: { "content-type": "text/html; charset=utf-8" } });
}

function page(login) {
  return HEAD(esc(login) + " · Yappi") + `
<div style="max-width:560px;margin:0 auto;min-height:100vh;display:flex;flex-direction:column">
<header style="padding:26px 18px 18px;background:radial-gradient(120% 90% at 0 0,#3A1F4F,transparent 60%),linear-gradient(180deg,#221836,#0B0A12);display:flex;flex-direction:column;gap:10px">
  <span style="font-size:12px;color:#c4b5fd">yappi.uk/c/${esc(login)}</span>
  <div style="display:flex;align-items:center;gap:12px">
    <div aria-hidden="true" style="width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#8B5CF6,#FF5CAA);display:grid;place-items:center;font-weight:700;font-size:22px;color:#fff">${esc(login[0].toUpperCase())}</div>
    <div><h1 style="margin:0;font-size:26px">${esc(login)}</h1><span id="st" style="font-size:13px;color:#8E87A6">&nbsp;</span></div>
  </div>
  <a href="https://twitch.tv/${esc(login)}" style="min-height:44px;border-radius:12px;background:#9146ff;color:#fff;text-decoration:none;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px">Watch on Twitch</a>
</header>
<div role="tablist" aria-label="Page sections" style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:0 14px">
  <button role="tab" data-t="cmds" style="min-height:44px;border-radius:10px;border:0;font-size:13px;font-weight:600">Commands</button>
  <button role="tab" data-t="songs" style="min-height:44px;border-radius:10px;border:0;font-size:13px;font-weight:600">Songs</button>
  <button role="tab" data-t="top" style="min-height:44px;border-radius:10px;border:0;font-size:13px;font-weight:600">Top chatters</button>
</div>
<main id="out" style="padding:14px;display:flex;flex-direction:column;gap:8px"></main>
<footer style="margin-top:auto;padding:18px;font-size:12px;color:#8E87A6;text-align:center">Made with <a href="/">Yappi</a></footer>
</div>
<script>
let d = null, tab = 'cmds';
const e = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const card = 'padding:12px 14px;border-radius:12px;background:#15121F;border:1px solid #2A2540';
function draw() {
  document.querySelectorAll('[data-t]').forEach(b => { const on = b.dataset.t === tab; b.setAttribute('aria-selected', on);
    b.style.background = on ? 'linear-gradient(135deg,#FF5CAA,#DB2777)' : 'transparent'; b.style.color = on ? '#fff' : '#8E87A6'; });
  const o = document.getElementById('out');
  if (!d) { o.innerHTML = '<p style="color:#8E87A6">This channel doesn\\'t have a Yappi page.</p>'; return; }
  if (tab === 'cmds') o.innerHTML = d.commands.map(c => '<div style="' + card + '"><b style="color:#ddd6fe">' + e(c.name) + '</b><span style="display:block;font-size:13px;color:#B8B2CC;margin-top:2px">' + e(c.text) + '</span></div>').join('') || '<p style="color:#8E87A6">No commands yet.</p>';
  if (tab === 'songs') o.innerHTML = (d.songs.length ? d.songs.map((s, i) => '<div style="' + card + ';display:flex;gap:10px"><b style="color:#8E87A6">' + (i ? i : '▶') + '</b><span style="flex:1">' + e(s.title) + '</span><span style="color:#8E87A6;font-size:12.5px">' + e(s.by) + '</span></div>').join('') : '<p style="color:#8E87A6">No songs in the queue.</p>') + '<p style="font-size:12.5px;color:#8E87A6">Type <code>!sr song name</code> in chat to add one.</p>';
  if (tab === 'top') o.innerHTML = d.top.map((p, i) => '<div style="' + card + ';display:flex;gap:12px"><b style="width:20px;color:' + (i < 3 ? '#fcd34d' : '#8f88a6') + '">' + (i + 1) + '</b><span style="flex:1">' + e(p.login) + '</span><span style="color:#8E87A6;font-size:12.5px">' + p.msgs + ' messages</span></div>').join('') || '<p style="color:#8E87A6">Nobody yet.</p>';
}
document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
async function load() {
  try { const r = await fetch('/api/web/public?c=${esc(login)}'); d = r.ok ? await r.json() : null; } catch (x) { d = null; }
  document.getElementById('st').textContent = d ? (d.live ? 'Live now' : 'Offline') : '';
  draw();
}
load(); setInterval(load, 30000);
</script></body></html>`;
}

function player(login) {
  return HEAD("Yappi song player") + `
<div id="yt" style="position:fixed;left:-9999px;width:2px;height:2px"></div>
<div style="max-width:520px;margin:40px auto;padding:20px;border-radius:18px;background:#15121F;border:1px solid #2A2540">
  <div style="font-size:12px;color:#c4b5fd;text-transform:uppercase;letter-spacing:.06em">Yappi song player</div>
  <div id="ti" style="font-size:18px;font-weight:700;margin-top:6px">Starting…</div>
  <div id="by" style="font-size:13px;color:#8E87A6"></div>
  <p id="note" style="font-size:12.5px;color:#8E87A6;line-height:1.5">Keep this tab open while you stream (or add this page to OBS as a browser source). Press anywhere once so the browser lets it play sound.</p>
</div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
const K = new URLSearchParams(location.search).get('k'), C = '${esc(login)}';
let p = null, ready = false, cur = null, curVid = '';
function onYouTubeIframeAPIReady() {
  p = new YT.Player('yt', { width: 2, height: 2, playerVars: { autoplay: 1, controls: 0, playsinline: 1 },
    events: { onReady: () => { ready = true; tick(); }, onStateChange: e => { if (e.data === YT.PlayerState.ENDED) ended(); }, onError: () => ended() } });
}
function doing() {       // what's playing, for "Now playing" on the overlay
  let t = '', s = 0; try { t = (p.getVideoData() || {}).title || ''; s = p.getPlayerState(); } catch (x) {}
  return '&v=' + encodeURIComponent(curVid) + '&t=' + encodeURIComponent(t.slice(0, 120)) + '&s=' + (curVid && (s === 1 || s === 3) ? 1 : 0);
}
async function call(body) {
  const r = await fetch('/api/web/player?c=' + C + '&k=' + encodeURIComponent(K) + doing(), body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  return r.ok ? r.json() : null;
}
async function ended() { const id = cur && cur.id; cur = null; curVid = ''; await tick(id ? { ended: id } : null); }
async function tick(body) {
  if (!ready) return;
  const d = await call(body);
  if (!d) { document.getElementById('ti').textContent = 'This player link is wrong. Copy it again from your dashboard.'; return; }
  if (d.app) { if (curVid) { p.stopVideo(); curVid = ''; } document.getElementById('ti').textContent = 'The Yappi app is playing songs right now'; document.getElementById('by').textContent = ''; return; }
  if (!d.now && cur) { cur = null; curVid = ''; p.stopVideo(); }      // the last song was skipped or removed
  const vid = d.now ? d.now.vid : d.backup && !curVid ? d.backup : '';
  if (d.now) cur = d.now;
  if (vid && vid !== curVid) { curVid = vid; p.loadVideoById(vid); }
  if (d.paused) p.pauseVideo(); else if (curVid && p.getPlayerState() === 2) p.playVideo();
  document.getElementById('ti').textContent = d.now ? d.now.title : curVid ? 'Backup playlist' : 'Nothing playing. Chat can type !sr';
  document.getElementById('by').textContent = d.now ? 'asked by ' + d.now.by : '';
}
setInterval(() => tick(), 4000);
</script></body></html>`;
}
