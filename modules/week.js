/* This week: weekly exercises with status on the start screen.
   The plan is built from the activity types that modules declare (Mandapp.modules.activityTypes()) and the learner's
   minutes per day, days per week and focus (from the placement test). Progress comes from the activity log (Mandapp.activity).
   An activity type can declare: perMin (items per minute, used to turn minutes into a target), weight (share of the time),
   focus (focus tags that double its weight), perDay(profile) (a fixed daily amount instead) and href (where to do it).
   The plan is fixed for the week once made (localStorage), so targets do not move while you work. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "mandapp-week-plan-v1";
  const A = () => Mandapp.activity;

  function makePlan(ctx) {
    const p = ctx.profile() || {};
    const mpd = p.minutesPerDay || 30, dpw = p.daysPerWeek || 5, focus = new Set(p.focus || []);
    const off = new Set((Mandapp.home && Mandapp.home.get().off) || []);
    const types = Mandapp.modules.activityTypes().filter(a => (a.perMin || a.perDay) && !off.has(a.type));
    const timed = types.filter(a => a.perMin && a.weight);
    const w = a => a.weight * ((a.focus || []).some(f => focus.has(f)) ? 2 : 1);
    const total = timed.reduce((s, a) => s + w(a), 0) || 1;
    const minutes = mpd * dpw;
    const goals = [];
    for (const a of types) {
      let target;
      if (a.perDay) target = Math.round(a.perDay(p) * dpw);
      else target = a.perMin * minutes * w(a) / total;
      target = target >= 10 ? Math.round(target / 5) * 5 : Math.round(target);
      if (target < 1) continue;
      goals.push({ type: a.type, target });
    }
    return { week: A().day(A().weekStart()), days: dpw, minutes: mpd, goals };
  }
  function plan(ctx) {
    const week = A().day(A().weekStart());
    let P = null; try { P = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { }
    if (!P || P.week !== week) { P = makePlan(ctx); try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { } }
    return P;
  }
  function daysStudied() {
    const all = A().all(); const from = A().day(A().weekStart()); let n = 0;
    for (const [d, v] of Object.entries(all)) if (d >= from && Object.values(v).some(x => x > 0)) n++;
    return n;
  }

  /* ---- Home: one bar per tab (Shadow, Practice, Scenes, Words) that opens to show its exercises (Mattias 2026-12-05) ---- */
  // which tab an exercise belongs to; an activity can declare group itself, these are the defaults for the built-in ones
  const GROUP_OF = { shadow: "skugga", listen: "listen", tonepairs: "listen", story: "listen", readText: "listen", write: "listen", fluency: "listen", hanzi: "listen", diary: "listen",
    scene: "scenes", talk: "scenes", review: "ord", newWord: "ord", grammar: "ord", idiom: "ord" };
  const GROUPS = [{ id: "skugga", label: "Shadow", href: "#skugga" }, { id: "listen", label: "Practice", href: "#listen" }, { id: "scenes", label: "Scenes", href: "#scenes" }, { id: "ord", label: "Words", href: "#repetera" }];
  // rough minutes per unit for exercises with a fixed daily amount (the rest use 1 / perMin)
  const MIN_PER = { scene: 8, idiom: 3, newWord: 0.5 };
  const groupOf = a => a.group || GROUP_OF[a.type] || "listen";
  let openNow = null;   // groups open in this session
  const H = () => Mandapp.home ? Mandapp.home.get() : { open: "last", show: "count" };
  function openSet() {
    if (openNow) return openNow;
    const o = H().open;
    if (o === "all") openNow = new Set(GROUPS.map(g => g.id));
    else if (o === "closed") openNow = new Set();
    else { let l = []; try { l = JSON.parse(localStorage.getItem("mandapp-home-open") || "[]"); } catch { } openNow = new Set(l); }
    return openNow;
  }
  function toggle(id) {
    const s = openSet(); s.has(id) ? s.delete(id) : s.add(id);
    try { localStorage.setItem("mandapp-home-open", JSON.stringify([...s])); } catch { }
  }
  const tabIcon = id => { const svg = document.querySelector('nav.tabs a[data-v="' + id + '"] svg'); return svg ? svg.cloneNode(true) : null; };

  function render(el, ctx) {
    const h = ctx.h; const P = plan(ctx); const done = A().thisWeek(); const show = H().show;
    const types = new Map(Mandapp.modules.activityTypes().map(a => [a.type, a]));
    const goals = P.goals.filter(g => types.has(g.type));
    if (!goals.length) return false;
    const mins = (a, left) => left <= 0 ? 0 : a.perMin ? left / a.perMin : left * (MIN_PER[a.type] || 2);
    const fmtMin = m => m <= 0 ? t("Done") : t("about {n} min left", { n: Math.max(1, Math.round(m)) });
    const bars = GROUPS.map(G => {
      const items = goals.filter(g => groupOf(types.get(g.type)) === G.id).map(g => { const a = types.get(g.type); const n = done[g.type] || 0; return { a, g, n, ok: n >= g.target, frac: Math.min(1, n / g.target), left: mins(a, g.target - n) }; });
      if (!items.length) return null;
      const pct = Math.round(items.reduce((s, x) => s + x.frac, 0) / items.length * 100); const nDone = items.filter(x => x.ok).length; const left = items.reduce((s, x) => s + x.left, 0);
      const nextIt = items.find(x => !x.ok);
      let next = nextIt ? t("Next: {x}", { x: t(nextIt.a.label) }) : t("All done this week ✓");
      if (G.id === "ord" && ctx.dueCount) { const d = ctx.dueCount(); if (d) next = t("{n} cards due today", { n: d }); }
      const open = openSet().has(G.id);
      const body = h("div", { class: "hbbody", hidden: !open || null },
        items.map(x => h("a", { class: "hbrow", href: x.a.href || G.href },
          h("span", { class: "hbrowtop" }, h("span", null, (x.ok ? "✓ " : "") + t(x.a.label)), h("span", { class: "cnt mono" }, t("{a} / {b}", { a: x.n, b: x.g.target }), h("span", { "aria-hidden": "true", class: "muted" }, " ›"))),
          h("span", { class: "hbmeter sm" }, h("i", { style: "width:" + Math.round(x.frac * 100) + "%", class: x.ok ? "ok" : "" })))),
        G.id === "ord" ? grammarLine(h) : null,
        h("a", { class: "small hbopen", href: G.href }, t("Open {x}", { x: t(G.label) }) + " ›"));
      const btn = h("button", { class: "hbhead", type: "button", "aria-expanded": String(open), onclick: () => { toggle(G.id); const o = openSet().has(G.id); body.hidden = !o; btn.setAttribute("aria-expanded", String(o)); } },
        h("span", { class: "hbicon g-" + G.id }, tabIcon(G.id) || ""),
        h("span", { class: "hbmain" },
          h("span", { class: "hbtop" }, h("b", null, t(G.label)), h("span", { class: "cnt mono" }, show === "time" ? fmtMin(left) : t("{a} of {b} done", { a: nDone, b: items.length }))),
          h("span", { class: "hbmeter" }, h("i", { style: "width:" + pct + "%", class: pct >= 100 ? "ok" : "" })),
          h("span", { class: "note" }, next)),
        h("span", { class: "hbchev", "aria-hidden": "true" }, "›"));
      return h("div", { class: "hbar" }, btn, body);
    }).filter(Boolean);
    const allDone = goals.every(g => (done[g.type] || 0) >= g.target);
    el.append(h("div", { class: "stack", style: "gap:10px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" },
        h("b", { style: "font-size:1.1rem" }, t("This week")),
        h("a", { class: "small", href: "#statistik" }, t("Progress") + " ›")),
      h("div", { class: "note" }, t("{a} of {b} days", { a: daysStudied(), b: P.days }) + " · " + t("{n} min a day", { n: P.minutes })),
      allDone ? h("div", { class: "note" }, t("All of this week's exercises are done. Well done!")) : null,
      ...bars));
  }
  // this week's grammar patterns, inside the Words bar
  function grammarLine(h) {
    const G = Mandapp.grammar; if (!G || !G.weekIds) return null;
    const ids = G.weekIds(); if (!ids.length) return null;
    const by = new Map(G.patterns().map(p => [p.id, p]));
    return h("div", { class: "hbgram" }, h("span", { class: "note" }, t("Grammar this week")),
      h("span", { class: "row", style: "flex-wrap:wrap;gap:6px" }, ids.filter(id => by.has(id)).map(id => h("a", { class: "chip", href: "#grammar-p?q=" + id, "data-noi18n": "", title: by.get(id).en }, by.get(id).name))));
  }

  Mandapp.modules.register({
    id: "week",
    home: { order: 1, label: "This week", render },
    init(ctx) {
      // Mandapp.week.reset() is called by the placement test, so new time/focus gives a new plan for the current week
      Mandapp.week = { plan: () => plan(ctx), groups: () => GROUPS.slice(), groupOf, reopen() { openNow = null; }, reset() { try { localStorage.removeItem(KEY); } catch { } }, daysStudied,
        // change one target in this week's plan; returns the previous target (null if the exercise had none)
        setTarget(type, target) {
          const P = plan(ctx); const g = P.goals.find(x => x.type === type); const prev = g ? g.target : null;
          if (target == null || target <= 0) P.goals = P.goals.filter(x => x.type !== type); else if (g) g.target = target; else P.goals.push({ type, target });
          try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { } return prev;
        } };
    }
  });

  I18N.add("zh", {
    "This week": "本周", "{a} / {b}": "{a} / {b}", "{a} of {b} days": "{a}/{b} 天", "{n} min a day": "每天 {n} 分钟",
    "All of this week's exercises are done. Well done!": "本周的练习全部完成了。做得好！",
    "Based on your time and focus. Change them in the placement test under Settings.": "根据你的学习时间和重点安排。可以在设置中的分级测试里修改。",
    "Next: {x}": "下一步：{x}", "All done this week ✓": "本周已全部完成 ✓", "{n} cards due today": "今天有 {n} 张卡要复习", "{a} of {b} done": "完成 {a}/{b}",
    "about {n} min left": "还剩约 {n} 分钟", "Done": "完成", "Open {x}": "打开{x}", "Grammar this week": "本周语法", "Progress": "进度"
  });
})();
