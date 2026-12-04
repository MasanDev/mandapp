/* Results for the teacher: how the learner actually did in each exercise, so the teacher can suggest the next exercise
   from earlier results (not only from how much was done). One read tool, get_results, weakest areas first, with app
   links the teacher can put in its answer. The shadow part supplies its own numbers through SK().results(). */
(function () {
  "use strict";
  const DAY = 86400000;
  let ctx = null;

  // word review: the per-day log has one entry per graded card ({k:"rev", h, r: 1 Again … 4 Easy, s: state before, ms})
  async function reviewResults(days) {
    const out = { cardsGraded: 0, again: 0, hard: 0, good: 0, easy: 0, slowAnswers: 0 }; const missed = new Map();
    for (let i = 0; i < days; i++) {
      const d = await ctx.Store.getLog(ctx.dayKey(Date.now() - i * DAY)).catch(() => null);
      for (const e of (d && d.entries) || []) {
        if (e.k !== "rev") continue; out.cardsGraded++;
        out[["", "again", "hard", "good", "easy"][e.r] || "good"]++;
        if ((e.ms || 0) > 8000) out.slowAnswers++;
        if (e.r === 1) missed.set(e.h, (missed.get(e.h) || 0) + 1);
      }
    }
    const ws = ctx.words();
    const leeches = ws.filter(w => !w.suspended && w.card && (w.card.lapses || 0) >= 3).sort((a, b) => b.card.lapses - a.card.lapses).slice(0, 12).map(w => ({ hanzi: w.hanzi, timesForgotten: w.card.lapses }));
    const due = ws.filter(w => !w.suspended && w.card && w.card.state !== 0 && w.card.due <= Date.now()).length;
    return Object.assign(out, { againPct: out.cardsGraded ? Math.round(out.again / out.cardsGraded * 100) : null, dueNow: due,
      missedRecently: [...missed].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([hanzi, times]) => ({ hanzi, times })), oftenForgotten: leeches, link: "#repetera" });
  }

  async function getResults({ days }) {
    const n = Math.max(1, Math.min(30, days || 14));
    const sk = ctx.SK && ctx.SK(); let shadow = null;
    try { shadow = sk && sk.results ? await sk.results() : null; } catch (e) { shadow = { error: String(e && e.message || e) }; }
    const week = Mandapp.week ? Mandapp.week.plan().goals.map(g => ({ exercise: g.type, done: Mandapp.activity.thisWeek()[g.type] || 0, target: g.target })) : [];
    return { periodDaysForReview: n, wordReview: await reviewResults(n), ...(shadow || {}), thisWeek: week,
      howToRead: "correctPct is the share answered right; weakest items come first. Suggest one to three concrete next exercises from the weakest areas, each with its link. Tone pair links practise that pair (#hor?q=31 = pair 3+1). Few answers means little evidence; say so." };
  }

  if (Mandapp.teacherTools) Mandapp.teacherTools.register({
    name: "get_results", status: "Looking at your results…",
    description: "How the learner did in each exercise (not just how much): Tone pairs exercise per pair and common mix-ups, per single tone and per sound contrast (minimal pairs), what was shadowed (free practice, no grades), Listen-first ratings and hardest sentences, word review (Again rate, words missed recently, words often forgotten), and this week's targets. Weakest first, with app links. Use it before suggesting what to practise.",
    input_schema: { type: "object", properties: { days: { type: "integer", description: "days of word review history, 1–30, default 14" } }, additionalProperties: false },
    run: (i, c) => { ctx = ctx || c; return getResults(i || {}); }
  });

  Mandapp.modules.register({ id: "results", init(c) { ctx = c; } });
  Mandapp.results = { get: o => getResults(o || {}) };
  I18N.add("zh", { "Looking at your results…": "正在查看你的成绩…" });
})();
