// POST /functions/v1/ai  { body: <Messages API body>, tier: "quick" | "default" | "complex", betas?: string[] }
// The app's AI proxy: checks the account's quota, picks the model for the tier, calls Claude with Mattias's key and logs the cost.
// The answer is the Messages API response unchanged; errors use { error: { type, message, reason? } }.
import { cors, fail, getUser, ipHash, json, logUsage, publicQuota, quota, quotaFail } from "../_shared/common.ts";
import { TIERS, textCost } from "../_shared/prices.ts";

const KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const MAX_BODY = 3_000_000;   // bytes; room for one or two photos
// fields of a Messages request the app may send; everything else is dropped
const FIELDS = ["system", "messages", "tools", "tool_choice", "output_config", "thinking", "stop_sequences", "max_tokens", "fallbacks", "metadata"];
const BETAS = new Set(["thinking-binding-controls-2026-08-01", "server-side-fallback-2026-07-01"]);

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return fail(req, 405, "method", "POST only");
  if (!KEY) return fail(req, 503, "not_configured", "The server has no Claude key yet.");

  const user = await getUser(req);
  if (!user) return fail(req, 401, "auth", "Sign in again.");

  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(req, 413, "too_large", "The request is too large (try a smaller photo).");
  let input: { body?: Record<string, unknown>; tier?: string; betas?: string[] };
  try { input = JSON.parse(raw); } catch { return fail(req, 400, "bad_request", "Not JSON."); }
  const src = input.body || {};
  if (!Array.isArray(src.messages) || !src.messages.length) return fail(req, 400, "bad_request", "No messages.");

  const ip = await ipHash(req);
  const q = await quota(user.id, ip);
  if (!q.ok) return quotaFail(req, q);

  // the model comes from the tier; free and ambassador accounts get Sonnet instead of Opus
  let tier = TIERS[input.tier || ""] ? input.tier! : "quick";
  if (tier === "complex" && q.pooled) tier = "default";
  const model = TIERS[tier];
  const body: Record<string, unknown> = { model };
  for (const f of FIELDS) if (src[f] !== undefined) body[f] = src[f];
  const cap = q.pooled ? q.max_tokens : 32000;
  body.max_tokens = Math.max(1, Math.min(Number(src.max_tokens) || 4000, cap));
  if (body.fallbacks !== undefined && body.fallbacks !== "default") delete body.fallbacks;
  if (model === TIERS.quick) delete body.fallbacks;   // Haiku has no server-side fallback
  body.metadata = { user_id: user.id };   // anonymous id, helps Anthropic spot abuse per user
  const betas = (input.betas || []).filter(b => BETAS.has(b));
  if (body.fallbacks && !betas.includes("server-side-fallback-2026-07-01")) betas.push("server-side-fallback-2026-07-01");

  const headers: Record<string, string> = { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" };
  if (betas.length) headers["anthropic-beta"] = betas.join(",");
  let r: Response;
  try { r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers, body: JSON.stringify(body) }); }
  catch { return fail(req, 502, "upstream_error", "Could not reach Claude."); }
  const text = await r.text();
  let j: any = null; try { j = JSON.parse(text); } catch { /* not JSON */ }

  if (!r.ok) {
    const et = j?.error?.type || "", em = String(j?.error?.message || "").slice(0, 300);
    console.warn("anthropic", r.status, et, em);
    // the server's own key or credit is a problem for Mattias, not for the learner
    if (r.status === 401 || r.status === 403 || r.status === 402 || /credit balance/i.test(em)) return fail(req, 502, "upstream_error", "The AI service is not available right now.");
    if (r.status === 429 || r.status === 529) return fail(req, 429, "rate_limited", "Claude is busy. Try again in a moment.");
    if (r.status >= 500) return fail(req, 502, "upstream_error", em || "Temporary error at Claude.");
    return json(req, r.status, j || { error: { type: "invalid_request_error", message: em } });
  }

  const u = j?.usage || {};
  const used = String(j?.model || model);
  const cost = textCost(used, u);
  await logUsage({ user: user.id, kind: "text", model: used, inTok: u.input_tokens, outTok: u.output_tokens, cacheRead: u.cache_read_input_tokens,
    cacheWrite: u.cache_creation_input_tokens, cost, pooled: q.pooled, ip, status: r.status });
  const after = { ...q, day_used: q.day_used + cost, month_used: q.month_used + cost };
  return json(req, 200, j, { "x-quota": JSON.stringify(publicQuota(after)) });
});
