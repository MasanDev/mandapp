// Shared by the Edge Functions ai, tts and account.
// Secrets (Supabase → Edge Functions → Secrets, never in the repo): ANTHROPIC_API_KEY, AZURE_SPEECH_KEY, AZURE_SPEECH_REGION,
// IP_SALT (any long random text), ALLOWED_ORIGINS (comma-separated, e.g. https://mandapp.pages.dev,https://*.mandapp.pages.dev).
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are set by Supabase itself.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") || "").split(",").map(s => s.trim()).filter(Boolean);

function originAllowed(origin: string): boolean {
  if (!origin) return false;
  if (!ORIGINS.length) return true;   // not configured yet: allow (set ALLOWED_ORIGINS before the beta)
  return ORIGINS.some(o => {
    if (o === origin) return true;
    const star = o.indexOf("*.");   // https://*.mandapp.pages.dev matches the preview builds
    if (star < 0) return false;
    const scheme = o.slice(0, star), rest = o.slice(star + 1);
    return origin.startsWith(scheme) && origin.endsWith(rest) && !origin.slice(scheme.length, -rest.length).includes("/");
  });
}

export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": originAllowed(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Expose-Headers": "x-quota",
    "Vary": "Origin",
  };
}

export function json(req: Request, status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "content-type": "application/json", ...extra } });
}

// The app's own error shape, close to the Messages API's: { error: { type, message, reason? } }
export function fail(req: Request, status: number, type: string, message: string, more: Record<string, unknown> = {}): Response {
  return json(req, status, { error: { type, message, ...more } });
}

export const admin: SupabaseClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export type User = { id: string; email?: string };

// The signed-in user from the Authorization header (the gateway has already checked the JWT; getUser also catches deleted accounts).
export async function getUser(req: Request): Promise<User | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email };
}

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

// A salted hash of the caller's IP address (the address itself is never stored).
export async function ipHash(req: Request): Promise<string> {
  const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0] || "").trim();
  return ip ? await sha256((Deno.env.get("IP_SALT") || "mandapp") + "|" + ip) : "";
}

export type Quota = {
  ok: boolean; reason: string | null; plan: string; pooled: boolean;
  day_used: number; day_limit: number | null; month_used: number; month_limit: number | null;
  max_tokens: number; tts_max_chars: number; resets_day: string; resets_month: string;
};

export async function quota(userId: string, ip: string | null): Promise<Quota> {
  const { data, error } = await admin.rpc("quota_status", { p_user: userId, p_ip_hash: ip || null });
  if (error) throw new Error("quota_status: " + error.message);
  return data as Quota;
}

export const QUOTA_MSG: Record<string, string> = {
  blocked: "This account cannot use the AI.",
  paused: "The free AI is paused for a while.",
  rate: "Too many AI requests in a short time. Wait a minute.",
  user_day: "You have used today's free AI quota.",
  user_month: "You have used this month's free AI quota.",
  ip_day: "Today's free AI quota for this network is used up.",
  global_day: "The free AI is very busy today. Try again tomorrow.",
  global_month: "The free AI for this month is used up for everyone. It opens again next month.",
};

export function quotaFail(req: Request, q: Quota): Response {
  const status = q.reason === "blocked" ? 403 : 429;
  return fail(req, status, "quota", QUOTA_MSG[q.reason || ""] || "No AI quota left.", { reason: q.reason, quota: publicQuota(q) });
}

// what the app may see of the quota (shares instead of dollars for free accounts)
export function publicQuota(q: Quota) {
  const share = (u: number, l: number | null) => l ? Math.min(1, Math.round((u / l) * 1000) / 1000) : 0;
  return { plan: q.plan, ok: q.ok, reason: q.reason, day: share(q.day_used, q.day_limit), month: share(q.month_used, q.month_limit),
    resets_day: q.resets_day, resets_month: q.resets_month, unlimited: !q.day_limit };
}

export async function logUsage(u: {
  user: string; kind: "text" | "tts"; model: string; inTok?: number; outTok?: number; cacheRead?: number; cacheWrite?: number;
  chars?: number; cost: number; pooled: boolean; ip: string; status: number;
}) {
  const { error } = await admin.rpc("log_usage", {
    p_user: u.user, p_kind: u.kind, p_model: u.model, p_in: u.inTok || 0, p_out: u.outTok || 0, p_cache_read: u.cacheRead || 0,
    p_cache_write: u.cacheWrite || 0, p_chars: u.chars || 0, p_cost: u.cost, p_pooled: u.pooled, p_ip_hash: u.ip || null, p_status: u.status,
  });
  if (error) console.error("log_usage", error.message);
}
