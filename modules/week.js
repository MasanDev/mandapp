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
    const types = Mandapp.modules.activityTypes().filter(a => a.perMin || a.perDay);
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

  function render(el, ctx) {
    const h = ctx.h; const P = plan(ctx); const done = A().thisWeek();
    const types = new Map(Mandapp.modules.activityTypes().map(a => [a.type, a]));
    const rows = P.goals.filter(g => types.has(g.type)).map(g => {
      const a = types.get(g.type); const n = done[g.type] || 0; const pct = Math.min(100, Math.round(n / g.target * 100)); const ok = n >= g.target;
      return h("a", { class: "hrow", href: a.href || "#skugga", style: "text-decoration:none;color:inherit;display:block" },
        h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" },
          h("span", null, (ok ? "✓ " : "") + t(a.label)),
          h("span", { class: "cnt mono" }, t("{a} / {b}", { a: n, b: g.target }), h("span", { "aria-hidden": "true", style: "margin-left:8px;color:var(--muted)" }, "›"))),
        h("div", { class: "progress", style: "margin-top:4px" }, h("div", { class: "bar", style: "width:" + pct + "%" + (ok ? ";background:var(--ok, #2a8a4a)" : "") })));
    });
    if (!rows.length) return false;
    const allDone = P.goals.every(g => (done[g.type] || 0) >= g.target);
    el.append(h("div", { class: "card stack", style: "gap:8px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" },
        h("b", null, t("This week")),
        h("span", { class: "note" }, t("{a} of {b} days", { a: daysStudied(), b: P.days }) + " · " + t("{n} min a day", { n: P.minutes }))),
      allDone ? h("div", { class: "note" }, t("All of this week's exercises are done. Well done!")) : null,
      h("div", { class: "hlist" }, rows),
      h("div", { class: "note", style: "font-size:.75rem" }, t("Based on your time and focus. Change them in the placement test under Settings."))));
  }

  Mandapp.modules.register({
    id: "week",
    home: { order: 1, render },
    init(ctx) {
      // Mandapp.week.reset() is called by the placement test, so new time/focus gives a new plan for the current week
      Mandapp.week = { plan: () => plan(ctx), reset() { try { localStorage.removeItem(KEY); } catch { } }, daysStudied,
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
    "Based on your time and focus. Change them in the placement test under Settings.": "根据你的学习时间和重点安排。可以在设置中的分级测试里修改。"
  });
})();
