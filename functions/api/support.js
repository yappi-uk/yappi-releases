// Called every few minutes by the yappi-helper timer (a tiny Cloudflare Worker) so Yappi drafts replies to new forum posts.
import { json, sameKey } from "../_lib.js";
import { tick } from "../_support.js";

export async function onRequestPost({ request, env }) {
  const k = request.headers.get("x-key") || "";
  if (!env.SUPPORT_KEY || !sameKey(k, env.SUPPORT_KEY)) return json({ ok: false }, 401);
  return json(await tick(env));
}
