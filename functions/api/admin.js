// /api/admin  (header X-Admin-Key)
//   GET  -> every application
//   POST {login, action: approve|deny|remove|add}
import { json, cleanLogin, validLogin, getTester, putTester, sameKey } from "../_lib.js";

function allowed(request, env) {
  return env.ADMIN_KEY && sameKey(request.headers.get("x-admin-key"), env.ADMIN_KEY);
}

export async function onRequestGet({ request, env }) {
  if (!allowed(request, env)) return json({ ok: false }, 401);
  const out = [];
  let cursor;
  do {
    const page = await env.TESTERS.list({ prefix: "t:", cursor });
    for (const k of page.keys) out.push({ login: k.name.slice(2), ...(k.metadata || {}) });
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  out.sort((a, b) => (a.status === "pending" ? -1 : 0) - (b.status === "pending" ? -1 : 0) || String(b.applied).localeCompare(String(a.applied)));
  return json({ ok: true, testers: out });
}

export async function onRequestPost({ request, env }) {
  if (!allowed(request, env)) return json({ ok: false }, 401);
  const b = await request.json().catch(() => ({}));
  const login = cleanLogin(b.login);
  if (!validLogin(login)) return json({ ok: false, text: "bad username" }, 400);
  if (b.action === "remove") { await env.TESTERS.delete("t:" + login); return json({ ok: true }); }
  const status = { approve: "approved", add: "approved", deny: "denied" }[b.action];
  if (!status) return json({ ok: false, text: "bad action" }, 400);
  const rec = (await getTester(env, login)) || { login, applied: new Date().toISOString() };
  rec.status = status;
  await putTester(env, rec);
  return json({ ok: true, tester: rec });
}

