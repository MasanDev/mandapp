/* Accounts and the AI quota (Supabase). Only active when core/config.js names a backend; otherwise the app runs as before
   with the learner's own keys.

   Sign-in: "Continue with Google" (Supabase OAuth, back with tokens in the URL hash), or the learner types an e-mail address and gets an e-mail with a 6-digit code and a link. The code is the main way,
   because on a phone the link often opens in another browser than the installed app. The link also works (tokens arrive in
   the URL hash and are picked up here before the router runs).

   AI: every Claude call goes to the Edge Function "ai" and every Azure read-aloud call to "tts" (supabase/functions), which
   check the quota and hold the real keys. The published app has no own-key option (Mattias 2026-12-05); own keys exist only
   in the personal copy without a backend.

   Mandapp.account: enabled, signedIn(), email(), userId(), sendCode(email), verify(email, code), signOut(), token(),
   ai(body, tier, opts), tts({ text, voice, style, rate }), quota(fresh), lastQuota(), deleteAccount(), ownKeyAllowed(),
   settingsBox(app), msg(error), rest(path, opts). Fires window event "mandapp-account" when the sign-in state changes. */
(function () {
  "use strict";
  const C = window.MANDAPP_CONFIG || {};
  const URL0 = String(C.supabaseUrl || "").replace(/\/+$/, ""), ANON = C.supabaseAnonKey || "";
  const enabled = !!(URL0 && ANON);
  const LS = "mandapp-session", LS_EMAIL = "mandapp-signin-email";
  const tr = (s, v) => (window.t ? window.t(s, v) : s);
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return ""; };

  if (window.I18N) I18N.add("zh", {
    "Account": "账户", "Privacy policy": "隐私政策", "What is Mandapp?": "Mandapp 是什么？", "Continue with Google": "使用 Google 继续", "or with your e-mail": "或使用电子邮箱", "E-mail": "电子邮箱", "Send sign-in code": "发送登录验证码", "Code from the e-mail": "邮件里的验证码", "Sign in": "登录", "Signing in…": "正在登录…", "Sending…": "正在发送…",
    "Signed in": "已登录", "Sign out": "退出登录", "Delete account": "删除账户", "Tap again to delete the account for good": "再点一次，永久删除账户",
    "Signed in as {email}": "已登录：{email}", "AI today": "今天的 AI 额度", "AI this month": "本月的 AI 额度", "Loading your AI quota…": "正在加载 AI 额度…", "Could not load the quota.": "无法加载额度。",
    "Your account has no AI limit.": "你的账户没有 AI 限额。",
    "Learn to speak Chinese for real: shadowing, listening and a teacher that knows your words.": "真正学会说中文：跟读、听力，还有一位了解你词汇的老师。", "Your words, reviews and progress are saved on your account and follow you to new devices.": "你的词汇、复习和进度保存在账户里，换设备也能继续。",
    "Free account with a daily AI quota for texts, the teacher and natural voices. We store your e-mail address, how much AI you use, and your words and progress so they follow you between devices.": "免费账户，每天有一定的 AI 额度，可用于文章、老师和自然语音。我们保存你的邮箱、AI 用量，以及你的词汇和进度，方便在设备之间同步。",
    "We sent a 6-digit code to {email}. Type it below (or open the link in the e-mail on this device).": "我们已把 6 位验证码发到 {email}。请在下面输入（或在这台设备上打开邮件里的链接）。",
    "The quota counts what the AI costs: short tasks use little, long texts and the teacher more.": "额度按 AI 的实际成本计算：短任务用得少，长文章和老师用得多。",
    "The account and the data on it are deleted. This browser still has a copy of your words.": "账户及其数据已删除。这个浏览器里仍有你词汇的副本。", "Could not delete the account.": "无法删除账户。", "The sign-in did not work.": "登录失败。",
    "Sign in again to use the AI.": "请重新登录后再使用 AI。",
    "That does not look like an e-mail address.": "这看起来不像邮箱地址。", "The code is wrong or has expired. Ask for a new one.": "验证码错误或已过期，请重新获取。",
    "Mandapp is in a closed beta right now. Ask Mattias for an invite.": "Mandapp 目前是封闭测试，请向 Mattias 申请邀请。", "Too many e-mails in a short time. Wait a few minutes and try again.": "短时间内邮件太多，请等几分钟再试。",
    "Could not reach the Mandapp server. Check your connection.": "无法连接 Mandapp 服务器，请检查网络。", "The AI is not set up on the server yet.": "服务器上还没有设置 AI。",
    "The request is too large (try a smaller photo or a shorter text).": "请求太大（请换一张小一点的照片或短一点的文字）。", "The AI is busy. Try again in a moment.": "AI 正忙，请稍后再试。",
    "The AI service is not available right now. Try again later.": "AI 服务暂时不可用，请稍后再试。", "No AI quota left.": "AI 额度已用完。",
    "This account cannot use the AI.": "这个账户不能使用 AI。", "The free AI is paused for a while.": "免费 AI 暂停一段时间。", "Too many AI requests in a short time. Wait a minute.": "短时间内 AI 请求太多，请等一分钟。",
    "You have used today's free AI quota. It fills up again tomorrow.": "今天的免费 AI 额度已用完，明天会恢复。", "You have used this month's free AI quota. It fills up again next month.": "本月的免费 AI 额度已用完，下个月会恢复。",
    "Today's free AI quota for this network is used up. It fills up again tomorrow.": "这个网络今天的免费 AI 额度已用完，明天会恢复。", "The free AI is very busy today. Try again tomorrow.": "免费 AI 今天很忙，请明天再试。",
    "The free AI for this month is used up for everyone. It opens again next month.": "本月所有人的免费 AI 都已用完，下个月重新开放。",
    "Natural Azure voices come with your account and count in the AI quota.": "自然的 Azure 语音随账户提供，计入 AI 额度。", "Sign in (Account above) to get natural voices. Until then the device voice is used.": "登录（上面的账户）后可使用自然语音。在此之前使用设备自带的语音。"
  });
  let ses = null; try { ses = JSON.parse(ls(LS) || "null"); } catch { ses = null; }
  let refreshing = null, last = null, linkError = "";

  function claims(tok) {
    try { const p = tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(decodeURIComponent(escape(atob(p + "===".slice((p.length + 3) % 4))))); } catch { return {}; }
  }
  function setSession(s) {
    if (s && s.access_token) {
      const c = claims(s.access_token);
      ses = { access_token: s.access_token, refresh_token: s.refresh_token || (ses && ses.refresh_token) || "",
        expires_at: +s.expires_at || (c.exp ? +c.exp : Math.floor(Date.now() / 1000) + (+s.expires_in || 3600)),
        user: { id: (s.user && s.user.id) || c.sub || "", email: (s.user && s.user.email) || c.email || "" } };
      ls(LS, JSON.stringify(ses));
    } else { ses = null; ls(LS, null); last = null; }
    window.dispatchEvent(new CustomEvent("mandapp-account", { detail: { signedIn: !!ses } }));
  }

  // the e-mail link: #access_token=…&refresh_token=…&expires_at=…&type=magiclink (or #error=…&error_description=…)
  if (enabled && /(^#|&)(access_token|error_description)=/.test(location.hash)) {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get("access_token")) setSession({ access_token: p.get("access_token"), refresh_token: p.get("refresh_token"), expires_at: p.get("expires_at"), expires_in: p.get("expires_in") });
    else linkError = p.get("error_description") || "The link did not work.";
    history.replaceState(null, "", location.pathname + location.search + "#hem");
  }

  async function auth(path, body, bearer) {
    let r; try {
      r = await fetch(URL0 + "/auth/v1/" + path, { method: "POST", headers: Object.assign({ apikey: ANON, "content-type": "application/json" }, bearer ? { authorization: "Bearer " + bearer } : {}), body: JSON.stringify(body || {}) });
    } catch { throw { code: "network" }; }
    let j = null; try { j = await r.json(); } catch { }
    if (!r.ok) {
      const m = (j && (j.msg || j.message || j.error_description || j.error)) || "";
      if (r.status === 429) throw { code: "too_many", detail: m };
      if (/signups? not allowed|signup is disabled/i.test(m)) throw { code: "closed_beta" };
      if (/expired|invalid/i.test(m)) throw { code: "bad_code" };
      throw { code: "auth_error", detail: m || "HTTP " + r.status };
    }
    return j;
  }
  const redirectTo = () => location.origin + location.pathname;

  async function sendCode(email) {
    email = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw { code: "bad_email" };
    await auth("otp?redirect_to=" + encodeURIComponent(redirectTo()), { email, create_user: true });
    ls(LS_EMAIL, email); return true;
  }
  // Google: Supabase sends the learner to Google and back to the app with the tokens in the URL hash (picked up above)
  function google() { location.href = URL0 + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(redirectTo()); }
  async function verify(email, code) {
    const j = await auth("verify", { type: "email", email: String(email).trim().toLowerCase(), token: String(code).replace(/\D/g, "") });
    setSession(j); return true;
  }
  async function token() {
    if (!ses) return "";
    if (ses.expires_at - 60 > Date.now() / 1000) return ses.access_token;
    if (!refreshing) refreshing = auth("token?grant_type=refresh_token", { refresh_token: ses.refresh_token })
      .then(j => { setSession(j); return ses.access_token; })
      .catch(e => { if (e && e.code !== "network") setSession(null); throw e.code === "network" ? e : { code: "signin" }; })
      .finally(() => { refreshing = null; });
    return refreshing;
  }
  async function signOut() {
    // send what has not been synced yet (core/sync.js), at most a few seconds
    if (ses && window.Mandapp && Mandapp.sync) { try { await Mandapp.sync.flush(); } catch { } }
    const tok = ses && ses.access_token; setSession(null);
    if (tok) auth("logout", {}, tok).catch(() => { });
  }

  // a call to one of our Edge Functions; errors come back as { code, reason?, detail? }
  async function fn(name, opts) {
    const tok = await token(); if (!tok) throw { code: "signin" };
    let r; try {
      r = await fetch(URL0 + "/functions/v1/" + name, Object.assign({ headers: { apikey: ANON, authorization: "Bearer " + tok, "content-type": "application/json" } }, opts));
    } catch { throw { code: "network" }; }
    const q = r.headers.get("x-quota"); if (q) { try { last = JSON.parse(q); } catch { } }
    if (r.ok) return r;
    let j = null; try { j = await r.json(); } catch { }
    const e = (j && j.error) || {};
    if (r.status === 401) { if (e.type === "auth") setSession(null); throw { code: "signin" }; }
    if (e.type === "quota") { if (e.quota) last = e.quota; throw { code: "quota", reason: e.reason, detail: e.message }; }
    throw { code: e.type || (r.status >= 500 ? "upstream_error" : "bad_request"), detail: e.message || "", status: r.status };
  }

  // a database function through PostgREST (/rest/v1/rpc/<name>) as the signed-in learner; the database rules decide what it may do
  async function rpc(name, args) {
    const tok = await token(); if (!tok) throw { code: "signin" };
    let r; try {
      r = await fetch(URL0 + "/rest/v1/rpc/" + name, { method: "POST", headers: { apikey: ANON, authorization: "Bearer " + tok, "content-type": "application/json" }, body: JSON.stringify(args || {}) });
    } catch { throw { code: "network" }; }
    if (r.status === 401) throw { code: "signin" };
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch { }
    if (!r.ok) throw { code: r.status >= 500 ? "upstream_error" : "bad_request", detail: (j && (j.message || j.hint)) || txt.slice(0, 200), status: r.status };
    return j;
  }

  // Claude through the server: the same Messages body as a direct call; the server picks the model from the tier
  async function ai(body, tier, opts) {
    const b = Object.assign({}, body); delete b.model;
    const r = await fn("ai", { method: "POST", body: JSON.stringify({ body: b, tier: tier || "quick", betas: (opts && opts.betas) || [] }) });
    const j = await r.json();
    if (window.Mandapp && Mandapp.telemetry) Mandapp.telemetry.capture("ai_call", { tier: tier || "quick" });
    return j;
  }
  async function tts(p) {
    const r = await fn("tts", { method: "POST", body: JSON.stringify({ text: p.text, voice: p.voice, style: p.style || "", rate: p.rate || 0 }) });
    return await r.arrayBuffer();
  }
  async function quota(fresh) {
    if (!ses) return null;
    if (last && !fresh) return last;
    const r = await fn("account", { method: "GET" }); const j = await r.json();
    last = j.quota; return last;
  }
  // PostgREST (tables and RPCs under RLS, as the signed-in learner): rest("user_interests?select=*") or
  // rest("rpc/name", { method: "POST", body: JSON.stringify({...}) }). Returns parsed JSON (null for an empty answer).
  async function rest(path, opts) {
    const tok = await token(); if (!tok) throw { code: "signin" };
    const o = Object.assign({ method: "GET" }, opts || {});
    o.headers = Object.assign({ apikey: ANON, authorization: "Bearer " + tok, "content-type": "application/json" }, (opts && opts.headers) || {});
    let r; try { r = await fetch(URL0 + "/rest/v1/" + String(path).replace(/^\/+/, ""), o); } catch { throw { code: "network" }; }
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch { j = null; }
    if (r.status === 401) throw { code: "signin" };
    if (!r.ok) throw { code: "rest_error", status: r.status, detail: (j && (j.message || j.hint)) || txt.slice(0, 200) };
    return j;
  }
  async function deleteAccount() {
    await fn("account", { method: "POST", body: JSON.stringify({ action: "delete" }) });
    if (window.Mandapp && Mandapp.sync && Mandapp.sync.forget) await Mandapp.sync.forget();
    setSession(null);
  }

  const MSG = {
    signin: "Sign in again to use the AI.",
    bad_email: "That does not look like an e-mail address.",
    bad_code: "The code is wrong or has expired. Ask for a new one.",
    closed_beta: "Mandapp is in a closed beta right now. Ask Mattias for an invite.",
    too_many: "Too many e-mails in a short time. Wait a few minutes and try again.",
    network: "Could not reach the Mandapp server. Check your connection.",
    auth_error: "The sign-in did not work.",
    not_configured: "The AI is not set up on the server yet.",
    too_large: "The request is too large (try a smaller photo or a shorter text).",
    rate_limited: "The AI is busy. Try again in a moment.",
    upstream_error: "The AI service is not available right now. Try again later."
  };
  const QMSG = {
    blocked: "This account cannot use the AI.",
    paused: "The free AI is paused for a while.",
    rate: "Too many AI requests in a short time. Wait a minute.",
    user_day: "You have used today's free AI quota. It fills up again tomorrow.",
    user_month: "You have used this month's free AI quota. It fills up again next month.",
    ip_day: "Today's free AI quota for this network is used up. It fills up again tomorrow.",
    global_day: "The free AI is very busy today. Try again tomorrow.",
    global_month: "The free AI for this month is used up for everyone. It opens again next month."
  };
  function msg(e) {
    if (e && e.code === "quota") return tr(QMSG[e.reason] || "No AI quota left.");
    const m = MSG[e && e.code]; if (!m) return "";
    return tr(m) + (e.detail && e.code === "auth_error" ? " (" + String(e.detail).slice(0, 200) + ")" : "");
  }

  /* ---------- Settings → Account ---------- */
  function meter(label, share) {
    const pct = Math.round(Math.min(1, share || 0) * 100);
    return [h("div", { class: "progress" }, h("span", null, tr(label)), h("span", null, pct + " %")),
      h("div", { class: "bar", role: "progressbar", "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100 }, h("i", { style: "width:" + pct + "%" + (pct >= 90 ? ";background:var(--warn,#C2410C)" : "") }))];
  }
  // a small element builder (the app's own h() is not defined yet when the sign-in page is drawn)
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v; else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
    return e;
  }
  // Settings (我) → Account: only shown when signed in (the sign-in itself is its own page, below)
  function settingsBox(app) {
    return ses ? h("div", { class: "stack", style: "gap:8px" }, ...signedInView(app)) : null;
  }
  function signInView() {
    const note = h("div", { class: "note" }, linkError ? tr(linkError) : tr("Free account with a daily AI quota for texts, the teacher and natural voices. We store your e-mail address, how much AI you use, and your words and progress so they follow you between devices."));
    const email = h("input", { type: "email", id: "accEmail", value: ls(LS_EMAIL), placeholder: "you@example.com", autocomplete: "email", inputmode: "email" });
    const code = h("input", { type: "text", id: "accCode", placeholder: "123456", autocomplete: "one-time-code", inputmode: "numeric", maxlength: "10" });
    const codeBox = h("div", { class: "stack", style: "gap:8px" }, h("label", { class: "lbl", for: "accCode" }, tr("Code from the e-mail")), code,
      h("button", { class: "btn primary", type: "button", onclick: async ev => {
        const b = ev.currentTarget; b.disabled = true; note.textContent = tr("Signing in…");
        try { await verify(email.value, code.value); }
        catch (e) { note.textContent = msg(e) || tr("The sign-in did not work."); b.disabled = false; }
      } }, tr("Sign in")));
    codeBox.hidden = !ls(LS_EMAIL);
    const send = h("button", { class: "btn" + (codeBox.hidden ? " primary" : ""), type: "button", onclick: async ev => {
      const b = ev.currentTarget; b.disabled = true; note.textContent = tr("Sending…");
      try { await sendCode(email.value); codeBox.hidden = false; b.classList.remove("primary"); note.textContent = tr("We sent a 6-digit code to {email}. Type it below (or open the link in the e-mail on this device).", { email: email.value.trim() }); code.focus(); }
      catch (e) { note.textContent = msg(e) || tr("The sign-in did not work."); }
      b.disabled = false;
    } }, tr("Send sign-in code"));
    linkError = "";
    // Google's sign-in button: white, the multicolour G, "Continue with Google" (Google's branding rules)
    const g = h("button", { class: "btn", type: "button", style: "display:flex;align-items:center;justify-content:center;gap:10px;background:#fff;color:#1f1f1f;border:1px solid #747775", onclick: google });
    g.innerHTML = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
    g.append(h("span", null, tr("Continue with Google")));
    return [g, h("div", { class: "note", style: "text-align:center" }, tr("or with your e-mail")),
      h("label", { class: "lbl", for: "accEmail" }, tr("E-mail")), email, send, codeBox, note,
      h("div", { class: "note" }, tr("Your words, reviews and progress are saved on your account and follow you to new devices."), " ", privacyLink())];
  }
  // privacy.html sits next to the app in both the published build and the personal copy
  function privacyLink() { return h("a", { href: "./privacy.html", class: "login-privacy" }, tr("Privacy policy")); }
  function signedInView(app) {
    const meters = h("div", { class: "stack", style: "gap:6px" }, h("div", { class: "note" }, tr("Loading your AI quota…")));
    quota(true).then(q => {
      if (!q) return;
      if (q.unlimited) { meters.replaceChildren(h("div", { class: "note" }, tr("Your account has no AI limit."))); return; }
      meters.replaceChildren(...meter("AI today", q.day), ...meter("AI this month", q.month),
        ...(q.ok ? [] : [h("div", { class: "banner" }, tr(QMSG[q.reason] || "No AI quota left."))]));
    }).catch(e => meters.replaceChildren(h("div", { class: "note" }, msg(e) || tr("Could not load the quota."))));
    let armed = false;
    const del = h("button", { class: "btn", type: "button", onclick: async ev => {
      const b = ev.currentTarget;
      if (!armed) { armed = true; b.textContent = tr("Tap again to delete the account for good"); setTimeout(() => { armed = false; b.textContent = tr("Delete account"); }, 6000); return; }
      b.disabled = true;
      try { await deleteAccount(); app.closeSheet(); app.toast(tr("The account and the data on it are deleted. This browser still has a copy of your words.")); }
      catch (e) { app.toast(msg(e) || tr("Could not delete the account.")); b.disabled = false; }
    } }, tr("Delete account"));
    return [h("div", null, tr("Signed in as {email}", { email: (ses.user && ses.user.email) || "?" })), meters,
      h("div", { class: "note" }, tr("The quota counts what the AI costs: short tasks use little, long texts and the teacher more.")),
      h("div", { class: "note" }, privacyLink()),
      h("div", { class: "row" }, h("button", { class: "btn", type: "button", onclick: () => { app.closeSheet(); signOut(); } }, tr("Sign out")), del)];
  }
  // the learner's own keys exist only in the personal copy (no backend); the published app always uses the account
  function ownKeyAllowed() { return !enabled; }

  /* ---------- the sign-in page ----------
     With a backend the app starts on its own sign-in page: nothing else (tabs, 我, the teacher button) is shown until the
     learner is signed in. Signing out brings the page back. */
  let page = null;
  function drawPage() {
    if (!enabled) return;
    document.documentElement.classList.toggle("signed-out", !ses);
    if (ses) { if (page) { page.remove(); page = null; } return; }
    if (!document.body) return;
    if (!page) { page = h("section", { class: "login-page", role: "main", "aria-label": tr("Sign in") }); document.body.append(page); }
    page.replaceChildren(h("div", { class: "login-in stack" },
      h("img", { class: "login-logo", src: "icon.svg", alt: "" }),
      h("h1", null, "Mandapp"),
      h("p", { class: "login-tag" }, tr("Learn to speak Chinese for real: shadowing, listening and a teacher that knows your words.")),
      ...signInView(),
      // the landing page is the site's start page in the published build (tools/write-config.mjs); not in the personal copy
      /\/app(\.html)?$/.test(location.pathname) ? h("a", { class: "login-about", href: "./?about" }, tr("What is Mandapp?")) : null));
  }
  if (enabled) {
    const css = document.createElement("style");
    css.textContent = `html.signed-out body{overflow:hidden}
html.signed-out .app,html.signed-out nav.tabs,html.signed-out #btnSettings,html.signed-out .teacher-fab,html.signed-out .fb-fab{visibility:hidden}
.login-page{position:fixed;inset:0;z-index:1000;overflow:auto;background:var(--bg,#EDF0F4);color:var(--fg,#172033);display:flex;justify-content:center;padding:max(6vh,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom))}
.login-in{width:100%;max-width:420px;gap:10px}
.login-logo{width:64px;height:64px;border-radius:16px;margin:8px 0 2px}
.login-page h1{margin:0;font-size:2rem}
.login-tag{margin:0 0 10px;color:var(--muted,#5A6477)}
.login-about{align-self:center;margin-top:14px;font-size:.9rem;color:var(--muted,#5A6477)}`;
    document.head.append(css);
    document.documentElement.classList.toggle("signed-out", !ses);
    if (document.body) drawPage(); else document.addEventListener("DOMContentLoaded", drawPage);
    let wasIn = !!ses;   // a token refresh fires the event too: only greet on a real sign-in
    window.addEventListener("mandapp-account", () => {
      drawPage();
      if (ses && !wasIn && window.Mandapp && Mandapp.app) Mandapp.app.toast(tr("Signed in"));
      wasIn = !!ses;
    });
    window.addEventListener("langchange", () => { if (page) drawPage(); });
  }

  window.Mandapp = Object.assign(window.Mandapp || {}, { account: {
    enabled, signedIn: () => !!ses, email: () => (ses && ses.user && ses.user.email) || "", userId: () => (ses && ses.user && ses.user.id) || "",
    sendCode, verify, google, signOut, token, ai, tts, rpc, quota, lastQuota: () => last, deleteAccount, ownKeyAllowed, settingsBox, msg, rest, env: C.env || ""
  } });
})();
