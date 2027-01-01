// Reads a Tiltify fundraiser: its total, its goal and the latest donations. Used by the Yappi app and the web overlay.
import { getState, setState } from "./_web.js";

const now = () => Date.now();
const api = env => (env.WEB_DRYRUN === "1" && env.TILTIFY_URL) || "https://v5api.tiltify.com";

async function tiltifyToken(env, fresh) {
  if (!fresh) { const t = await getState(env, "_tiltify", "token"); if (t && t.exp > now()) return t.access; }
  const r = await fetch(api(env) + "/oauth/token", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: env.TILTIFY_CLIENT_ID, client_secret: env.TILTIFY_CLIENT_SECRET, grant_type: "client_credentials", scope: "public" }) });
  if (!r.ok) throw new Error("Tiltify login " + r.status);
  const d = await r.json();
  await setState(env, "_tiltify", "token", { access: d.access_token, exp: now() + ((d.expires_in || 7200) - 300) * 1000 });
  return d.access_token;
}
async function tget(env, path) {
  let r = await fetch(api(env) + path, { headers: { Authorization: "Bearer " + await tiltifyToken(env) } });
  if (r.status === 401) r = await fetch(api(env) + path, { headers: { Authorization: "Bearer " + await tiltifyToken(env, true) } });
  if (!r.ok) return null;
  return (await r.json()).data;
}
// "tiltify.com/@user/fundraiser" or "tiltify.com/+team/fundraiser" -> the fundraiser
async function tiltifyCampaign(env, link) {
  const m = String(link || "").match(/tiltify\.com\/([@+])([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (!m) return { error: "That doesn't look like a Tiltify fundraiser link. It looks like tiltify.com/@name/fundraiser" };
  const key = (m[1] + m[2] + "/" + m[3]).toLowerCase();
  const cached = await getState(env, "_tiltify", "c:" + key);
  if (cached && cached.at > now() - 6 * 3600000) return cached;
  const team = m[1] === "+";
  const c = await tget(env, `/api/public/${team ? "team_campaigns" : "campaigns"}/by/slugs/${encodeURIComponent(m[2])}/${encodeURIComponent(m[3])}`);
  if (!c || !c.id) return { error: "Couldn't find that fundraiser on Tiltify. Check the link." };
  const out = { id: c.id, team, name: c.name || m[3], at: now() };
  await setState(env, "_tiltify", "c:" + key, out);
  return out;
}

export async function tiltify(env, link) {
  if (!env.TILTIFY_CLIENT_ID) return { ok: false, error: "Tiltify isn't switched on yet" };
  const c = await tiltifyCampaign(env, link);
  if (c.error) return { ok: false, error: c.error };
  // one look at Tiltify every 8 seconds per fundraiser, however many people ask
  const ck = "d:" + c.id, hit = await getState(env, "_tiltify", ck);
  if (hit && hit.at > now() - 8000) return hit.out;
  const base = `/api/public/${c.team ? "team_campaigns" : "campaigns"}/${c.id}`;
  const [info, list] = await Promise.all([tget(env, base), tget(env, base + "/donations?limit=20")]);
  const val = o => o && typeof o === "object" ? Number(o.value) || 0 : Number(o) || 0;
  const out = { ok: true, name: (info && info.name) || c.name,
    raised: val(info && (info.total_amount_raised || info.amount_raised)), goal: val(info && info.goal),
    currency: ((info && (info.amount_raised || info.goal)) || {}).currency || "",
    donations: (list || []).map(d => ({ id: d.id, name: d.donor_name || "Anonymous", amount: val(d.amount), currency: (d.amount || {}).currency || "",
      message: d.donor_comment || "", at: d.completed_at || "" })) };
  await setState(env, "_tiltify", ck, { at: now(), out });
  return out;
}
