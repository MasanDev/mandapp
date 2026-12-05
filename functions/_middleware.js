// Cloudflare Pages Function: the published app is not offered where Claude is not available (Anthropic's supported
// countries; check https://www.anthropic.com/supported-countries when it changes). Runs only for the landing page and the app page
// (see _routes.json written by tools/write-config.mjs), so it costs one invocation per app start.
// Users in China get a separate setup later (Qwen, see the business plan).
const BLOCKED = new Set(["CN", "HK", "MO", "RU", "BY", "IR", "KP", "SY", "CU"]);

export async function onRequest(ctx) {
  const c = ctx.request.cf && ctx.request.cf.country;
  if (c && BLOCKED.has(c)) {
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mandapp</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;color:#172033">
<h1>Mandapp</h1><p>Mandapp is not available in your region yet.</p><p lang="zh">Mandapp 暂时还不能在你所在的地区使用。</p></body></html>`,
      { status: 451, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  return ctx.next();
}
