/* The teacher's comment at the top of the start screen. It only appears when something is new: at most once a day,
   and only if you have studied since the last comment. Claude (fast model) writes 2–3 sentences from the activity log,
   the week plan and the profile. The comment stays until you close it. Without an API key nothing is shown. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "mandapp-teacher-v1";
  let ctx = null, busy = false;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch { return {}; } };
  const save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { } window.dispatchEvent(new Event("teachernote")); };
  // a fingerprint of everything done so far: a new comment is only worth writing if it changed
  function signature() { const all = Mandapp.activity.all(); let n = 0; for (const v of Object.values(all)) for (const x of Object.values(v)) n += x; return Object.keys(all).length + ":" + n; }

  async function maybeWrite() {
    if (busy || !ctx || !ctx.hasClaude()) return;
    const d = load(); const today = Mandapp.activity.day(); const sig = signature();
    if (d.date === today || d.sig === sig || sig.endsWith(":0")) return;
    busy = true;
    try {
      const types = new Map(Mandapp.modules.activityTypes().map(a => [a.type, a]));
      const name = k => (types.get(k) || {}).label || k;
      const fmt = o => Object.entries(o || {}).map(([k, n]) => name(k) + ": " + n).join(", ") || "nothing";
      const all = Mandapp.activity.all();
      const yesterday = Mandapp.activity.day(Date.now() - 86400000);
      const plan = Mandapp.week ? Mandapp.week.plan() : null; const week = Mandapp.activity.thisWeek();
      const goals = plan ? plan.goals.map(g => name(g.type) + " " + (week[g.type] || 0) + "/" + g.target).join(", ") : "";
      const last7 = Object.entries(all).filter(([k]) => k >= Mandapp.activity.day(Date.now() - 7 * 86400000)).length;
      const lang = I18N.lang() === "zh" ? "simple Simplified Chinese at the learner's level" : "English";
      const j = await ctx.claude(`You are the learner's Chinese teacher inside a study app. Write a short comment for the start screen.
${ctx.profileSummary()}.
Today so far: ${fmt(all[today])}. Yesterday: ${fmt(all[yesterday])}. Days with study in the last 7 days: ${last7}.
This week's exercises (done/target): ${goals || "no plan"}. Days studied this week: ${Mandapp.week ? Mandapp.week.daysStudied() : "?"} of ${plan ? plan.days : "?"}.
Your previous comment (do not repeat it): ${d.text || "none"}.
Write 2–3 sentences in ${lang}: notice something concrete they did, and suggest the single most useful next step today based on what is behind in the week plan and their focus. Warm and direct, no exclamation overload, no generic praise.
Answer only with JSON: {"comment":"...","link":"one of: ova, lyssna, hor, amne, repetera, idiom, or empty"}`, { modelTier: "quick" });
      const text = String((j && j.comment) || "").trim();
      if (text) { save({ date: today, sig, text, link: (j.link || "").replace(/[^a-z]/g, ""), lang: I18N.lang(), seen: false }); if (location.hash === "" || location.hash.startsWith("#hem")) ctx.refreshHome(); }
    } catch (e) { console.warn("teacher", e); save(Object.assign(load(), { date: today })); }
    finally { busy = false; }
  }

  function home(el, c) {
    ctx = c; const h = c.h; const d = load();
    maybeWrite();
    if (!d.text || d.seen) return false;
    const LINKS = { ova: "Shadow", lyssna: "Listen first", hor: "Tone pairs", tonpar: "Tone pairs", amne: "Topic", repetera: "Review", idiom: "Idiom of the day" };
    el.append(h("div", { class: "card stack", style: "gap:6px;border-left:4px solid var(--accent, #2346A8)" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:center" },
        h("span", { class: "lbl" }, t("From your teacher")),
        h("button", { class: "chip", type: "button", "aria-label": t("Close"), onclick: () => { save(Object.assign(load(), { seen: true })); el.remove(); } }, "×")),
      h("div", { "data-noi18n": "" }, d.text),
      d.link && LINKS[d.link] ? h("a", { class: "btn", href: "#" + d.link, style: "text-decoration:none;text-align:center;align-self:flex-start", onclick: () => save(Object.assign(load(), { seen: true })) }, t(LINKS[d.link]) + " ›") : null));
  }

  // the corner teacher button (teacher-chat.js) shows "New tip" while a comment is unread
  Mandapp.teacherNote = { hasNew: () => { const d = load(); return !!(d.text && !d.seen); } };
  Mandapp.modules.register({ id: "teacher", home: { order: 0, render: home }, init(c) { ctx = c; setTimeout(maybeWrite, 1500); } });
  I18N.add("zh", { "From your teacher": "老师的话" });
})();
