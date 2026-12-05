/* Developer mode: tools for Mattias and the testers that are not part of the published app.
   Behind it: tester feedback (modules/feedback.js), Test recording in Shadow (save takes, mark them, upload to the test repo)
   and the syllable model (align.js, exact syllable boundaries; the model files are not in the public repo, see tools/ml/README.md).

   Turn on in a browser: open the app with ?dev=1 (or a #feedback-setup link). Turn off: ?dev=0. Stored in localStorage
   mandapp-dev, so it stays on in that browser. Read it as window.MANDAPP_DEV (also Mandapp.dev once core/modules.js has run). */
(function () {
  "use strict";
  let on = false;
  try {
    const q = new URLSearchParams(location.search).get("dev");
    if (q === "1") localStorage.setItem("mandapp-dev", "1");
    if (q === "0") localStorage.removeItem("mandapp-dev");
    if (/^#feedback-setup/.test(location.hash)) localStorage.setItem("mandapp-dev", "1");
    if (q != null) { const u = new URL(location.href); u.searchParams.delete("dev"); history.replaceState(null, "", u.pathname + u.search + u.hash); }
    on = localStorage.getItem("mandapp-dev") === "1";
  } catch { }
  window.MANDAPP_DEV = on;
  if (on) document.documentElement.classList.add("dev");
})();
