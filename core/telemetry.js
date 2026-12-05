/* Usage analytics with PostHog (EU cloud). Only on when core/config.js has a posthogKey (the Cloudflare builds), never in
   the personal copy. Privacy: no cookies or local storage (persistence "memory"), no autocapture, no session recordings,
   no e-mail: a signed-in learner is identified by the anonymous account id only. Turn off "Discard client IP data" in the
   PostHog project settings (see docs/BACKEND.md).

   Events: view (which screen), activity (what the learner did, from Mandapp.activity), ai_call (tier), signed_in.
   Mandapp.telemetry.capture(name, props) for new events. */
(function () {
  "use strict";
  const C = window.MANDAPP_CONFIG || {};
  const noop = { capture() { }, on: false };
  let off = false; try { off = localStorage.getItem("mandapp-no-analytics") === "1"; } catch { }
  if (!C.posthogKey || off || navigator.doNotTrack === "1") { window.Mandapp = Object.assign(window.Mandapp || {}, { telemetry: noop }); return; }

  const queue = []; let ph = null;
  const s = document.createElement("script");
  s.src = (C.posthogHost || "https://eu.i.posthog.com").replace("eu.i.posthog.com", "eu-assets.i.posthog.com").replace(/\/+$/, "") + "/static/array.js";
  s.async = true; s.crossOrigin = "anonymous";
  s.onload = () => {
    if (!window.posthog || !window.posthog.init) return;
    ph = window.posthog;
    ph.init(C.posthogKey, { api_host: C.posthogHost || "https://eu.i.posthog.com", persistence: "memory", autocapture: false,
      capture_pageview: false, capture_pageleave: false, disable_session_recording: true, disable_surveys: true, person_profiles: "identified_only" });
    ph.register({ env: C.env || "", build: C.build || "", lang: document.documentElement.lang || "" });
    identify();
    while (queue.length) { const [n, p] = queue.shift(); ph.capture(n, p); }
  };
  document.head.append(s);

  function capture(name, props) { if (ph) ph.capture(name, props || {}); else if (queue.length < 100) queue.push([name, props || {}]); }
  function identify() { const a = window.Mandapp && Mandapp.account; if (ph && a && a.signedIn() && a.userId()) ph.identify(a.userId()); }

  window.addEventListener("hashchange", () => capture("view", { v: location.hash.slice(1).split("?")[0] || "hem" }));
  window.addEventListener("load", () => capture("view", { v: location.hash.slice(1).split("?")[0] || "hem" }));
  window.addEventListener("activity", e => capture("activity", { type: e.detail && e.detail.type, n: e.detail && e.detail.n }));
  window.addEventListener("mandapp-account", e => { if (e.detail && e.detail.signedIn) { identify(); capture("signed_in"); } else if (ph) ph.reset(); });

  window.Mandapp = Object.assign(window.Mandapp || {}, { telemetry: { capture, on: true } });
})();
