// Cloudflare Pages build step. Build command: node tools/write-config.mjs   Build output directory: dist
// Copies the app (not supabase/, tools/, docs/ …) to dist/ and writes dist/core/config.js from the build's environment
// variables, so production and preview builds talk to different Supabase projects.
// Set in Cloudflare → Workers & Pages → mandapp → Settings → Variables (Production and Preview separately):
//   MANDAPP_ENV            prod | test   (default: prod on main, test elsewhere)
//   SUPABASE_URL           https://<ref>.supabase.co
//   SUPABASE_ANON_KEY      the project's anon / publishable key (public by design)
//   POSTHOG_KEY            optional: phc_… (PostHog EU project key, public by design)
//   POSTHOG_HOST           optional: default https://eu.i.posthog.com
//   SITE_URL               optional: the public address, default https://mandapp.pages.dev (canonical, sitemap, share image)
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const SKIP = new Set([".git", ".github", ".gitignore", "supabase", "tools", "docs", "functions", "dist", "node_modules", "artifact", "plan.html", "models"]);
rmSync("dist", { recursive: true, force: true }); mkdirSync("dist");
for (const f of readdirSync(".")) if (!SKIP.has(f) && !f.endsWith(".md")) cpSync(f, "dist/" + f, { recursive: true });

const env = process.env;
const cfg = {
  env: env.MANDAPP_ENV || (env.CF_PAGES_BRANCH === "main" ? "prod" : "test"),
  supabaseUrl: (env.SUPABASE_URL || "").replace(/\/+$/, ""),
  supabaseAnonKey: env.SUPABASE_ANON_KEY || "",
  posthogKey: env.POSTHOG_KEY || "",
  posthogHost: env.POSTHOG_HOST || "https://eu.i.posthog.com",
  build: (env.CF_PAGES_COMMIT_SHA || "").slice(0, 7),
};
if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) console.warn("write-config: SUPABASE_URL or SUPABASE_ANON_KEY missing, this build runs without a backend");
writeFileSync("dist/core/config.js", "/* written by tools/write-config.mjs at build time */\nwindow.MANDAPP_CONFIG = " + JSON.stringify(cfg, null, 1) + ";\n");
// With a backend the example sentences come from the server one batch at a time (bank_pick), so the build leaves out the
// whole-bank file: nobody can download every sentence at once. The personal copy keeps loading bank/sentences.json.
if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
  rmSync("dist/bank", { recursive: true, force: true });
  writeFileSync("dist/sw.js", readFileSync("dist/sw.js", "utf8").replace(',"bank/sentences.json"', ""));
}
// a new service worker cache name per build, so phones pick up the new files
const sw = readFileSync("dist/sw.js", "utf8").replace(/const C="([^"]+)"/, (m, c) => `const C="${c}-${cfg.build || Date.now().toString(36)}"`);
writeFileSync("dist/sw.js", sw);
// The landing page (landing.html) is the start page; the app moves to app.html, which Cloudflare serves at /app.
// Supabase sends sign-ins back to location.origin + location.pathname (core/account.js), so they land on /app by themselves.
// The personal copy (GitHub Pages, local files) is not built: there index.html is still the app.
if (existsSync("dist/landing.html")) {
  renameSync("dist/index.html", "dist/app.html");
  renameSync("dist/landing.html", "dist/index.html");
  const edit = (f, fn) => writeFileSync(f, fn(readFileSync(f, "utf8")));
  edit("dist/manifest.webmanifest", s => s.replace(/\.\/index\.html/g, "./app"));        // installed app opens /app
  edit("dist/sw.js", s => s.replace('"index.html"', '"app"'));                            // cache the app for offline use
  edit("dist/skugga.html", s => s.replace(/index\.html/g, "app"));                        // old Shadow address
}
// Search engines: production gets robots.txt + sitemap.xml with SITE_URL in the landing page's canonical/share tags;
// preview builds (PRs) and the app page are kept out of search results.
const SITE = (env.SITE_URL || "https://mandapp.pages.dev").replace(/\/+$/, "");
// by branch, not MANDAPP_ENV: production may still point at the test backend
const prod = env.CF_PAGES_BRANCH ? env.CF_PAGES_BRANCH === "main" : cfg.env === "prod";
if (existsSync("dist/app.html")) writeFileSync("dist/index.html", readFileSync("dist/index.html", "utf8").replaceAll("https://mandapp.pages.dev", SITE));
writeFileSync("dist/robots.txt", prod ? `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n");
const today = new Date().toISOString().slice(0, 10);
writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc><lastmod>${today}</lastmod></url>
  <url><loc>${SITE}/privacy</loc><lastmod>${today}</lastmod></url>
</urlset>
`);
// the region check (functions/_middleware.js) only runs for the start page and the app page
writeFileSync("dist/_routes.json", JSON.stringify({ version: 1, include: ["/", "/index.html", "/app", "/app.html"], exclude: [] }));
writeFileSync("dist/_headers", `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: microphone=(self), camera=(self), geolocation=()
  X-Frame-Options: DENY${prod ? "" : "\n  X-Robots-Tag: noindex"}
/app
  X-Robots-Tag: noindex
/app.html
  X-Robots-Tag: noindex
`);
console.log("write-config:", cfg.env, cfg.supabaseUrl || "(no backend)", cfg.posthogKey ? "posthog on" : "posthog off");
