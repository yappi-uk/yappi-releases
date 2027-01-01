// The Yappi web music player: chat's song requests first, then the chosen playlist. Used by the dashboard's player and by the player page for OBS.
// It asks the server every few seconds what to play; only the newest player that was started plays, so two open ones never play at once.
window.YMusic = function ({ login, key, el, size, on }) {
  const pid = Math.random().toString(36).slice(2, 12), sleep = ms => new Promise(r => setTimeout(r, ms));
  let p = null, ready = false, dead = false, starting = true, cur = null, vid = '', ids = [], lv = '', at = -1, seen = null, errs = 0, mine = 0, busy = null, held = false;
  const hist = [], played = [], done = new Set(), st = { vol: 60, shuffle: true };
  const data = () => { try { return p.getVideoData() || {}; } catch (e) { return {}; } }, state = () => { try { return p.getPlayerState(); } catch (e) { return -1; } };
  const num = f => { try { return p[f]() || 0; } catch (e) { return 0; } };
  const info = () => ({ ...st, vid, title: cur ? cur.title : vid ? (data().video_id === vid && data().title) || 'Loading…' : '', by: cur ? cur.by : '', pos: num('getCurrentTime'), dur: num('getDuration'), playing: !!vid && !st.paused && [1, 3].includes(state()), list: ids.length });
  const say = () => { if (!dead && on) on(info()); };
  function load(v, back) {
    if (vid && !back) { hist.push(vid); if (hist.length > 50) hist.shift(); }
    vid = v; p.loadVideoById(v); p.setVolume(st.vol); held = false; if (st.paused) setTimeout(() => st.paused && p.pauseVideo(), 600);
  }
  function stop() { if (vid) { try { p.stopVideo(); } catch (e) {} } vid = ''; cur = null; }
  function advance() {        // the next song from the playlist
    if (!ids.length) { if (vid) stop(); return; }
    if (st.shuffle) {
      const old = played.slice(-Math.min(ids.length - 1, 60)), fresh = ids.filter(x => !old.includes(x)), v = (fresh.length ? fresh : ids)[Math.floor(Math.random() * (fresh.length || ids.length))];
      at = ids.indexOf(v);
    } else at = (at + 1) % ids.length;
    played.push(ids[at]); if (played.length > 200) played.shift();
    load(ids[at]);
  }
  function prev() {
    if (!vid) return;
    if (cur || num('getCurrentTime') > 5 || !hist.length) { p.seekTo(0, true); return; }
    const v = hist.pop(), i = ids.indexOf(v); if (i >= 0) at = i; load(v, true);
  }
  async function ended() {
    if (cur) { const id = cur.id; done.add(id); cur = null; hist.push(vid); vid = ''; await tick({ ended: id }); } else { advance(); tick(); }
  }
  async function ask(body) {
    const s = state(), quiet = st.other || st.app;
    const u = `/api/web/player?c=${encodeURIComponent(login)}&k=${encodeURIComponent(key)}&pid=${pid}&lv=${encodeURIComponent(lv)}` + (starting ? '&start=1' : '') +
      (quiet ? '&quiet=1' : '') + `&v=${encodeURIComponent(vid)}&t=${encodeURIComponent((data().video_id === vid && data().title || '').slice(0, 120))}&s=${vid && !st.paused && (s === 1 || s === 3) ? 1 : 0}`;
    const r = await fetch(u, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    return r.status === 403 ? { wrong: true } : r.ok ? r.json() : null;
  }
  async function tick(body) {
    if (!ready || dead) return;
    while (busy) await busy;
    let free; busy = new Promise(r => { free = r; });
    try {
      const d = await ask(body); if (!d || dead) return;
      st.wrong = !!d.wrong; if (d.wrong) { stop(); return; }
      starting = false; st.other = !!d.other; st.app = !!d.app;
      if (d.ids) { ids = d.ids; lv = d.lv; at = -1; }
      if (d.other || d.app) { stop(); seen = d.ctl.n; return; }
      if (Date.now() > mine) { if (d.vol !== st.vol) { st.vol = d.vol; p.setVolume(d.vol); } st.shuffle = d.shuffle; }
      st.paused = !!d.paused;
      const todo = seen !== null && d.ctl.n > seen ? d.ctl.do : ''; seen = d.ctl.n;
      const now = d.now && !done.has(d.now.id) ? d.now : null;
      if (now) { if (!cur || cur.id !== now.id) { cur = now; load(now.vid); } else if (todo === 'prev') prev(); }
      else if (cur) { cur = null; advance(); }              // skipped or removed
      else if (todo === 'prev') prev();
      else if (todo || !vid) advance();
      if (vid) { const s = state(); if (st.paused && (s === 1 || s === 3)) { p.pauseVideo(); held = true; } else if (!st.paused && s === 2 && held) { p.playVideo(); held = false; } else if (!st.paused && s === 2) p.playVideo(); }
    } catch (e) {} finally { busy = null; free(); say(); }
  }
  function begin() {
    p = new YT.Player(el, { width: size[0], height: size[1], playerVars: { autoplay: 1, controls: 0, playsinline: 1, rel: 0, disablekb: 1 }, events: {
      onReady: () => { ready = true; tick(); },
      onStateChange: e => { if (e.data === 1) errs = 0; if (e.data === 0) ended(); say(); },
      onError: async () => { if (++errs > 6) { st.broken = true; stop(); return say(); } await sleep(500); ended(); } } });       // a video that can't be played here: the next one
  }
  if (window.YT && YT.Player) begin();
  else { const was = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (was) was(); begin(); }; if (!document.getElementById('ytapi')) { const s = document.createElement('script'); s.id = 'ytapi'; s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); } }
  const t1 = setInterval(() => tick(), 4000), t2 = setInterval(say, 1000);
  return { info, tick, prev, seek: s => p && p.seekTo(s, true), vol: v => { st.vol = v; mine = Date.now() + 3000; if (p && p.setVolume) p.setVolume(v); }, shuffle: v => { st.shuffle = v; mine = Date.now() + 3000; },
    pause: v => { st.paused = v; if (p && vid) v ? p.pauseVideo() : p.playVideo(); say(); }, here: () => { starting = true; st.broken = false; errs = 0; tick(); },
    end: () => { dead = true; clearInterval(t1); clearInterval(t2); try { p.destroy(); } catch (e) {} } };
};
