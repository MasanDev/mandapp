# Backend: accounts, AI quota, hosting

The published Mandapp has accounts and a free AI quota. The personal copy (masandev.github.io/mandapp, local files) keeps
working without any of this: when `core/config.js` names no backend, the app uses the learner's own keys as before.

## Pieces

| Piece | Where | What |
|---|---|---|
| Database + auth | Supabase, two projects in Frankfurt: `mandapp-test`, `mandapp-prod` | Accounts (e-mail code), `profiles`, `ai_usage`, `settings`, `service_daily`; schema in `supabase/migrations/` |
| AI proxy | Edge Functions `ai`, `tts`, `account` (`supabase/functions/`) | Checks the quota, calls Claude / Azure with the server's keys, logs the cost |
| App hosting | Cloudflare Pages, project `mandapp` | `main` → production (prod Supabase), every PR → preview URL (test Supabase). `/` = landing page (`landing.html`), `/app` = the app |
| Region block | `functions/_middleware.js` (Cloudflare Pages Function) | China, Hong Kong, Macau and other regions where Claude is not offered get a "not available" page |
| Analytics | PostHog EU (optional) | `core/telemetry.js`, no cookies, anonymous account id only |
| Deploys | `.github/workflows/supabase.yml` | PR → migrations + functions to test; `main` → prod |

Client side: `core/config.js` (written at build time by `tools/write-config.mjs`), `core/account.js` (sign-in, quota meter,
`Mandapp.account.ai/tts`), `index.html` `claudeCall` (goes through the server when signed in),
`modules/voice.js` (Azure through the server when signed in). The published app has no own-key option; own keys only work in the personal copy.

## Planned: Qwen on the server

Mattias plans to move the server to Alibaba Qwen later (at least the voices, possibly text too). Until then the Edge
Functions use Claude (`ai`) and Azure (`tts`). When switching, keep the app's calls unchanged and swap the provider inside
`supabase/functions/ai` and `tts` (the browser-side translation in `core/qwen.js` shows the request mapping), and add its
price to `_shared/prices.ts`.

## How the quota works

- The app sends a tier (`quick`/`default`/`complex`), never a model. The server picks Haiku/Sonnet/Opus; free and ambassador
  accounts get Sonnet instead of Opus. `max_tokens` is capped (`settings.max_tokens`). Unknown request fields are dropped.
- The quota is in USD of real cost (tokens × list price, `supabase/functions/_shared/prices.ts`; Azure ≈ 15 USD per million
  characters). Free: `free_daily_usd` and `free_monthly_usd`. Ambassadors: × `ambassador_multiplier`, or per account
  `profiles.quota_multiplier`.
- Abuse limits: `calls_per_minute` per account, `ip_daily_usd` per IP (salted hash) across accounts, one account per e-mail
  (Supabase), and two global caps for all free use together: `global_daily_cap_usd` and `global_monthly_cap_usd` (150).
  `ai_paused = true` stops all free AI at once.
- `plan = owner` (Mattias) and `plus` are not limited and do not count against the global caps.
- The check happens before each call and the cost is logged after it, so parallel calls can go a few cents over a limit.
- Change any limit in Supabase Studio → Table editor → `settings`. Users and cost: SQL editor → `select * from admin.users`,
  `admin.daily`, `admin.month` (the `admin` schema is not reachable through the API).

## Setting it up (once)

1. **Supabase**: create two projects (region Frankfurt, `eu-central-1`): `mandapp-test` and `mandapp-prod`. Keep each
   database password in a password manager.
2. In **each** project:
   - Authentication → Sign In / Providers → Email: on. "Confirm email" can stay on (the code confirms it).
   - Authentication → Emails → Templates: paste `supabase/templates/magic_link.html` into **Magic link** and **Confirm signup**
     (it contains `{{ .Token }}`, the 6-digit code).
   - Authentication → URL Configuration: Site URL = the app's URL, which is `/app` (prod: `https://mandapp.pages.dev/app` or
     the own domain + `/app`; test: `https://test.mandapp.pages.dev/app`); Redirect URLs: add `https://*.mandapp.pages.dev/**`.
   - Google sign-in: in Google Cloud Console (one project is enough) → Google Auth Platform → Branding (app name Mandapp,
     support e-mail, privacy policy URL) → Clients → Create client → Web application. Authorized JavaScript origins: the app's
     URLs; Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback` for **both** Supabase projects.
     Then Supabase → Authentication → Sign In / Providers → Google: paste the client ID and secret. Scopes: only the defaults
     (email, profile, openid), so Google needs no verification.
   - Prod during the private beta: Authentication → Sign In / Providers → turn off "Allow new users to sign up", and invite
     testers under Authentication → Users → Invite.
   - Before inviting testers: Authentication → Emails → SMTP Settings with an EU mail service (e.g. Resend, Brevo); the
     built-in mailer only sends a couple of e-mails per hour.
   - Edge Functions → Secrets: `ANTHROPIC_API_KEY` (a separate key just for the server, with a monthly spend limit in the
     Anthropic Console), `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` (e.g. `swedencentral`), `IP_SALT` (a long random
     text), `ALLOWED_ORIGINS` (prod: `https://mandapp.pages.dev`; test: `https://*.mandapp.pages.dev,http://localhost:8080`).
3. **GitHub** → Settings → Secrets and variables → Actions: `SUPABASE_ACCESS_TOKEN` (Supabase → Account → Access tokens),
   `SUPABASE_PROJECT_REF_TEST`, `SUPABASE_DB_PASSWORD_TEST`, `SUPABASE_PROJECT_REF_PROD`, `SUPABASE_DB_PASSWORD_PROD`.
   Then run the workflow **supabase** once (Actions → supabase → Run workflow, on `main`) to create the tables and functions
   in prod; PRs that touch `supabase/` deploy to test.
4. **Cloudflare** → Workers & Pages → Create → Pages → Connect to Git → `masandev/mandapp`. Build command
   `node tools/write-config.mjs`, build output directory `dist`, production branch `main`. Variables:
   Production: `MANDAPP_ENV=prod`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` of prod (Project Settings → API keys; the anon /
   publishable key, never the service role key). Preview: the same three for test.
5. **PostHog** (optional): an EU Cloud project; put its project key in Cloudflare as `POSTHOG_KEY` (both environments, or
   only prod). In PostHog → Project settings, turn on "Discard client IP data".
6. **Make yourself owner**: sign in once in the app, then in the SQL editor:
   `update profiles set plan = 'owner' where user_id = (select id from auth.users where email = 'your@address');`

## Local development

`supabase start` (Docker) runs the database, auth (e-mails in Inbucket at http://localhost:54324) and functions
(`supabase functions serve --env-file supabase/.env.local`, never committed). Serve the app with any static server on
port 8080 and put the local URL and anon key in `core/config.js` (do not commit that change).
