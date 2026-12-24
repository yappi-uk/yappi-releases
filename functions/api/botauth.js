import { db, saveUserToken, subscribeAll } from "../_web.js";
// /api/botauth : one-time page where the Yappi bot account gives Yappi permission to chat (user:bot).
// Open https://yappi.uk/api/botauth logged in to Twitch AS THE YAPPI BOT, and press Authorize.
// Needs the Twitch app's OAuth Redirect URL set to https://yappi.uk/api/botauth.
// v0.3.6: also the mod scopes the web bot (yappi.uk/dash) needs to keep chat clean, shout people out and check follows
const SCOPES = "user:bot user:read:chat user:write:chat moderator:manage:banned_users moderator:manage:chat_messages moderator:read:followers moderator:manage:shoutouts moderator:manage:automod";      // v0.3.10: automod, to deny spam AutoMod holds back
const page = (title, text) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><body style="font:16px system-ui;background:#0E1116;color:#e8e9ec;display:grid;place-items:center;min-height:90vh;text-align:center">
<div><h1 style="font-size:24px">${title}</h1><p style="color:#a3a8b5">${text}</p></div></body>`, { headers: { "content-type": "text/html; charset=utf-8" } });

export async function onRequestGet({ request, env }) {
  if (!env.TWITCH_BOT_CLIENT_ID || !env.TWITCH_BOT_CLIENT_SECRET) return page("Not set up", "The Twitch app details aren't on yappi.uk yet.");
  const url = new URL(request.url), redirect = url.origin + "/api/botauth";
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  if (!code) {
    const s = crypto.randomUUID();
    await env.TESTERS.put("botauth:" + s, "1", { expirationTtl: 600 });
    const q = new URLSearchParams({ client_id: env.TWITCH_BOT_CLIENT_ID, redirect_uri: redirect, response_type: "code",
                                    scope: SCOPES, state: s, force_verify: "true" });
    return Response.redirect("https://id.twitch.tv/oauth2/authorize?" + q, 302);
  }
  if (!state || !(await env.TESTERS.get("botauth:" + state))) return page("Expired", "Open this page again to start over.");
  await env.TESTERS.delete("botauth:" + state);
  const r = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST", body: new URLSearchParams({
    client_id: env.TWITCH_BOT_CLIENT_ID, client_secret: env.TWITCH_BOT_CLIENT_SECRET, code, grant_type: "authorization_code", redirect_uri: redirect }) });
  if (!r.ok) return page("Didn't work", "Twitch said " + r.status + ". Try again.");
  const full = await r.json(), tok = full.access_token;
  const v = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + tok } }).then(x => x.json());
  const want = String(env.YAPPI_BOT_LOGIN || "yappibot").toLowerCase();
  if (String(v.login || "").toLowerCase() !== want) return page("Wrong account", `You're logged in to Twitch as ${v.login}. Log in as ${want} and open this page again.`);
  await env.TESTERS.put("bot:account", JSON.stringify({ login: v.login, user_id: v.user_id, at: new Date().toISOString() }));
  // chat messages go out with the app's token. The web bot's mod actions (time outs, deleting spam) need the bot's own
  // login: it is kept encrypted in the web database and refreshed there, never shown anywhere.
  if (env.WEB) {
    await db(env);
    await saveUserToken(env, "bot", { access: tok, refresh: full.refresh_token, expires: Date.now() + (full.expires_in || 3600) * 1000, scopes: full.scope });
    // new permissions (like AutoMod): sign every channel up for the events that need them
    const chans = (await env.WEB.prepare("SELECT uid FROM channels").all()).results || [];
    for (const c of chans) { try { await subscribeAll(env, c.uid, url.origin); } catch (e) {} }
  }
  return page("All set ✅", `${v.login} can now chat for Yappi. You can close this page.`);
}
