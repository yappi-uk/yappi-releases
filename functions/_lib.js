// Shared helpers for the yappi.uk tester API (Cloudflare Pages Functions).
// Needs: KV binding TESTERS. Secrets: ADMIN_KEY, APPLY_WEBHOOK (optional).
// Vars: AUTO_APPROVE ("1" to approve everyone), OWNERS ("raayttv,other" always approved).

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

export const cleanLogin = s => String(s || "").trim().toLowerCase().replace(/^@/, "").replace(/^https?:\/\/(www\.)?twitch\.tv\//, "").replace(/\/.*$/, "");
export const validLogin = s => /^[a-z0-9_]{3,25}$/.test(s);

export async function getTester(env, login) {
  const [v, d] = await Promise.all([env.TESTERS.get("t:" + login), env.TESTERS.get("ok:" + login)]);
  return v ? { ...JSON.parse(v), ...(d ? JSON.parse(d) : {}) } : null;
}

// A mod's decision (approved, denied, Premium) is also kept on its own. Saves take up to a minute to reach every country, so the
// app checking in or a second application could save an old "pending" copy over a fresh approval. Nothing but a mod writes this one.
export async function decide(env, rec) {
  const d = { status: rec.status, premium: rec.premium === true };
  await env.TESTERS.put("ok:" + rec.login, JSON.stringify(d), { metadata: d });
  return putTester(env, rec);
}

export async function putTester(env, rec) {
  rec.updated = new Date().toISOString();
  await env.TESTERS.put("t:" + rec.login, JSON.stringify(rec), {
    metadata: { status: rec.status, freq: rec.freq || "", applied: rec.applied || "", seen: rec.seen || "", premium: rec.premium === true, days: rec.stream_days || 0 },
  });
  return rec;
}

export function owners(env) {
  return String(env.OWNERS || "").toLowerCase().split(/[\s,]+/).filter(Boolean);
}

// A Twitch login should be one made for Yappi: a token from some other app or site (same person, other app) gets refused.
// v = Twitch's /oauth2/validate answer. The app's Client ID is public (it's in every build), not a secret.
// Early testers may still use their own Twitch app (pasted in setup), so unknown apps are only noted (KV "cid:<client_id>",
// listed on the admin page) until the APP_CHECK setting in Cloudflare is "enforce". Add a known one with APP_CLIENT_IDS.
const YAPPI_CLIENT_IDS = ["mbk4yqn1inbd5bj9a5uppext362wdl"];
export async function fromYappi(env, v) {
  const cid = String((v && v.client_id) || ""), login = String((v && v.login) || "").toLowerCase();
  const ids = new Set([...YAPPI_CLIENT_IDS, env.TWITCH_BOT_CLIENT_ID, ...String(env.APP_CLIENT_IDS || "").split(/[\s,]+/)].filter(Boolean));
  if (ids.has(cid) || owners(env).includes(login)) return true;
  try {
    if (env.TESTERS && cid) {
      const k = "cid:" + cid, cur = JSON.parse((await env.TESTERS.get(k)) || "{}");
      if (!(cur.logins || []).includes(login)) {
        cur.logins = [...(cur.logins || []), login].slice(-20); cur.last = new Date().toISOString();
        await env.TESTERS.put(k, JSON.stringify(cur), { expirationTtl: 90 * 86400 });
      }
    }
  } catch (e) {}
  return String(env.APP_CHECK || "").toLowerCase() !== "enforce";
}

// simple per-IP limit: max `n` hits per hour for `bucket`
export async function limited(env, request, bucket, n) {
  // counted in Cloudflare's cache, not KV, so it costs no daily KV writes
  const ip = request.headers.get("cf-connecting-ip") || "x";
  const hour = Math.floor(Date.now() / 3600000);
  const key = new Request(`https://yappi.uk/_rl/${bucket}/${encodeURIComponent(ip)}/${hour}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  const c = hit ? parseInt(await hit.text(), 10) || 0 : 0;
  if (c >= n) return true;
  await cache.put(key, new Response(String(c + 1), { headers: { "cache-control": "max-age=3600" } }));
  return false;
}

export async function notify(env, text) {
  if (!env.APPLY_WEBHOOK) return;
  try {
    await fetch(env.APPLY_WEBHOOK, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }),
    });
  } catch (e) {}
}

// constant-time compare for the admin key
export function sameKey(a, b) {
  a = String(a || ""); b = String(b || "");
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------------------------------------------------------------- Jira (yappiuk.atlassian.net, project YAP)
// Secret: JIRA_TOKEN (an Atlassian API token for yappi.uk@gmail.com). Without it nothing is sent to Jira.
const JIRA_SITE = "https://yappiuk.atlassian.net", JIRA_USER = "yappi.uk@gmail.com", JIRA_PROJECT = "YAP";
const JIRA_TYPES = { bug: "Bug", idea: "Idea", test: "Test case", question: "Task" };

export async function jiraIssue(env, { kind, title, body, from, link, sections, labels }) {
  if (!env.JIRA_TOKEN) return null;
  const para = t => ({ type: "paragraph", content: t ? [{ type: "text", text: String(t).slice(0, 2000) }] : [] });
  const content = [];
  if (sections && sections.length) {                 // QA layout: a heading per part, numbered steps where it has several
    for (const sec of sections) {
      const items = [].concat(sec.items || []).map(String).filter(x => x.trim());
      if (!items.length) continue;
      content.push({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: sec.title }] });
      if (sec.numbered && items.length > 1)
        content.push({ type: "orderedList", content: items.slice(0, 30).map(t => ({ type: "listItem", content: [para(t)] })) });
      else items.slice(0, 30).forEach(t => content.push(para(t)));
    }
    content.push({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Original report" }] });
  }
  const lines = [...String(body || "").split("\n"), "", "From: " + (from || "unknown")];
  if (link) lines.push("Link: " + link);
  lines.slice(0, 200).forEach(l => content.push(para(l)));
  const send = withLabels => fetch(JIRA_SITE + "/rest/api/3/issue", { method: "POST",
    headers: { Authorization: "Basic " + btoa(JIRA_USER + ":" + env.JIRA_TOKEN), "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ fields: { project: { key: JIRA_PROJECT }, issuetype: { name: JIRA_TYPES[kind] || "Bug" },
                                     summary: String(title || "Report").replace(/\s+/g, " ").slice(0, 200),
                                     description: { type: "doc", version: 1, content },
                                     ...(withLabels && labels && labels.length ? { labels } : {}) } }) });
  try {
    let r = await send(true);
    if (!r.ok && labels && labels.length) r = await send(false);     // a space without the Labels field: send it without
    if (!r.ok) return null;
    const d = await r.json();
    return { key: d.key, url: JIRA_SITE + "/browse/" + d.key };
  } catch (e) { return null; }
}

// On release: every note line with a ticket number, e.g. "Fixed the Remove button (YAPD-3)", gets a
// "Fixed in vX" comment on that ticket and moves it to Ready for QA (Dev) or Ready to Test (QA / Feedback Hub).
export async function jiraRelease(env, version, notes) {
  if (!env.JIRA_TOKEN) return [];
  const auth = { Authorization: "Basic " + btoa(JIRA_USER + ":" + env.JIRA_TOKEN), "content-type": "application/json", accept: "application/json" };
  const done = [];
  const seen = new Set();
  for (const line of String(notes || "").split("\n")) {
    for (const key of line.match(/\b(?:YAPQA|YAPD|YAP)-\d+\b/g) || []) {
      if (seen.has(key)) continue;
      seen.add(key);
      const what = line.replace(/\s*\((?:YAPQA|YAPD|YAP)-\d+(?:\s*,\s*(?:YAPQA|YAPD|YAP)-\d+)*\)/g, "").replace(/^[-•\s]+/, "").trim();
      try {
        await fetch(`${JIRA_SITE}/rest/api/3/issue/${key}/comment`, { method: "POST", headers: auth, body: JSON.stringify({ body: { type: "doc", version: 1,
          content: [{ type: "paragraph", content: [{ type: "text", text: `✅ Fixed in v${version}`, marks: [{ type: "strong" }] }] },
                    { type: "paragraph", content: [{ type: "text", text: "Release note: " + (what || line) }] },
                    { type: "paragraph", content: [{ type: "text", text: "Please test it in this version." }] }] } }) });
        const issue = await fetch(`${JIRA_SITE}/rest/api/3/issue/${key}?fields=status`, { headers: auth }).then(r => r.json());
        const cat = issue.fields && issue.fields.status && issue.fields.status.statusCategory && issue.fields.status.statusCategory.key;
        let moved = "";
        if (cat !== "done") {                                   // never pull a finished ticket back
          const t = await fetch(`${JIRA_SITE}/rest/api/3/issue/${key}/transitions`, { headers: auth }).then(r => r.json());
          const want = ["ready for qa", "ready to test"];
          const tr = (t.transitions || []).find(x => want.some(w => String(x.to && x.to.name).toLowerCase().includes(w)));
          if (tr) {
            const r = await fetch(`${JIRA_SITE}/rest/api/3/issue/${key}/transitions`, { method: "POST", headers: auth, body: JSON.stringify({ transition: { id: tr.id } }) });
            if (r.ok) moved = tr.to.name;
          }
        }
        done.push({ key, moved });
      } catch (e) { done.push({ key, error: String(e) }); }
    }
  }
  return done;
}
