// POST /api/access  (header Authorization: OAuth <twitch user token>)
// The app asks: is this Twitch account allowed to use Yappi? The token proves who they are.
import { json, getTester, putTester, owners, limited, fromYappi } from "../_lib.js";
import { limits, usedToday } from "../_yappiai.js";

export async function onRequestPost({ request, env }) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.replace(/^(OAuth|Bearer)\s+/i, "").trim();
  if (!token) return json({ ok: false, status: "connect" }, 401);
  if (await limited(env, request, "access", 300)) return json({ ok: false, status: "busy" }, 429);

  const v = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + token } });
  if (!v.ok) return json({ ok: false, status: "connect", text: "Your Twitch login expired. Connect again." }, 401);
  const who = await v.json();
  if (!(await fromYappi(env, who))) return json({ ok: false, status: "connect", text: "Connect Twitch again from Yappi." }, 401);
  const login = String(who.login || "").toLowerCase();
  if (!login) return json({ ok: false, status: "connect" }, 401);

  if (owners(env).includes(login)) return json({ ok: true, status: "approved", login, premium: true, plan: "owner" });
  if (!env.TESTERS) return json({ ok: false, status: "error", login }, 503);
  let rec = await getTester(env, login);
  if (!rec && env.AUTO_APPROVE === "1") rec = await putTester(env, { login, status: "approved", applied: new Date().toISOString() });
  if (!rec) return json({ ok: false, status: "none", login });
  // remember when they last opened the app (at most once a day, to keep KV writes low)
  const today = new Date().toISOString().slice(0, 10);
  if (rec.status === "approved" && rec.seen !== today) {      // not while they wait: this copy can be a minute old and would undo a fresh approval
    rec.seen = today; await putTester(env, rec); }
  const ok = rec.status === "approved", premium = ok && rec.premium === true;
  // Free: how many AI replies they get a day and how many are used (v0.3.11)
  let ai;
  if (ok && !premium && env.DB) {
    try { const l = await limits(env), u = await usedToday(env, login); ai = { replies: l.free_replies, left: Math.max(0, l.free_replies - u.replies), per_viewer: l.per_viewer }; } catch (e) {}
  }
  return json({ ok, status: rec.status, login, premium, plan: premium ? "premium" : "free", ...(ai ? { ai } : {}) });          // v0.3.2: Premium per channel
}
