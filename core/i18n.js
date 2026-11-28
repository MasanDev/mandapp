/* Mandapp i18n: the app is written in English; other languages are dictionaries keyed by the English text.
   - t("Imported {n} words", { n }) translates and fills in {placeholders}.
   - Static text in the HTML and any text node or attribute (placeholder, aria-label, title) whose whole
     text equals a key is translated automatically, also when code adds it later (MutationObserver).
   - Add a language: create lang/<code>.js that calls I18N.add("<code>", { "English text": "…" }) and list it in LANGS. */
(function () {
  "use strict";
  const LANGS = { en: "English", zh: "中文" };
  const DICTS = { en: {} };
  const LS = "mandapp-lang";
  let lang = "en";
  try { lang = localStorage.getItem(LS) || ((navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en"); } catch { }
  if (!LANGS[lang]) lang = "en";
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";

  const fill = (s, v) => v ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : String(s);
  function raw(en) { const d = DICTS[lang]; if (!d) return en; const k = String(en).trim(); const hit = d[k]; return hit == null ? en : (k === en ? hit : en.replace(k, hit)); }
  function t(en, vars) { return fill(raw(en), vars); }
  // t.n("{n} word", "{n} words", n): plural in English, one form in Chinese
  t.n = (one, many, n, vars) => t(n === 1 ? one : many, Object.assign({ n }, vars || {}));
  t.has = en => lang === "en" || !!(DICTS[lang] && DICTS[lang][String(en).trim()] != null);

  /* ---------- automatic translation of the DOM ---------- */
  const ATTRS = ["placeholder", "aria-label", "title", "alt", "label"];
  const origText = new WeakMap();          // text node -> English original
  const origAttr = new WeakMap();          // element -> { attr: English original }
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  let busy = false;
  function doText(n) {
    const p = n.parentNode; if (!p || SKIP.has(p.nodeName) || (p.closest && p.closest("[data-noi18n]"))) return;
    let en = origText.get(n);
    const cur = n.nodeValue;
    if (en == null || (cur !== en && cur !== raw(en))) { en = cur; }
    if (!/[A-Za-z]/.test(en)) return;
    origText.set(n, en);
    const out = raw(en);
    if (out !== cur) n.nodeValue = out;
  }
  function doAttrs(el) {
    if (!el.getAttribute) return;
    let o = origAttr.get(el);
    for (const a of ATTRS) {
      const cur = el.getAttribute(a); if (cur == null || !/[A-Za-z]/.test(cur)) continue;
      if (!o) { o = {}; origAttr.set(el, o); }
      let en = o[a]; if (en == null || (cur !== en && cur !== raw(en))) en = cur;
      o[a] = en; const out = raw(en); if (out !== cur) el.setAttribute(a, out);
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (SKIP.has(root.nodeName)) return; doAttrs(root); }
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let n; while ((n = tw.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  function apply(root) { busy = true; try { walk(root || document.body); if (!root) document.title = document.title; } finally { busy = false; } }
  let obs = null;
  function observe() {
    if (obs || !document.body) return;
    obs = new MutationObserver(muts => {
      if (busy) return; busy = true;
      try {
        for (const m of muts) {
          if (m.type === "childList") m.addedNodes.forEach(walk);
          else if (m.type === "characterData") doText(m.target);
          else if (m.type === "attributes") doAttrs(m.target);
        }
      } finally { busy = false; }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function start() { apply(); observe(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  function setLang(l) {
    if (!LANGS[l] || l === lang) return;
    lang = l; try { localStorage.setItem(LS, l); } catch { }
    document.documentElement.lang = l === "zh" ? "zh-CN" : "en";
    apply();
    window.dispatchEvent(new CustomEvent("langchange", { detail: { lang: l } }));
  }
  window.I18N = {
    LANGS, t, setLang, apply,
    lang: () => lang,
    add(code, dict) { DICTS[code] = Object.assign(DICTS[code] || {}, dict); if (code === lang && document.body) apply(); },
    // Language Claude should write explanations in (the learner can ask for English explanations in Chinese mode)
    explainLang() { let e = false; try { e = localStorage.getItem("mandapp-explain-en") === "1"; } catch { } return lang === "zh" && !e ? "zh" : "en"; }
  };
  window.t = t;
})();
