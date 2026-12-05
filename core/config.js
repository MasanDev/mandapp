/* Which backend this copy of the app talks to. Empty = no backend: the app works as before, with your own keys in Settings
   (masandev.github.io/mandapp and local copies). Cloudflare Pages overwrites this file at build time with
   tools/write-config.mjs: the production build points at the prod Supabase project, preview builds (one per PR) at test.
   The anon key is a public key by design (it only allows what the database rules allow), but it is still not committed here. */
window.MANDAPP_CONFIG = window.MANDAPP_CONFIG || { env: "", supabaseUrl: "", supabaseAnonKey: "", posthogKey: "", posthogHost: "" };
