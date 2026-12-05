/* Tester feedback: a 💬 button above the teacher button. The tester points at something on the screen, writes or
   dictates a comment, and it becomes a GitHub issue (label "feedback") in the private test repo, with the screen, the
   element, a screenshot and who wrote it. #feedback lists the comments with their status:
     status:new → status:working → status:review (ready to test) → closed (approved) · status:changes (asked for changes)
   Claude reads the issues, fixes them in pull requests and sets the labels; the tester approves or asks for changes here.

   Only in developer mode (core/dev.js: open the app with ?dev=1 or a #feedback-setup link), so the published app never
   loads it. Without the switch
   in Settings and a GitHub token nothing is shown, so ordinary users never see it. It uses the same repo and token as the
   test recordings (localStorage studio-gh-repo / studio-gh-token). The token needs Issues and Contents: read and write. */
(function () {
  "use strict";
  const FEEDBACK_ENABLED = !!window.MANDAPP_DEV;   // developer mode only (core/dev.js)
  if (!FEEDBACK_ENABLED) return;

  const t = (s, v) => window.t(s, v);
  const LS = { repo: "studio-gh-repo", token: "studio-gh-token", on: "mandapp-fb-on", name: "mandapp-fb-name", cache: "mandapp-fb-cache", queue: "mandapp-fb-queue", seen: "mandapp-fb-seen", lang: "mandapp-fb-lang" };
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; if (v === null || v === "") localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return ""; };
  const DEFAULT_REPO = "MasanDev/mandapp-tester";
  const repo = () => (ls(LS.repo) || DEFAULT_REPO).trim();
  const token = () => ls(LS.token).trim();
  const isOn = () => ls(LS.on) === "1" && !!token();
  const me = () => ls(LS.name).trim();
  const MARK = "<!-- mandapp-feedback ";
  const REPLY = "<!-- mandapp-feedback-reply -->";
  const STATUS = ["status:new", "status:working", "status:review", "status:changes"];
  let ctx = null, h = null;

  /* ---------- GitHub ---------- */
  async function gh(path, opts = {}) {
    const r = await fetch("https://api.github.com/repos/" + repo() + path, {
      method: opts.method || "GET",
      headers: { Authorization: "Bearer " + token(), Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store"
    });
    if (!r.ok) {
      const e = new Error(r.status === 401 ? t("the token was not accepted") : r.status === 404 ? t("cannot find the repo (or the token has no access)")
        : r.status === 403 ? t("the token may not do this (it needs Issues and Contents: read and write)") : t("GitHub answered {s}", { s: r.status }));
      e.status = r.status; throw e;
    }
    return r.status === 204 ? null : r.json();
  }
  const statusOf = is => is.state === "closed" ? (is.state_reason === "not_planned" ? "dropped" : "done") : (is.labels.map(l => l.name || l).find(n => STATUS.includes(n)) || "status:new");
  function metaOf(is) {
    const m = (is.body || "").indexOf(MARK); if (m < 0) return {};
    try { return JSON.parse(is.body.slice(m + MARK.length, is.body.indexOf("-->", m)).trim()); } catch { return {}; }
  }
  async function loadIssues() {
    const list = await gh("/issues?labels=feedback&state=all&per_page=100&sort=updated");
    const slim = list.filter(i => !i.pull_request).map(i => ({ number: i.number, title: i.title, state: i.state, state_reason: i.state_reason, labels: i.labels.map(l => l.name), body: i.body, updated: i.updated_at, comments: i.comments, url: i.html_url }));
    ls(LS.cache, JSON.stringify({ at: Date.now(), list: slim })); updateFab(); return slim;
  }
  const cached = () => { try { return JSON.parse(ls(LS.cache)) || { list: [] }; } catch { return { list: [] }; } };
  // ready to test, and the tester has not opened it since it became ready
  const readyCount = () => cached().list.filter(i => statusOf(i) === "status:review" && seen()[i.number] !== i.updated).length;
  const seen = () => { try { return JSON.parse(ls(LS.seen)) || {}; } catch { return {}; } };
  const markSeen = i => { const s = seen(); s[i.number] = i.updated; ls(LS.seen, JSON.stringify(s)); };
  async function setLabels(n, keep, add) { await gh("/issues/" + n + "/labels", { method: "PUT", body: { labels: keep.filter(l => !STATUS.includes(l)).concat(add ? [add] : []) } }); }

  /* ---------- what is on the screen ---------- */
  function selectorOf(el) {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.body && parts.length < 5; e = e.parentElement) {
      if (e.id) { parts.unshift("#" + CSS.escape(e.id)); break; }
      let s = e.tagName.toLowerCase();
      const cls = [...e.classList].filter(c => !/^(on|fb-)/.test(c)).slice(0, 2); if (cls.length) s += "." + cls.map(c => CSS.escape(c)).join(".");
      const sib = e.parentElement ? [...e.parentElement.children].filter(x => x.tagName === e.tagName) : [];
      if (sib.length > 1) s += ":nth-of-type(" + (sib.indexOf(e) + 1) + ")";
      parts.unshift(s);
    }
    return parts.join(" > ");
  }
  const textOf = el => (el ? (el.innerText || el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 120) : "");
  async function appVersion() { try { const k = await caches.keys(); return k.filter(x => /^mandapp-v\d+$/.test(x)).sort().pop() || ""; } catch { return ""; } }

  let msLoad = null;
  function loadShot() {
    if (window.modernScreenshot) return Promise.resolve(window.modernScreenshot);
    return msLoad || (msLoad = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/modern-screenshot-4.7.0.min.js"; s.onload = () => res(window.modernScreenshot); s.onerror = () => { msLoad = null; rej(new Error("screenshot library")); }; document.head.append(s); }));
  }
  // the visible part of the page as a JPEG Blob (the tester draws on it afterwards in annotate()); null if it fails
  async function screenshot() {
    try {
      const ms = await loadShot();
      const full = await ms.domToCanvas(document.body, { scale: 1, backgroundColor: getComputedStyle(document.body).backgroundColor || "#fff",
        filter: n => !(n.classList && n.classList.contains("fb-skip")), timeout: 4000 });
      const b = document.body.getBoundingClientRect(); const ox = -b.left, oy = -b.top;   // body origin → viewport
      const w = Math.min(innerWidth, full.width), hh = Math.min(innerHeight, full.height - oy);
      const k = Math.min(1, 900 / w); const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(hh * k);
      const g = c.getContext("2d"); g.drawImage(full, ox, oy, w, hh, 0, 0, c.width, c.height);
      return await new Promise(res => c.toBlob(res, "image/jpeg", 0.88));
    } catch (e) { console.warn("feedback screenshot", e); return null; }
  }

  /* ---------- pointing ---------- */
  function pick() {
    closeAll();
    const hl = h("div", { class: "fb-hl fb-skip" });
    const bar = h("div", { class: "fb-bar fb-skip" },
      h("span", null, t("Tap what you want to comment on")),
      h("button", { class: "chip", type: "button", onclick: e => { e.stopPropagation(); done(null, null); } }, t("Whole screen")),
      h("button", { class: "chip", type: "button", onclick: e => { e.stopPropagation(); cleanup(); } }, t("Cancel")));
    const layer = h("div", { class: "fb-layer fb-skip" });
    const under = (x, y) => document.elementsFromPoint(x, y).find(e => !e.closest(".fb-skip") && e !== document.documentElement && e !== document.body) || null;
    const show = (x, y) => { const el = under(x, y); if (!el) { hl.hidden = true; return; } const r = el.getBoundingClientRect(); Object.assign(hl.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" }); hl.hidden = false; };
    layer.addEventListener("pointermove", e => show(e.clientX, e.clientY));
    layer.addEventListener("click", e => done(e.clientX, e.clientY));
    function cleanup() { [layer, hl, bar].forEach(x => x.remove()); if (fab) fab.hidden = false; }
    async function done(x, y) {
      const el = x == null ? null : under(x, y);
      [layer, bar].forEach(n => n.remove()); hl.classList.add("fb-hold");
      const target = el ? { selector: selectorOf(el), text: textOf(el) } : null;
      const shot = await screenshot();
      hl.remove(); if (fab) fab.hidden = false;
      const cap = { target, base: shot, shot, at: x == null ? null : { x: Math.round(x), y: Math.round(y) } };
      // the tap starts as a ring the tester can keep, undo or add to (tester feedback: draw, arrows and text instead of only a ring)
      cap.shapes = cap.at ? [{ t: "ring", c: "#E53935", x: cap.at.x / innerWidth, y: cap.at.y / innerHeight }] : [];
      if (shot) annotate(cap, () => compose(cap)); else compose(cap);
    }
    if (fab) fab.hidden = true;
    document.body.append(layer, hl, bar); hl.hidden = true;
  }

  /* ---------- drawing on the screenshot: pen, arrow, box, text, undo ----------
     Shapes are kept in image fractions (0–1) in cap.shapes, so the drawing can be opened again from the comment.
     cap.base = the clean screenshot, cap.shot = the screenshot with the drawing (what is sent). */
  const COLORS = ["#E53935", "#FFB300", "#1E88E5", "#111111"];
  function annotate(cap, then) {
    const url = URL.createObjectURL(cap.base); const img = new Image();
    let tool = "pen", color = COLORS[0], cur = null; const shapes = (cap.shapes || []).slice();
    const cv = h("canvas", { class: "fb-cv" }); const g = cv.getContext("2d");
    const wrap = h("div", { class: "fb-ed fb-skip" });
    const toolBtn = (k, l) => h("button", { class: "chip" + (k === tool ? " on" : ""), type: "button", "data-tool": k, onclick: () => { tool = k; wrap.querySelectorAll("[data-tool]").forEach(b => b.classList.toggle("on", b.dataset.tool === k)); } }, l);
    const colorBtn = c => h("button", { class: "fb-col" + (c === color ? " on" : ""), type: "button", "data-col": c, style: "background:" + c, "aria-label": t("Colour"), onclick: () => { color = c; wrap.querySelectorAll("[data-col]").forEach(b => b.classList.toggle("on", b.dataset.col === c)); } });
    const top = h("div", { class: "fb-edbar" },
      toolBtn("pen", "✏ " + t("Draw")), toolBtn("arrow", "➜ " + t("Arrow")), toolBtn("box", "▭ " + t("Box")), toolBtn("text", "T " + t("Text")),
      h("span", { style: "display:inline-flex;gap:6px" }, ...COLORS.map(colorBtn)),
      h("button", { class: "chip", type: "button", onclick: () => { shapes.pop(); draw(); } }, "↶ " + t("Undo")),
      h("button", { class: "chip", type: "button", onclick: () => { shapes.length = 0; draw(); } }, t("Clear")));
    const bottom = h("div", { class: "fb-edbar" },
      h("span", { class: "small", style: "flex:1;min-width:10em" }, t("Draw, add arrows or boxes, or tap with T to write on the picture.")),
      h("button", { class: "btn", type: "button", onclick: () => finish(false) }, t("Skip")),
      h("button", { class: "btn primary", type: "button", onclick: () => finish(true) }, t("Done")));
    const stage = h("div", { class: "fb-edstage" }, cv);
    wrap.append(top, stage, bottom); document.body.append(wrap);
    if (fab) fab.hidden = true;
    // drawing a shape at canvas scale s (1 = image pixels)
    function paint(ctx2, W, H, sh) {
      const lw = Math.max(3, W / 160); ctx2.strokeStyle = ctx2.fillStyle = sh.c; ctx2.lineWidth = lw; ctx2.lineCap = ctx2.lineJoin = "round";
      if (sh.t === "pen") { ctx2.beginPath(); sh.p.forEach(([x, y], i) => i ? ctx2.lineTo(x * W, y * H) : ctx2.moveTo(x * W, y * H)); ctx2.stroke(); }
      else if (sh.t === "ring") { ctx2.beginPath(); ctx2.arc(sh.x * W, sh.y * H, W / 16, 0, Math.PI * 2); ctx2.stroke(); }
      else if (sh.t === "box") { ctx2.strokeRect(Math.min(sh.x, sh.x2) * W, Math.min(sh.y, sh.y2) * H, Math.abs(sh.x2 - sh.x) * W, Math.abs(sh.y2 - sh.y) * H); }
      else if (sh.t === "arrow") {
        const x1 = sh.x * W, y1 = sh.y * H, x2 = sh.x2 * W, y2 = sh.y2 * H, a = Math.atan2(y2 - y1, x2 - x1), hd = lw * 4.5;
        ctx2.beginPath(); ctx2.moveTo(x1, y1); ctx2.lineTo(x2, y2); ctx2.stroke();
        ctx2.beginPath(); ctx2.moveTo(x2, y2); ctx2.lineTo(x2 - hd * Math.cos(a - 0.45), y2 - hd * Math.sin(a - 0.45)); ctx2.lineTo(x2 - hd * Math.cos(a + 0.45), y2 - hd * Math.sin(a + 0.45)); ctx2.closePath(); ctx2.fill();
      } else if (sh.t === "text") {
        const fs = Math.round(W / 18); ctx2.font = "700 " + fs + "px system-ui, sans-serif"; ctx2.textBaseline = "top";
        const lines = String(sh.s).split("\n"); const tw = Math.max(...lines.map(l => ctx2.measureText(l).width)) + fs * 0.6;
        ctx2.fillStyle = "rgba(255,255,255,.88)"; ctx2.fillRect(sh.x * W - fs * 0.3, sh.y * H - fs * 0.2, tw, lines.length * fs * 1.25 + fs * 0.3);
        ctx2.fillStyle = sh.c; lines.forEach((l, i) => ctx2.fillText(l, sh.x * W, sh.y * H + i * fs * 1.25));
      }
    }
    function draw() { g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); shapes.concat(cur ? [cur] : []).forEach(sh => paint(g, cv.width, cv.height, sh)); }
    function fit() {
      const r = stage.getBoundingClientRect(); const k = Math.min(r.width / img.width, r.height / img.height);
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.style.width = Math.round(img.width * k) + "px"; cv.style.height = Math.round(img.height * k) + "px";
      cv.width = Math.round(img.width * k * dpr); cv.height = Math.round(img.height * k * dpr); draw();
    }
    const pos = e => { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
    cv.addEventListener("pointerdown", e => {
      e.preventDefault(); const [x, y] = pos(e);
      if (tool === "text") { textAt(e, x, y); return; }
      cv.setPointerCapture(e.pointerId);
      cur = tool === "pen" ? { t: "pen", c: color, p: [[x, y]] } : { t: tool, c: color, x, y, x2: x, y2: y };
    });
    cv.addEventListener("pointermove", e => { if (!cur) return; const [x, y] = pos(e); if (cur.t === "pen") cur.p.push([x, y]); else { cur.x2 = x; cur.y2 = y; } draw(); });
    const end = () => { if (!cur) return; const tiny = cur.t !== "pen" && Math.hypot(cur.x2 - cur.x, cur.y2 - cur.y) < 0.02; if (!tiny || cur.t === "pen") shapes.push(cur); cur = null; draw(); };
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
    function textAt(e, x, y) {
      const inp = h("textarea", { rows: 2, class: "fb-txt", placeholder: t("Write here"), style: "left:" + Math.max(8, Math.min(e.clientX, innerWidth - 276)) + "px;top:" + Math.min(e.clientY, innerHeight - 140) + "px;color:" + color });
      const ok = () => { const v = inp.value.trim(); inp.remove(); okb.remove(); if (v) { shapes.push({ t: "text", c: color, x, y, s: v }); draw(); } };
      const okb = h("button", { class: "btn primary fb-txtok", type: "button", style: "left:" + Math.max(8, Math.min(e.clientX, innerWidth - 276)) + "px;top:" + (Math.min(e.clientY, innerHeight - 140) + 64) + "px", onclick: ok }, t("OK"));
      wrap.append(inp, okb); setTimeout(() => inp.focus(), 30);
    }
    function finish(keep) {
      removeEventListener("resize", fit);
      if (!keep) { wrap.remove(); URL.revokeObjectURL(url); if (fab) fab.hidden = false; then(); return; }
      cap.shapes = shapes;
      const out = document.createElement("canvas"); out.width = img.width; out.height = img.height; const o = out.getContext("2d");
      o.drawImage(img, 0, 0); shapes.forEach(sh => paint(o, out.width, out.height, sh));
      out.toBlob(b => { cap.shot = b || cap.base; wrap.remove(); URL.revokeObjectURL(url); if (fab) fab.hidden = false; then(); }, "image/jpeg", 0.85);
    }
    img.onload = () => { fit(); addEventListener("resize", fit); };
    img.onerror = () => finish(false);
    img.src = url;
  }

  /* ---------- voice to text (Web Speech API, where the browser has it) ---------- */
  function micButton(area) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return null;
    let rec = null, base = "";
    const b = h("button", { class: "btn", type: "button", "aria-label": t("Dictate"), title: t("Dictate") }, "🎤 " + t("Dictate"));
    const stop = () => { if (rec) { try { rec.stop(); } catch { } } };
    b.onclick = () => {
      if (rec) { stop(); return; }
      rec = new SR(); rec.lang = ls(LS.lang) || navigator.language || "sv-SE"; rec.continuous = true; rec.interimResults = true;
      base = area.value ? area.value.replace(/\s*$/, " ") : "";
      rec.onresult = e => { let fin = "", tmp = ""; for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (tmp += e.results[i][0].transcript)); area.value = base + fin + tmp; };
      rec.onend = () => { rec = null; b.classList.remove("primary"); b.textContent = "🎤 " + t("Dictate"); };
      rec.onerror = e => { if (e.error === "not-allowed") ctx.toast(t("The microphone is blocked for this page.")); };
      try { rec.start(); b.classList.add("primary"); b.textContent = "■ " + t("Stop"); } catch { rec = null; }
    };
    b.stop = stop; return b;
  }

  /* ---------- writing a comment ---------- */
  const KINDS = [["bug", "Bug"], ["design", "Design"], ["text", "Text"], ["idea", "Idea"]];
  function compose(cap) {
    let kind = "bug";
    const area = h("textarea", { rows: 5, placeholder: t("What is wrong, or what would be better?"), style: "width:100%;box-sizing:border-box;font:inherit;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--fg)" });
    const name = h("input", { type: "text", value: me(), placeholder: t("Your name"), autocomplete: "name", style: "flex:1;min-width:0" });
    const kinds = h("div", { class: "row", style: "gap:6px;flex-wrap:wrap" }, KINDS.map(([k, l]) => h("button", { class: "chip" + (k === kind ? " on" : ""), type: "button", "data-k": k, onclick: e => { kind = k; kinds.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.k === k)); } }, t(l))));
    const useShot = h("input", { type: "checkbox", checked: !!cap.shot });
    const img = cap.shot ? h("img", { src: URL.createObjectURL(cap.shot), alt: t("Screenshot"), style: "width:100%;border-radius:10px;border:1px solid var(--line)" }) : null;
    // open the drawing again; the text written so far is kept
    const redraw = cap.base ? h("button", { class: "btn", type: "button", onclick: () => { const keep = { text: area.value, kind, name: name.value }; ctx.closeSheet(); annotate(cap, () => { compose(cap); const a = document.querySelector(".sheet textarea"); if (a) a.value = keep.text; }); } }, "✏ " + t("Draw on the picture")) : null;
    const note = h("div", { class: "note" });
    const mic = micButton(area);
    const send = h("button", { class: "btn primary", type: "button" }, t("Send"));
    send.onclick = async () => {
      const text = area.value.trim(); if (!text) { note.textContent = t("Write a comment first."); area.focus(); return; }
      if (!name.value.trim()) { note.textContent = t("Write your name, so we know who said what."); name.focus(); return; }
      ls(LS.name, name.value.trim()); if (mic) mic.stop();
      send.disabled = true; note.textContent = t("Sending…");
      const item = { id: Date.now().toString(36), kind, text, by: me(), view: (location.hash.slice(1) || "hem"), title: document.getElementById("pageTitle") ? document.getElementById("pageTitle").textContent : "", target: cap.target, at: cap.at,
        viewport: innerWidth + "×" + innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent, lang: window.I18N ? I18N.lang() : "", version: await appVersion(), time: new Date().toISOString() };
      try { await submit(item, useShot.checked ? cap.shot : null); ctx.closeSheet(); ctx.toast(t("Thanks! Your comment is sent.")); }
      catch (e) { queue(item); note.textContent = t("Could not send: {e}. It is saved and will be sent later.", { e: e.message || e }); send.disabled = false; }
    };
    ctx.openSheet(h("div", { class: "stack", style: "gap:10px" },
      h("h2", { style: "margin:0" }, t("Comment")),
      h("div", { class: "note" }, t("Screen: {v}", { v: (document.getElementById("pageTitle") || {}).textContent || location.hash || "#hem" }) + (cap.target && cap.target.text ? " · “" + cap.target.text.slice(0, 60) + "”" : "")),
      kinds, area,
      h("div", { class: "row", style: "gap:8px;align-items:center" }, mic, h("span", { class: "note", style: "flex:1" }, mic ? t("Or use the microphone on the keyboard.") : t("Tip: the microphone on the keyboard dictates."))),
      img ? h("div", { class: "row", style: "gap:8px;align-items:center;flex-wrap:wrap" }, h("label", { class: "row small", style: "gap:6px;align-items:center;flex:1" }, useShot, t("Attach the screenshot")), redraw) : h("div", { class: "note" }, t("No screenshot could be taken here.")), img,
      h("div", { class: "row", style: "gap:8px;align-items:center" }, h("span", { class: "small" }, t("Name")), name),
      h("div", { class: "row" }, send, h("a", { class: "btn", href: "#feedback", onclick: () => ctx.closeSheet() }, t("My comments"))), note));
    setTimeout(() => area.focus(), 50);
  }
  function b64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
  async function submit(item, shot) {
    let imgUrl = item.imgUrl || null;
    if (shot && !imgUrl) {
      const path = "feedback/" + item.time.slice(0, 10) + "-" + item.id + ".jpg";
      const r = await gh("/contents/" + path, { method: "PUT", body: { message: "Skärmbild för feedback från " + item.by, content: await b64(shot) } });
      imgUrl = r && r.content ? r.content.html_url + "?raw=true" : null; item.imgUrl = imgUrl;
    }
    const kindName = (KINDS.find(k => k[0] === item.kind) || KINDS[0])[1];
    const first = item.text.split("\n")[0];
    const body = [
      item.text, "",
      "---",
      "**Från:** " + item.by + " · **Typ:** " + kindName,
      "**Skärm:** " + (item.title || "") + " (`#" + item.view + "`)",
      item.target ? "**Element:** `" + item.target.selector + "`" + (item.target.text ? " — “" + item.target.text + "”" : "") : "**Element:** hela skärmen",
      "**Enhet:** " + item.viewport + " @" + item.dpr + "x · " + item.ua,
      "**App:** " + (item.version || "?") + " · språk " + (item.lang || "?") + " · " + item.time,
      imgUrl ? "\n![Skärmbild](" + imgUrl + ")" : "", "",
      MARK + JSON.stringify({ v: 1, by: item.by, kind: item.kind, view: item.view, target: item.target, at: item.at, viewport: item.viewport, version: item.version }) + " -->"
    ].join("\n");
    await gh("/issues", { method: "POST", body: { title: "[" + kindName + "] " + (first.length > 70 ? first.slice(0, 68) + "…" : first), body, labels: ["feedback", "status:new"] } });
    loadIssues().catch(() => { });
  }
  // comments that could not be sent wait here (without the screenshot) and go when the list is opened
  const queued = () => { try { return JSON.parse(ls(LS.queue)) || []; } catch { return []; } };
  function queue(item) { const q = queued().filter(x => x.id !== item.id); q.push(item); ls(LS.queue, JSON.stringify(q)); }
  async function flush() {
    let q = queued(); if (!q.length) return 0; let n = 0;
    for (const it of q.slice()) { try { await submit(it, null); q = q.filter(x => x.id !== it.id); ls(LS.queue, JSON.stringify(q)); n++; } catch { break; } }
    return n;
  }

  /* ---------- the list (#feedback) ---------- */
  const LABEL = { "status:new": ["New", ""], "status:working": ["Being worked on", "warn"], "status:review": ["Ready to test", "good"], "status:changes": ["Changes asked for", "warn"], done: ["Approved", "good"], dropped: ["Not done", ""] };
  let view = null, filter = "open", busy = false, openN = null, comments = {};
  async function loadComments(n) { comments[n] = await gh("/issues/" + n + "/comments?per_page=100"); return comments[n]; }
  function draw(err) {
    if (!view) return;
    const all = cached().list;
    const mine = all.filter(i => !me() || (metaOf(i).by || "") === me());
    const shown = (filter === "all" ? all : filter === "mine" ? mine : all.filter(i => i.state === "open"))
      .slice().sort((a, b) => (statusOf(b) === "status:review") - (statusOf(a) === "status:review") || String(b.updated).localeCompare(String(a.updated)));
    const q = queued();
    const seg = h("div", { class: "row", style: "gap:6px;flex-wrap:wrap" }, [["open", "Open"], ["mine", "Mine"], ["all", "All"]].map(([k, l]) => h("button", { class: "chip" + (filter === k ? " on" : ""), type: "button", onclick: () => { filter = k; draw(); } }, t(l))));
    view.replaceChildren(...[
      h("div", { class: "row", style: "gap:8px;align-items:center" },
        h("button", { class: "btn primary", type: "button", onclick: () => { location.hash = backTo; setTimeout(pick, 250); } }, "💬 " + t("New comment")),
        h("button", { class: "btn", type: "button", disabled: busy, onclick: refresh }, busy ? t("Loading…") : "↻ " + t("Update"))),
      err ? h("div", { class: "note", style: "color:var(--bad)" }, err) : null,
      q.length ? h("div", { class: "note" }, t("{n} not sent yet (will be sent on Update).", { n: q.length })) : null,
      h("div", { class: "note" }, t("When a comment is Ready to test, open the app again (pull down or reload) so you have the newest version, try it, then approve or ask for changes.")),
      seg,
      shown.length ? h("div", { class: "stack", style: "gap:8px" }, shown.map(row)) : h("div", { class: "note" }, busy ? "" : t("No comments here yet."))].filter(Boolean));
  }
  function row(i) {
    const st = statusOf(i), [lab, cls] = LABEL[st] || LABEL["status:new"], m = metaOf(i), open = openN === i.number;
    const head = h("button", { type: "button", class: "row", style: "all:unset;cursor:pointer;display:flex;gap:8px;align-items:flex-start;width:100%",
      onclick: async () => { openN = open ? null : i.number; if (!open) { markSeen(i); updateFab(); draw(); try { await loadComments(i.number); } catch { } } draw(); } },
      h("span", { class: "tag " + cls, style: "flex:none" }, t(lab)),
      h("span", { style: "flex:1;min-width:0" }, i.title.replace(/^\[[^\]]+\]\s*/, ""), h("span", { class: "note" }, " · #" + i.number + (m.by ? " · " + m.by : ""))),
      st === "status:review" && seen()[i.number] !== i.updated ? h("span", { class: "fb-dot", "aria-label": t("New") }) : null);
    const box = h("div", { class: "card", style: "padding:12px" + (st === "status:review" ? ";border-color:var(--good)" : "") }, head);
    if (!open) return box;
    const text = (i.body || "").split("\n---\n")[0];
    const list = (comments[i.number] || []).filter(c => !/^Skärmbild/.test(c.body || ""));
    box.append(h("div", { class: "stack", style: "gap:8px;margin-top:10px" },
      h("div", { style: "white-space:pre-wrap" }, text),
      m.view ? h("a", { class: "chip", href: "#" + m.view, onclick: () => flash(m.target) }, t("Show the screen")) : null,
      list.length ? h("div", { class: "stack", style: "gap:6px" }, list.map(c => {
        const fromTester = (c.body || "").includes(REPLY);
        const body = (c.body || "").replace(REPLY, "").replace(/\n---\n_Generated by \[Claude Code\][^\n]*_\s*$/, "").trim();
        return h("div", { class: "fb-c" + (fromTester ? " me" : "") }, h("div", { class: "note" }, (fromTester ? t("Tester") : "Claude / Mattias") + " · " + new Date(c.created_at).toLocaleString()), h("div", { style: "white-space:pre-wrap" }, linkify(body)));
      })) : null,
      actions(i, st)));
    return box;
  }
  function linkify(s) { const out = []; let last = 0; s.replace(/https?:\/\/[^\s)]+/g, (u, at) => { out.push(s.slice(last, at), h("a", { href: u, target: "_blank", rel: "noopener" }, u.replace(/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\//, "PR #"))); last = at + u.length; }); out.push(s.slice(last)); return out; }
  function actions(i, st) {
    const area = h("textarea", { rows: 3, placeholder: st === "done" ? t("What is still wrong?") : t("Add something, or say what should change"), style: "width:100%;box-sizing:border-box;font:inherit;padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--fg)" });
    const note = h("div", { class: "note" });
    const mic = micButton(area);
    // One send at a time: a second tap (or tapping both buttons) used to post the comment several times and could close an
    // issue right after it was reopened (mandapp-tester#8).
    let sending = false;
    const run = async (fn, ok) => { if (sending) return; sending = true; btns.forEach(b => b.disabled = true); note.textContent = t("Sending…"); try { if (mic) mic.stop(); await fn(); await loadIssues(); comments[i.number] = null; try { await loadComments(i.number); } catch { } ctx.toast(ok); draw(); } catch (e) { note.textContent = e.message || String(e); } finally { sending = false; btns.forEach(b => b.disabled = false); } };
    const say = txt => gh("/issues/" + i.number + "/comments", { method: "POST", body: { body: txt + "\n\n" + REPLY } });
    const btns = [];
    if (st === "status:review") btns.push(h("button", { class: "btn primary", type: "button", onclick: () => run(async () => {
      await say("✅ Godkänt av " + (me() || "testaren") + (area.value.trim() ? ": " + area.value.trim() : "."));
      await setLabels(i.number, i.labels, null); await gh("/issues/" + i.number, { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
    }, t("Approved. Thanks!")) }, "✓ " + t("Approve")));
    btns.push(h("button", { class: "btn", type: "button", onclick: () => {
      const txt = area.value.trim(); if (!txt) { note.textContent = t("Write what should change first."); area.focus(); return; }
      const ask = st === "status:review" || st === "done" || st === "dropped";
      run(async () => {
        await say((ask ? "🔁 Ändring önskas av " : "💬 ") + (me() || "testaren") + ": " + txt);
        if (ask) { await gh("/issues/" + i.number, { method: "PATCH", body: { state: "open" } }); await setLabels(i.number, i.labels, "status:changes"); }
      }, ask ? t("Sent. Claude will look at it again.") : t("Sent."));
    } }, st === "status:review" || st === "done" ? "↺ " + t("Ask for changes") : t("Add comment")));
    return h("div", { class: "stack", style: "gap:6px" }, area, h("div", { class: "row", style: "gap:8px;flex-wrap:wrap" }, mic, ...btns), note);
  }
  function flash(target) {
    if (!target || !target.selector) return;
    setTimeout(() => { let el = null; try { el = document.querySelector(target.selector); } catch { } if (!el) return; el.scrollIntoView({ block: "center" }); el.classList.add("fb-flash"); setTimeout(() => el.classList.remove("fb-flash"), 2400); }, 400);
  }
  async function refresh() {
    if (busy) return; busy = true; draw();
    let err = null;
    try { await flush(); await loadIssues(); if (openN) await loadComments(openN); } catch (e) { err = t("Could not load: {e}.", { e: e.message || e }); }
    busy = false; draw(err);
  }

  /* ---------- the button and setup ---------- */
  let fab = null, backTo = "hem";
  function closeAll() { if (ctx) ctx.closeSheet(); }
  function updateFab() {
    if (!fab) {
      fab = document.createElement("button"); fab.type = "button"; fab.className = "fbfab fb-skip";
      fab.onclick = () => { if (readyCount()) { location.hash = "feedback"; return; } menu(); };
      document.body.append(fab);
    }
    const v = location.hash.slice(1).split("?")[0] || "hem";
    fab.hidden = !isOn() || v === "teacher" || v === "feedback" || document.body.classList.contains("focus");
    document.body.classList.toggle("fb-on", !fab.hidden);
    const n = readyCount();
    fab.replaceChildren(h ? h("span", null, "💬") : "💬"); fab.classList.toggle("ready", !!n);
    if (n) fab.append(document.createTextNode(t("{n} to test", { n })));
    fab.setAttribute("aria-label", n ? t("{n} comments ready to test", { n }) : t("Comment on the app"));
  }
  function menu() {
    ctx.openSheet(h("div", { class: "stack", style: "gap:10px" },
      h("h2", { style: "margin:0" }, t("Tester feedback")),
      h("button", { class: "btn primary", type: "button", onclick: () => { ctx.closeSheet(); setTimeout(pick, 150); } }, "👆 " + t("Point at something and comment")),
      h("button", { class: "btn", type: "button", onclick: () => { ctx.closeSheet(); compose({ target: null, shot: null }); } }, "✍ " + t("Write a general comment")),
      h("a", { class: "btn", href: "#feedback", style: "text-align:center", onclick: () => ctx.closeSheet() }, "📋 " + t("My comments and their status"))));
  }
  // #feedback-setup?token=…&name=…&repo=… (from a link) saves it in this browser, turns the button on and removes it from the address
  function setup(qs) {
    const p = new URLSearchParams(qs || "");
    if (p.get("token")) ls(LS.token, p.get("token").trim());
    if (p.get("repo")) ls(LS.repo, p.get("repo").trim());
    if (p.get("name")) ls(LS.name, p.get("name").trim());
    if (p.get("lang")) ls(LS.lang, p.get("lang").trim());
    ls(LS.on, "1"); history.replaceState(null, "", location.pathname + "#feedback");
    if (window.dispatchEvent) window.dispatchEvent(new HashChangeEvent("hashchange"));
    ctx.toast(token() ? t("Tester feedback is on.") : t("Add a GitHub token under Settings → Tester feedback."), 3500);
  }
  function settings(c) {
    ctx = ctx || c; h = h || c.h;
    const on = h("input", { type: "checkbox", checked: ls(LS.on) === "1" });
    const name = h("input", { type: "text", value: me(), placeholder: t("Your name"), autocomplete: "name" });
    const tok = h("input", { type: "password", value: token(), placeholder: "github_pat_…", autocomplete: "off", spellcheck: "false" });
    const rp = h("input", { type: "text", value: repo(), placeholder: DEFAULT_REPO, autocomplete: "off", spellcheck: "false" });
    const note = h("div", { class: "note" }, t("The 💬 button lets a tester point at something, write or dictate a comment and follow it until it is fixed. Comments go to GitHub issues in the test repo. Uses the same repo and token as Test recordings (the token needs Issues and Contents: read and write)."));
    const save = () => { ls(LS.on, on.checked ? "1" : null); ls(LS.name, name.value.trim()); ls(LS.token, tok.value.trim()); ls(LS.repo, rp.value.trim()); updateFab(); };
    [on, name, tok, rp].forEach(x => x.onchange = save);
    const test = h("button", { class: "btn", type: "button", onclick: async () => { save(); note.textContent = t("Testing…"); try { await loadIssues(); note.textContent = t("It works. {n} comments in the repo.", { n: cached().list.length }); } catch (e) { note.textContent = e.message || String(e); } } }, t("Test"));
    return h("div", { class: "stack", style: "gap:6px" },
      h("label", { class: "lbl" }, t("Tester feedback")),
      h("label", { class: "row small", style: "gap:6px;align-items:center" }, on, t("Show the feedback button (💬)")),
      h("label", { class: "small" }, t("Name on comments")), name,
      h("label", { class: "small" }, "GitHub repo"), rp, h("label", { class: "small" }, "GitHub token"), tok,
      h("div", { class: "row" }, test), note);
  }

  const css = document.createElement("style");
  css.textContent = ".fbfab{position:fixed;z-index:19;right:calc(14px + env(safe-area-inset-right, 0px));bottom:calc(136px + env(safe-area-inset-bottom, 0px));display:flex;align-items:center;gap:6px;height:44px;min-width:44px;box-sizing:border-box;padding:0 10px;border-radius:999px;background:var(--surface);color:var(--fg);border:1px solid var(--line);box-shadow:0 6px 16px -6px rgba(10,20,40,.45);font:inherit;font-weight:600;font-size:.86rem;cursor:pointer;justify-content:center}"
    + ".fbfab span{font-size:1.2rem;line-height:1}.fbfab.ready{background:var(--good);color:#fff;border-color:transparent}"
    + "@media (min-width:600px){.fbfab{right:calc(50% - 280px + 17px)}}"
    + "body.fb-on .app{padding-bottom:calc(196px + env(safe-area-inset-bottom, 0px))}"
    + ".fb-layer{position:fixed;inset:0;z-index:1000;cursor:crosshair;background:rgba(10,20,40,.06)}"
    + ".fb-hl{position:fixed;z-index:1001;pointer-events:none;border:3px solid #E53935;border-radius:6px;box-shadow:0 0 0 9999px rgba(10,20,40,.18)}"
    + ".fb-bar{position:fixed;z-index:1002;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top, 0px));display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 24px);box-sizing:border-box;padding:8px 12px;border-radius:14px;background:var(--fg);color:var(--bg);font-weight:600;font-size:.9rem;box-shadow:0 8px 20px -8px rgba(0,0,0,.5)}"
    + ".fb-dot{width:10px;height:10px;border-radius:50%;background:var(--good);flex:none;margin-top:6px}"
    + ".fb-c{padding:8px 10px;border-radius:10px;background:var(--sunk)}.fb-c.me{background:var(--accent-soft)}"
    + ".fb-flash{outline:3px solid #E53935 !important;outline-offset:3px;transition:outline-color .3s}"
    + ".fb-ed{position:fixed;inset:0;z-index:1003;display:flex;flex-direction:column;background:rgba(10,14,22,.94);padding:calc(8px + env(safe-area-inset-top, 0px)) 8px calc(8px + env(safe-area-inset-bottom, 0px));box-sizing:border-box;gap:8px}"
    + ".fb-edbar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;color:#fff}.fb-edbar .chip{background:#2a3242;color:#fff}.fb-edbar .chip.on{background:#fff;color:#111}"
    + ".fb-edstage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center}.fb-cv{touch-action:none;border-radius:8px;box-shadow:0 0 0 1px rgba(255,255,255,.25);background:#fff}"
    + ".fb-col{width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.5);padding:0;cursor:pointer}.fb-col.on{border-color:#fff;box-shadow:0 0 0 2px #fff}"
    + ".fb-txt{position:fixed;z-index:1004;width:min(70vw,260px);transform:translate(-4px,-4px);font:700 16px system-ui,sans-serif;padding:6px 8px;border-radius:8px;border:2px solid currentColor;background:#fff}.fb-txtok{position:fixed;z-index:1004;padding:6px 14px}"
    + ".tag.good{background:var(--good-soft);color:var(--good)}.tag.warn{background:var(--warn-soft);color:var(--warn)}";
  document.head.append(css);

  window.addEventListener("hashchange", () => { const v = location.hash.slice(1).split("?")[0]; if (v && !/^feedback/.test(v)) backTo = location.hash.slice(1); setTimeout(updateFab, 0); });
  window.addEventListener("langchange", () => setTimeout(updateFab, 0));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && isOn() && Date.now() - (cached().at || 0) > 5 * 60000) loadIssues().catch(() => { }); });

  Mandapp.feedback = { on: isOn, settings, pick, compose, load: loadIssues, enabled: true };
  Mandapp.modules.register({
    id: "feedback",
    views: [
      { id: "feedback", title: "Tester feedback", render(el, qs, c) { ctx = c; h = c.h; view = el; el.classList.add("stack"); draw(); if (isOn() && Date.now() - (cached().at || 0) > 30000) refresh(); } },
      { id: "feedback-setup", title: "Tester feedback", render(el, qs, c) { ctx = c; h = c.h; setup(qs); } }
    ],
    init(c) { ctx = c; h = c.h; updateFab(); if (isOn()) { flush().catch(() => { }); loadIssues().catch(() => { }); } }
  });

  I18N.add("zh", {
    "Draw": "画", "Arrow": "箭头", "Box": "方框", "Undo": "撤销", "Clear": "清除", "Skip": "跳过", "Done": "完成", "Colour": "颜色", "Write here": "在这里写", "OK": "好",
    "Draw, add arrows or boxes, or tap with T to write on the picture.": "可以画线、加箭头或方框，或用 T 点一下在图上写字。", "Draw on the picture": "在图上画",
    "Tester feedback": "测试反馈", "Tap what you want to comment on": "点一下你想评论的地方", "Whole screen": "整个屏幕", "Cancel": "取消",
    "Dictate": "语音输入", "Stop": "停止", "The microphone is blocked for this page.": "此页面的麦克风被禁用了。",
    "Bug": "错误", "Design": "设计", "Text": "文字", "Idea": "想法", "What is wrong, or what would be better?": "哪里有问题，或者怎样会更好？",
    "Your name": "你的名字", "Screenshot": "截图", "Send": "发送", "Write a comment first.": "请先写评论。", "Write your name, so we know who said what.": "请写上你的名字，这样我们知道是谁说的。",
    "Sending…": "发送中…", "Thanks! Your comment is sent.": "谢谢！评论已发送。", "Could not send: {e}. It is saved and will be sent later.": "发送失败：{e}。已保存，稍后会发送。",
    "Comment": "评论", "Screen: {v}": "页面：{v}", "Or use the microphone on the keyboard.": "也可以用键盘上的麦克风。", "Tip: the microphone on the keyboard dictates.": "提示：键盘上的麦克风可以语音输入。",
    "Attach the screenshot": "附上截图", "No screenshot could be taken here.": "这里无法截图。", "Name": "名字", "My comments": "我的评论",
    "New": "新", "Being worked on": "处理中", "Ready to test": "可以测试", "Changes asked for": "要求修改", "Approved": "已通过", "Not done": "不做",
    "New comment": "新评论", "Update": "更新", "Loading…": "加载中…", "{n} not sent yet (will be sent on Update).": "{n} 条还没发送（点“更新”时发送）。",
    "When a comment is Ready to test, open the app again (pull down or reload) so you have the newest version, try it, then approve or ask for changes.": "评论显示“可以测试”时，请重新打开应用（下拉或刷新）获取最新版本，试一试，然后通过或要求修改。",
    "Open": "未完成", "Mine": "我的", "All": "全部", "No comments here yet.": "这里还没有评论。", "Show the screen": "打开这个页面", "Tester": "测试者",
    "What is still wrong?": "还有什么问题？", "Add something, or say what should change": "补充内容，或说明应该怎么改", "Approved. Thanks!": "已通过，谢谢！", "Approve": "通过",
    "Write what should change first.": "请先写应该改什么。", "Sent. Claude will look at it again.": "已发送，Claude 会再看一下。", "Sent.": "已发送。", "Ask for changes": "要求修改", "Add comment": "添加评论",
    "Could not load: {e}.": "无法加载：{e}。", "{n} to test": "{n} 个待测试", "{n} comments ready to test": "{n} 条评论可以测试", "Comment on the app": "评论这个应用",
    "Point at something and comment": "指出某处并评论", "Write a general comment": "写一条总体评论", "My comments and their status": "我的评论和状态",
    "Tester feedback is on.": "测试反馈已开启。", "Add a GitHub token under Settings → Tester feedback.": "请在 设置 → 测试反馈 中添加 GitHub 令牌。",
    "The 💬 button lets a tester point at something, write or dictate a comment and follow it until it is fixed. Comments go to GitHub issues in the test repo. Uses the same repo and token as Test recordings (the token needs Issues and Contents: read and write).": "💬 按钮让测试者指出某处、写下或说出评论，并跟进直到修好。评论会成为测试仓库里的 GitHub issue。使用与测试录音相同的仓库和令牌（令牌需要 Issues 和 Contents 的读写权限）。",
    "Testing…": "测试中…", "It works. {n} comments in the repo.": "可以用。仓库里有 {n} 条评论。", "Test": "测试", "Show the feedback button (💬)": "显示反馈按钮（💬）", "Name on comments": "评论署名",
    "the token may not do this (it needs Issues and Contents: read and write)": "令牌没有权限（需要 Issues 和 Contents 的读写权限）"
  });
})();
