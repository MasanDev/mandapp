/* Write tools for the teacher (step 4). Each one changes something in the app, so the chat shows an approval card first
   (built from describe(), not from Claude's own text) and only runs apply() after Approve. apply() returns what to tell
   Claude and the data needed to undo the change; revert() undoes it. Guards: small batches, values checked here,
   no deleting, and the level is only set by the placement test. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const MAX_ADD = 20, MAX_MARK = 30;
  const isHan = s => /^[㐀-鿿]{1,8}$/.test(s);
  const list = (a, n) => a.slice(0, n).join("、") + (a.length > n ? " …" : "");
  const label = type => { const a = Mandapp.modules.activityTypes().find(x => x.type === type); return a ? t(a.label) : type; };
  const exerciseTypes = Mandapp.modules.activityTypes().filter(a => a.perMin || a.perDay).map(a => a.type);
  const reg = tool => Mandapp.teacherTools && Mandapp.teacherTools.register(Object.assign({ write: true }, tool));

  // a word the learner already knows: a review card that is due in two months (counts as known everywhere in the app)
  const KNOWN_DAYS = 60, DAY = 864e5;
  const knownCard = (card) => { const n = Date.now(); return Object.assign({}, card || {}, { state: 2, stability: KNOWN_DAYS, difficulty: 5, elapsed_days: 0, scheduled_days: KNOWN_DAYS, learning_steps: 0, reps: Math.max(1, (card && card.reps) || 0), lapses: (card && card.lapses) || 0, due: n + KNOWN_DAYS * DAY, last_review: n }); };
  const isKnown = w => w && w.card && w.card.state === 2;

  reg({
    name: "add_words",
    description: `Add words to the learner's word bank. Normally they appear as new cards in Review. With known: true they are saved as words the learner already knows (not shown as new cards; first review in about ${KNOWN_DAYS} days), and words already in the bank are marked as known too; use this when the learner says they already know words. At most ${MAX_ADD} per call. Requires the learner's approval.`,
    input_schema: { type: "object", properties: { words: { type: "array", maxItems: MAX_ADD, items: { type: "object", properties: { hanzi: { type: "string", description: "simplified characters" }, meaning: { type: "string", description: "short English meaning" } }, required: ["hanzi"], additionalProperties: false } }, known: { type: "boolean", description: "true if the learner already knows these words" } }, required: ["words"], additionalProperties: false },
    describe(i, ctx) {
      const ws = [...new Set((i.words || []).map(w => String(w.hanzi || "").trim()).filter(isHan))]; const fresh = ws.filter(w => !ctx.hasWord(w));
      if (i.known) {
        const upd = ws.filter(w => ctx.hasWord(w) && !isKnown(ctx.wordByHanzi(w)));
        return [fresh.length ? t("Add {n} words you already know: {list}", { n: fresh.length, list: list(fresh, 12) }) : "", upd.length ? t("Mark {n} words in your word bank as known: {list}", { n: upd.length, list: list(upd, 12) }) : ""].filter(Boolean).join(" · ") || t("These words are already known in your word bank");
      }
      return t("Add {n} words to your word bank: {list}", { n: fresh.length, list: list(fresh, 12) }) + (fresh.length < ws.length ? " " + t("({n} already there)", { n: ws.length - fresh.length }) : "");
    },
    async apply(i, ctx) {
      const ws = (i.words || []).filter(w => isHan(String(w.hanzi || "").trim()));
      if (ws.length > MAX_ADD) throw new Error("at most " + MAX_ADD + " words per change");
      const added = [], skipped = [], marked = [], prev = {};
      for (const w of ws) {
        const hz = w.hanzi.trim();
        if (ctx.hasWord(hz)) {
          const ex = ctx.wordByHanzi(hz);
          if (i.known && ex && !isKnown(ex) && !(ex.id in prev)) { prev[ex.id] = ex.card ? JSON.parse(JSON.stringify(ex.card)) : null; ex.card = knownCard(ex.card); ex.known = Date.now(); ex.knownPrev = prev[ex.id]; await ctx.saveWord(ex); marked.push(hz); }
          else skipped.push(hz);
          continue;
        }
        const nw = await ctx.addWord(hz, { sv: String(w.meaning || "").slice(0, 120), source: "teacher" });
        if (nw && nw.id) { if (i.known) { nw.card = knownCard(nw.card); nw.known = Date.now(); await ctx.saveWord(nw); } added.push({ id: nw.id, hanzi: hz }); }
      }
      const undo = added.length || marked.length ? { ids: added.map(a => a.id), prev } : null;
      return { result: i.known ? { addedAsKnown: added.map(a => a.hanzi), markedKnown: marked, alreadyThere: skipped } : { added: added.map(a => a.hanzi), skippedAlreadyThere: skipped }, undo };
    },
    async revert(u, ctx) {
      for (const id of (u && u.ids) || []) await ctx.deleteWord(id);
      for (const [id, card] of Object.entries((u && u.prev) || {})) { const w = ctx.words().find(x => x.id === id); if (w) { w.card = card; delete w.known; delete w.knownPrev; await ctx.saveWord(w); } }
    }
  });

  reg({
    name: "mark_words",
    description: `Mark words in the learner's word bank for extra practice (marked new words are introduced first in Review), or remove the mark. At most ${MAX_MARK} words. Requires approval.`,
    input_schema: { type: "object", properties: { hanzi: { type: "array", maxItems: MAX_MARK, items: { type: "string" } }, marked: { type: "boolean", description: "true to mark, false to remove the mark" } }, required: ["hanzi", "marked"], additionalProperties: false },
    describe(i, ctx) { const ws = (i.hanzi || []).filter(h => ctx.hasWord(h)); return t(i.marked === false ? "Remove the extra-practice mark from {n} words: {list}" : "Mark {n} words for extra practice: {list}", { n: ws.length, list: list(ws, 12) }); },
    async apply(i, ctx) {
      const ws = (i.hanzi || []).slice(0, MAX_MARK).map(h => ctx.wordByHanzi(h)).filter(Boolean); const prev = {};
      for (const w of ws) { prev[w.id] = !!w.flagged; w.flagged = i.marked !== false; await ctx.saveWord(w); }
      return { result: { changed: ws.map(w => w.hanzi), notInWordBank: (i.hanzi || []).filter(h => !ctx.hasWord(h)) }, undo: ws.length ? { prev } : null };
    },
    async revert(u, ctx) { for (const [id, f] of Object.entries((u && u.prev) || {})) { const w = ctx.words().find(x => x.id === id); if (w) { w.flagged = f; await ctx.saveWord(w); } } }
  });

  reg({
    name: "set_week_target",
    description: "Change one target in this week's exercise plan (shown on the start screen), for example fewer shadowed sentences in a busy week. Target 0 removes the exercise from this week. Requires approval.",
    input_schema: { type: "object", properties: { exercise: { type: "string", enum: exerciseTypes }, target: { type: "integer", description: "0–500" } }, required: ["exercise", "target"], additionalProperties: false },
    describe(i) {
      const P = Mandapp.week ? Mandapp.week.plan() : { goals: [] }; const g = P.goals.find(x => x.type === i.exercise);
      return t("This week's target for {e}: {a} → {b}", { e: label(i.exercise), a: g ? g.target : 0, b: Math.max(0, Math.min(500, i.target | 0)) });
    },
    async apply(i) {
      if (!Mandapp.week || !exerciseTypes.includes(i.exercise)) throw new Error("unknown exercise");
      const target = Math.max(0, Math.min(500, i.target | 0)); const prev = Mandapp.week.setTarget(i.exercise, target);
      return { result: { exercise: i.exercise, from: prev, to: target }, undo: { exercise: i.exercise, prev } };
    },
    async revert(u, ctx) { Mandapp.week.setTarget(u.exercise, u.prev); if (ctx.refreshHome) ctx.refreshHome(); }
  });

  const INTEREST_IDS = window.Mandapp && Mandapp.interests ? Mandapp.interests.LIST.map(x => x.id) : ["daily","food","travel","transport","work","business","tech","study","sports","football","music","film","books","shopping","money","family","social","nature","pets","culture","games","city","news","science"];
  const PROFILE = {
    goals: v => String(v).slice(0, 200), goalDate: v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : (() => { throw new Error("goalDate must be YYYY-MM-DD"); })(),
    interests: v => String(v).slice(0, 200), interestIds: v => (Array.isArray(v) ? v : []).filter(x => INTEREST_IDS.includes(x)).slice(0, 8), focus: v => (Array.isArray(v) ? v : []).filter(x => ["listening", "speaking", "reading", "vocabulary", "tones", "characters"].includes(x)),
    minutesPerDay: v => Math.max(5, Math.min(240, v | 0)), daysPerWeek: v => Math.max(1, Math.min(7, v | 0)), newPerDay: v => Math.max(0, Math.min(50, v | 0))
  };
  const FIELD = { goals: "Goal", goalDate: "Goal date", interests: "Interests (more specific)", interestIds: "Interests", focus: "Focus", minutesPerDay: "Minutes per day", daysPerWeek: "Days per week", newPerDay: "New words per day" };
  const show = v => Array.isArray(v) ? v.map(x => Mandapp.interests && INTEREST_IDS.includes(x) ? Mandapp.interests.label(x) : x).join(", ") : (v === "" || v == null ? "–" : String(v));
  reg({
    name: "update_profile",
    description: "Change the learner's study settings: goals, goalDate (YYYY-MM-DD), interestIds (topics from the fixed list; they steer which sentences, texts and scenes the learner gets; send the whole new list; to only propose some, use suggest_interests instead), interests (optional free text that makes them more specific, e.g. Italian cooking), focus (listening, speaking, reading, vocabulary, tones, characters), minutesPerDay (5–240), daysPerWeek (1–7), newPerDay (new words per day, 0–50). Only include fields that change. The level cannot be changed here (only by the placement test). Requires approval.",
    input_schema: { type: "object", properties: { goals: { type: "string" }, goalDate: { type: "string" }, interests: { type: "string" }, interestIds: { type: "array", items: { type: "string", enum: INTEREST_IDS }, maxItems: 8 }, focus: { type: "array", items: { type: "string", enum: ["listening", "speaking", "reading", "vocabulary", "tones", "characters"] } }, minutesPerDay: { type: "integer" }, daysPerWeek: { type: "integer" }, newPerDay: { type: "integer" } }, additionalProperties: false },
    describe(i, ctx) {
      const p = ctx.profile() || {};
      return t("Change your settings:") + " " + Object.keys(i).filter(k => PROFILE[k]).map(k => { let v; try { v = PROFILE[k](i[k]); } catch { v = i[k]; } return t(FIELD[k]) + " " + show(p[k]) + " → " + show(v); }).join("; ");
    },
    async apply(i, ctx) {
      const p = Object.assign({}, ctx.profile() || {}); const prev = {}; const changed = {};
      for (const k of Object.keys(i)) { if (!PROFILE[k]) continue; prev[k] = p[k] === undefined ? null : p[k]; p[k] = changed[k] = PROFILE[k](i[k]); }
      if (!Object.keys(changed).length) throw new Error("no valid fields");
      await ctx.saveProfile(p);
      if (changed.interestIds && Mandapp.interests) await Mandapp.interests.set(changed.interestIds);
      return { result: { changed, note: "Weekly targets keep this week's plan; new time/focus applies from next week." }, undo: { prev } };
    },
    async revert(u, ctx) { const p = Object.assign({}, ctx.profile() || {}); for (const [k, v] of Object.entries((u && u.prev) || {})) { if (v === null) delete p[k]; else p[k] = v; } await ctx.saveProfile(p); if (u && u.prev && "interestIds" in u.prev && Mandapp.interests) await Mandapp.interests.set(u.prev.interestIds || []); }
  });

  I18N.add("zh", {
    "Add {n} words to your word bank: {list}": "把 {n} 个词加入你的词库：{list}", "({n} already there)": "（{n} 个已经有了）",
    "Add {n} words you already know: {list}": "把 {n} 个你已经认识的词加入词库：{list}", "Mark {n} words in your word bank as known: {list}": "把词库里的 {n} 个词标为已认识：{list}", "These words are already known in your word bank": "这些词在词库里已经是已认识的",
    "Mark {n} words for extra practice: {list}": "把 {n} 个词标记为额外练习：{list}", "Remove the extra-practice mark from {n} words: {list}": "取消 {n} 个词的额外练习标记：{list}",
    "This week's target for {e}: {a} → {b}": "本周“{e}”的目标：{a} → {b}", "Change your settings:": "修改你的设置：",
    "Goal date": "目标日期", "Interests": "兴趣", "Interests (more specific)": "兴趣（更具体）", "Focus": "重点", "Minutes per day": "每天几分钟", "Days per week": "每周几天"
  });
})();
