// GET  /functions/v1/account                     → { email, quota }   the quota meter in Settings
// POST /functions/v1/account { action: "delete" } → deletes the account and everything tied to it (GDPR)
import { admin, cors, fail, getUser, json, publicQuota, quota } from "../_shared/common.ts";

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const user = await getUser(req);
  if (!user) return fail(req, 401, "auth", "Sign in again.");

  if (req.method === "GET") {
    const q = await quota(user.id, null);
    return json(req, 200, { email: user.email, quota: publicQuota(q) });
  }
  if (req.method === "POST") {
    let p: { action?: string } = {};
    try { p = await req.json(); } catch { /* empty */ }
    if (p.action !== "delete") return fail(req, 400, "bad_request", "Unknown action.");
    // profiles and ai_usage go with the user (on delete cascade)
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return fail(req, 500, "delete_failed", error.message);
    return json(req, 200, { deleted: true });
  }
  return fail(req, 405, "method", "GET or POST");
});
