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
  const v = await env.TESTERS.get("t:" + login);
  return v ? JSON.parse(v) : null;
}

export async function putTester(env, rec) {
  rec.updated = new Date().toISOString();
  await env.TESTERS.put("t:" + rec.login, JSON.stringify(rec), {
    metadata: { status: rec.status, freq: rec.freq || "", applied: rec.applied || "", seen: rec.seen || "", days: rec.stream_days || 0 },
  });
  return rec;
}

export function owners(env) {
  return String(env.OWNERS || "").toLowerCase().split(/[\s,]+/).filter(Boolean);
}

// simple per-IP limit: max `n` hits per hour for `bucket`
export async function limited(env, request, bucket, n) {
  const ip = request.headers.get("cf-connecting-ip") || "x";
  const key = `rl:${bucket}:${ip}`;
  const c = parseInt((await env.TESTERS.get(key)) || "0", 10);
  if (c >= n) return true;
  await env.TESTERS.put(key, String(c + 1), { expirationTtl: 3600 });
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
