// The streamer's own pictures, GIFs and sounds for the web overlay.
// Kept in R2 when a MEDIA bucket is connected, and in the key-value store until then. What is where is in D1 (table media), so moving later is easy.
const now = () => Date.now();
export const MAX_FILE = 5 * 1048576, MAX_ALL = 20 * 1048576, MAX_FILES = 60;
const TYPES = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav" };
export const REF = /^[a-z0-9]{20}\.(png|jpg|gif|webp|mp3|ogg|wav)$/;
export const isSound = ref => /\.(mp3|ogg|wav)$/.test(ref);

function kindOf(b) {        // by what's in the file, not by its name
  const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0x89 && s(1, 3) === "PNG") return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (s(0, 4) === "GIF8") return "gif";
  if (s(0, 4) === "RIFF" && s(8, 4) === "WEBP") return "webp";
  if (s(0, 4) === "RIFF" && s(8, 4) === "WAVE") return "wav";
  if (s(0, 4) === "OggS") return "ogg";
  if (s(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return "mp3";
  return "";
}
const put = (env, ref, body) => (env.MEDIA ? env.MEDIA.put(ref, body) : env.TESTERS.put("media:" + ref, body));
async function read(env, ref) {
  if (env.MEDIA) { const o = await env.MEDIA.get(ref); if (o) return o.arrayBuffer(); }
  return env.TESTERS.get("media:" + ref, "arrayBuffer");         // also what was uploaded before R2
}
async function drop(env, ref) { if (env.MEDIA) await env.MEDIA.delete(ref); await env.TESTERS.delete("media:" + ref); }

export async function mediaList(env, uid) {
  const files = (await env.WEB.prepare("SELECT ref, name, size FROM media WHERE uid=? ORDER BY at DESC").bind(uid).all()).results || [];
  return { ok: true, files, used: files.reduce((n, f) => n + f.size, 0), max: MAX_ALL };
}
export async function mediaAdd(env, uid, name, request) {
  const mb = n => Math.round(n / 1048576 * 10) / 10 + " MB", big = { ok: false, error: `That file is too big. The most is ${mb(MAX_FILE)}.` };
  if (Number(request.headers.get("content-length")) > MAX_FILE) return big;
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_FILE) return big;
  const ext = body.byteLength > 16 ? kindOf(new Uint8Array(body, 0, 16)) : "";
  if (!ext) return { ok: false, error: "Use a PNG, JPG, GIF or WebP picture, or an MP3, OGG or WAV sound." };
  const have = await mediaList(env, uid);
  if (have.used + body.byteLength > MAX_ALL || have.files.length >= MAX_FILES) return { ok: false, error: `You've used ${mb(have.used)} of ${mb(MAX_ALL)}. Remove a file to make room.` };
  const ref = crypto.randomUUID().replace(/-/g, "").slice(0, 20) + "." + ext;
  await put(env, ref, body);
  await env.WEB.prepare("INSERT INTO media (ref,uid,name,size,at) VALUES (?,?,?,?,?)").bind(ref, uid, String(name || "file").replace(/[<>"]/g, "").slice(0, 60), body.byteLength, now()).run();
  return { ...(await mediaList(env, uid)), ref };
}
export async function mediaRemove(env, uid, ref) {
  const r = await env.WEB.prepare("DELETE FROM media WHERE uid=? AND ref=?").bind(uid, String(ref || "")).run();
  if (r.meta && r.meta.changes) await drop(env, String(ref));
  return mediaList(env, uid);
}
export async function mediaWipe(env, uid) {        // "Delete my data"
  for (const f of (await mediaList(env, uid)).files) await drop(env, f.ref);
  await env.WEB.prepare("DELETE FROM media WHERE uid=?").bind(uid).run();
}
export async function mediaFile(env, ref, ctx) {          // what the overlay shows. Kept in Cloudflare's cache, so the store is rarely asked
  const no = () => new Response("not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!REF.test(ref)) return no();
  const key = new Request("https://yappi.uk/_media/" + ref), hit = await caches.default.match(key);
  if (hit) return hit;
  if (!(await env.WEB.prepare("SELECT 1 x FROM media WHERE ref=?").bind(ref).first())) return no();
  const body = await read(env, ref);
  if (!body) return no();
  const res = new Response(body, { headers: { "content-type": TYPES[ref.split(".")[1]], "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
  const save = caches.default.put(key, res.clone()); if (ctx && ctx.waitUntil) ctx.waitUntil(save); else await save;
  return res;
}
