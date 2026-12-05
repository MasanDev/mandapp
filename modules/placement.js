/* Placement test module.
   Ideas taken from other placement tests:
   - computer-adaptive tests (CAT, as in the Duolingo English Test and adaptive HSK mocks): every answer updates an ability
     estimate on a continuous HSK scale (θ, 0–7) and the next item is the one closest to that estimate; the test stops
     when the estimate is precise enough. θ = n means "has mastered the HSK n vocabulary". The scale is HSK 3.0 (the
     2025 exam syllabus in hsk.json): 1–6, and 7 = HSK 7–9, one vocabulary band in the syllabus. Item levels below were
     set by measuring each text and gap word against those lists (2026-12-05; before that they were HSK 2.0 levels).
   - vocabulary size tests with made-up words (LexTALE, Nation's yes/no test): yes/no on real HSK words plus pseudowords;
     the false-alarm rate corrects for guessing.
   - self-assessment first (DIALANG, CEFR can-do statements): one can-do question sets the starting point.
   - HelloChinese/Duolingo: "I'm new to Chinese" skips the test, and the app sets up lessons at your level right after.
   Modes: Quick (about 3 minutes: can-do question + adaptive vocabulary and listening, mixed) and Deep (about 15 minutes:
   about you, can-do, vocabulary, listening, reading, grammar (fill in the gap, like HSK 选词填空), tones).
   "Start clean" erases everything personal (progress, texts, teacher chat and notes, profile) but keeps keys and settings.
   After the result the learner gets a starter pack: words at the edge of their level into Review, Listen first length
   set, a fresh week plan. (Shadow is free practice; the random button in Explore picks sentences at the new level.)
   Scores are computed locally; Claude is only used (optionally) for a comment on the result.
   Saved in the profile: profile.placement {date, mode, level, theta, sd, label, skills, summary, comment}, profile.level,
   and from Deep: minutesPerDay, daysPerWeek, focus, goals, goalDate, interests. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);

  /* ---------- fixed items ---------- */
  // reading: short texts (HSK 3.0 levels 1–6) with two questions each; the first option is correct
  const READING = [
    { band: 1, text: "我叫李明，我是老师。我有一个女儿，她今年八岁。今天是星期六，我们不去学校，在家里看电视。",
      qs: [["李明做什么工作？", ["老师", "医生", "学生", "司机"]], ["今天他们在哪儿？", ["在家里", "在学校", "在饭店", "在商店"]]] },
    { band: 2, text: "我叫小王，我是学生。我每天早上七点起床，喝一杯牛奶，然后坐公共汽车去学校。下午我和朋友一起打篮球，晚上在家看书。",
      qs: [["小王早上喝什么？", ["牛奶", "茶", "咖啡", "水"]], ["小王怎么去学校？", ["坐公共汽车", "走路", "开车", "骑自行车"]]] },
    { band: 3, text: "上个周末，我和姐姐去超市买东西。超市里人很多，我们等了半个小时才结账。回家的路上突然下起了大雨，我们没带伞，只好在一家咖啡店里坐了一会儿。雨停了以后，我们才回家。",
      qs: [["她们为什么在咖啡店坐了一会儿？", ["下雨了，没带伞", "想喝咖啡", "超市关门了", "姐姐累了"]], ["在超市里发生了什么？", ["排队等了很久", "没买到东西", "遇到了朋友", "丢了钱包"]]] },
    { band: 4, text: "很多年轻人毕业以后选择留在大城市工作。虽然大城市的机会比较多，收入也比较高，但是房租贵、压力大，上下班还常常要花两个小时。所以，最近也有一些人决定回到家乡，那里生活节奏慢，离父母也近。",
      qs: [["根据这段话，大城市有什么缺点？", ["房租贵、压力大", "机会太少", "收入太低", "离父母太近"]], ["有些人为什么回家乡？", ["生活节奏慢，离父母近", "家乡收入更高", "家乡机会更多", "家乡房租更贵"]]] },
    { band: 5, text: "随着网络购物的普及，快递行业发展得非常迅速。然而，大量的包装盒和塑料袋也给环境带来了不小的压力。为了解决这个问题，一些公司开始使用可以重复利用的包装，并鼓励顾客把旧盒子送回快递站。专家认为，只有企业和消费者共同努力，才能真正减少浪费。",
      qs: [["这段话主要谈的是什么问题？", ["快递包装造成的浪费", "网购价格太高", "快递员工资太低", "送货速度太慢"]], ["专家的观点是什么？", ["需要企业和消费者一起努力", "应该禁止网络购物", "只靠政府就能解决", "塑料袋比纸盒更环保"]]] },
    { band: 6, text: "所谓“内卷”，原本是一个社会学概念，如今却被年轻人广泛用来形容一种无意义的过度竞争：每个人都付出了更多努力，整体的回报却没有增加，反而让所有人都更加疲惫。有人主张以“躺平”作为回应，但也有学者指出，与其消极逃避，不如重新思考评价标准，让竞争回归到创造真正的价值上来。",
      qs: [["文中的“内卷”指的是什么？", ["付出更多却得不到更多回报的竞争", "一种新的工作方式", "年轻人不愿意工作", "社会学家之间的争论"]], ["学者的看法是什么？", ["应该重新思考评价标准", "躺平是最好的办法", "竞争越激烈越好", "年轻人应该更努力"]]] }
  ];
  // grammar: fill in the gap (___), first option is correct; "……" separates the two parts of a paired connective
  const CLOZE = [
    { band: 1, s: "我___中国人，我是瑞典人。", o: ["不是", "没有", "不在", "很"] },
    { band: 1, s: "我有两___哥哥。", o: ["个", "本", "张", "只"] },
    { band: 1, s: "你喝茶___？", o: ["吗", "的", "很", "是"] },
    { band: 1, s: "我们一起去吃饭___！", o: ["吧", "吗", "呢", "的"] },
    { band: 2, s: "他比我___三岁。", o: ["大", "多", "老", "高"] },
    { band: 2, s: "别说话，他正在打电话___。", o: ["呢", "吗", "吧", "过"] },
    { band: 3, s: "他说汉语说___很流利。", o: ["得", "的", "地", "了"] },
    { band: 3, s: "虽然下雨了，___我们还是去了公园。", o: ["但是", "因为", "所以", "如果"] },
    { band: 2, s: "老师说得太快了，我听___懂。", o: ["不", "没", "别", "无"] },
    { band: 3, s: "___你明天有空，我们就去看电影。", o: ["如果", "虽然", "因为", "不但"] },
    { band: 3, s: "他___没来上班，___没打电话请假。", o: ["不但……而且", "虽然……但是", "因为……所以", "只要……就"] },
    { band: 4, s: "这件事___他来说并不难。", o: ["对", "给", "向", "跟"] },
    { band: 5, s: "他的建议___了大家的一致同意。", o: ["得到", "达到", "收到", "到达"] },
    { band: 6, s: "为了不影响别人，他___把音乐关小了。", o: ["特意", "何必", "未必", "不免"] },
    { band: 6, s: "这次比赛的结果完全___我们的预料。", o: ["出乎", "超过", "出于", "越过"] },
    { band: 7, s: "他做事一向___，从来不拖拖拉拉。", o: ["雷厉风行", "半途而废", "犹豫不决", "漫不经心"] },
    { band: 5, s: "面对批评，他不但没有生气，___虚心地接受了。", o: ["反而", "何况", "况且", "因而"] },
    { band: 7, s: "这个方案___可行，___还需要进一步论证。", o: ["固然……但", "既然……就", "与其……不如", "不管……都"] }
  ];
  // can-do statements (self-assessment) → starting point on the HSK 3.0 scale (HSK 3 ≈ 1,000 words, HSK 4 ≈ 2,000)
  const CANDO = [
    [0.4, "I am new to Chinese, or know only a few words"],
    [1.0, "I can greet people, introduce myself and use very simple phrases"],
    [1.6, "I can talk about my day and everyday things in short sentences"],
    [2.6, "I can handle most everyday situations (shopping, travel, eating out), slowly"],
    [3.6, "I can talk about familiar topics at length and read simple articles"],
    [4.8, "I can follow TV series and read news with some help"],
    [6.0, "I can discuss abstract topics and read most texts"]
  ];
  const FOCUS = [["listening", "Listening"], ["speaking", "Speaking and pronunciation"], ["reading", "Reading"], ["vocabulary", "Vocabulary"], ["tones", "Tones"], ["characters", "Characters"], ["grammar", "Grammar"]];
  const TOP = 7;   // HSK 7–9
  const BAND_WORDS = { 1: 300, 2: 200, 3: 500, 4: 1000, 5: 1600, 6: 1800, 7: 5600 };   // new words per HSK 3.0 level
  const PACKS = new Set(["bank", "tatoeba", "stcmds", "rost", "aishell"]);   // sentence packs in Shadow, the sentence bank (kept by Start clean)
  const hanCount = s => [...s].filter(c => /[一-鿿]/.test(c)).length;
  const shuffle = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const pick = (a, n) => shuffle(a).slice(0, n);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const r1 = x => Math.round(x * 10) / 10;
  const labelOf = band => band <= 0 ? "Beginner (below HSK 1)" : band >= TOP ? "HSK 7–9" : "HSK " + band;

  /* ---------- adaptive scoring (1-parameter logistic model on a grid) ---------- */
  const GRID = Array.from({ length: 71 }, (_, i) => i / 10);
  const SLOPE = 1.7;
  const logistic = x => 1 / (1 + Math.exp(-x));
  // false-alarm rate on made-up words (prior about 10 %)
  function faRate() { const f = S.ans.filter(a => a.kind === "fake"); return Math.min(0.6, (f.filter(a => a.yes).length + 0.5) / (f.length + 5)); }
  function estimate(skill) {
    const fa = faRate(); const mu = S.prior != null ? S.prior : 3, sd0 = S.prior != null ? 1.4 : 2.2;
    const w = GRID.map(th => Math.exp(-((th - mu) ** 2) / (2 * sd0 * sd0)));
    let n = 0;
    for (const a of S.ans) {
      if (a.kind === "fake" || (skill && a.skill !== skill)) continue; n++;
      for (let i = 0; i < GRID.length; i++) {
        const p = logistic(SLOPE * (GRID[i] - a.d));
        if (a.kind === "yn") { const py = fa + (1 - fa) * p; w[i] *= a.yes ? py : 1 - py; }
        else { const pc = a.g + (1 - a.g) * p; w[i] *= a.ok ? pc : 1 - pc; }
      }
    }
    const tot = w.reduce((s, x) => s + x, 0) || 1; let m = 0; for (let i = 0; i < GRID.length; i++) m += GRID[i] * w[i] / tot;
    let v = 0; for (let i = 0; i < GRID.length; i++) v += (GRID[i] - m) ** 2 * w[i] / tot;
    return { theta: m, sd: Math.sqrt(v), n };
  }
  const bandOf = th => clamp(Math.floor(th + 0.3), 0, TOP);
  const vocabSize = th => { let s = 0; for (let b = 1; b <= TOP; b++) s += BAND_WORDS[b] * logistic(SLOPE * (th - (b - 0.5))); return Math.round(s / 50) * 50; };

  let ctx = null, el = null;
  let S = null;   // state of the current run
  const fresh = () => ({ step: "start", mode: null, prior: null, about: {}, ans: [], used: new Set(), qn: 0, listen: null, read: { done: [] }, tones: { items: [], i: 0, ans: [] }, result: null, pack: null });
  const audio = new Audio(); let audioUrl = null;
  let dictReady = false;

  function h(...a) { return ctx.h(...a); }
  // replaceChildren would print null as text
  function show(...kids) { el.replaceChildren(...kids.filter(k => k != null && k !== false)); }
  const QUICK_MAX = 24, QUICK_MIN = 14, VOCAB_MIN = 16, VOCAB_MAX = 30, LISTEN_N = 8, CLOZE_N = 6, READ_N = 3, TN = 8;
  const DEEP_STEPS = ["About you", "Vocabulary", "Listening", "Reading", "Grammar", "Tones"];
  function header(title, sect, frac) {
    return h("div", { class: "stack", style: "gap:6px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:center" }, h("span", { class: "lbl" }, sect),
        h("a", { href: "#hem", class: "note", onclick: () => { audio.pause(); S = null; } }, "Cancel")),
      h("div", { class: "progress" }, h("div", { class: "bar", style: "width:" + Math.round(clamp(frac, 0, 1) * 100) + "%" })),
      title ? h("h2", { style: "margin:4px 0 0" }, title) : null);
  }
  function deepHeader(title, n, within) {
    return header(title, t("Deep test") + " · " + t("Step {a} of {b}", { a: n, b: DEEP_STEPS.length }) + " · " + t(DEEP_STEPS[n - 1]), (n - 1 + (within || 0)) / DEEP_STEPS.length);
  }
  function quickHeader(title) { return header(title, t("Quick test"), Math.min(1, S.qn / QUICK_MIN * 0.85)); }
  function chips(opts, sel, multi, onchange) {
    const box = h("div", { class: "row", role: "group", style: "flex-wrap:wrap;gap:6px" });
    const cur = new Set([].concat(sel || []));
    const draw = () => box.replaceChildren(...opts.map(([v, label]) => h("button", { type: "button", class: "chip" + (cur.has(v) ? " on" : ""), onclick: () => {
      if (multi) { cur.has(v) ? cur.delete(v) : cur.add(v); } else { cur.clear(); cur.add(v); }
      draw(); onchange(multi ? [...cur] : v);
    } }, t(label))));
    draw(); return box;
  }
  function loading(hdr, msg) { show(hdr, h("div", { class: "card" }, h("div", { class: "note" }, msg || "Loading…"))); }
  function ensureDict() {
    const p = ctx.loadDict ? ctx.loadDict().then(() => { dictReady = true; }).catch(() => { }) : Promise.resolve();
    return Promise.race([p, new Promise(r => setTimeout(r, 8000))]);
  }

  /* ---------- start: choose a mode ---------- */
  function start() {
    S.step = "start"; const P = (ctx.profile() || {}).placement;
    const opt = (title, sub, onclick, primary) => h("button", { type: "button", class: "btn block" + (primary ? " primary" : ""), style: "text-align:left;padding:14px 16px;display:block", onclick },
      h("b", { style: "display:block" }, t(title)), h("span", { class: "note", style: "display:block;margin-top:2px;" + (primary ? "color:inherit;opacity:.85" : "") }, t(sub)));
    show(h("h2", { style: "margin:0" }, "Find your level"),
      h("div", { class: "note" }, "The test adapts to you: each answer decides how hard the next question is, and it stops when the app is sure enough. Afterwards the app sets up words, sentences and this week's exercises at your level, so you can start practising right away."),
      P ? h("div", { class: "card row", style: "justify-content:space-between;align-items:center" }, h("span", null, t("Last result: {l} ({d})", { l: t(P.label || labelOf(P.level)), d: P.date })), h("a", { href: "#placement?result=1", class: "btn ghost" }, "Show")) : null,
      h("div", { class: "stack", style: "gap:10px" },
        opt("Quick test · about 3 minutes", "One question about what you can do, then mixed vocabulary and listening questions that adapt to you.", () => { S.mode = "quick"; selfAssess(); }, true),
        opt("Deep test · about 15 minutes", "How you want to study, then vocabulary, listening, reading, grammar and tones. A level for each skill.", () => { S.mode = "deep"; about(); }),
        opt("I know my HSK level", "Skip the test and pick the HSK level you are at.", () => pickHsk()),
        opt("I am new to Chinese", "Skip the test and start from the beginning (HSK 1).", () => beginner()),
        opt("Start clean", "Erase your progress and start over from zero. Keys and settings are kept.", () => clean())));
  }

  /* ---------- start clean ---------- */
  function clean() {
    S.step = "clean"; let armed = false, timer = null;
    const go = h("button", { class: "btn block", type: "button", style: "border-color:var(--bad, #c33);color:var(--bad, #c33)", onclick: async () => {
      if (!armed) { armed = true; go.textContent = t("Tap again to erase everything"); clearTimeout(timer); timer = setTimeout(() => { armed = false; go.textContent = t("Erase my progress"); }, 5000); return; }
      go.disabled = true; go.textContent = t("Erasing…");
      try { await wipe(); } catch (e) { console.error("start clean", e); ctx.toast(t("Could not erase everything")); go.disabled = false; return; }
      try { sessionStorage.setItem("mandapp-cleaned", "1"); } catch { }
      location.hash = "placement?new=1"; location.reload();
    } }, "Erase my progress");
    show(h("h2", { style: "margin:0" }, "Start clean"),
      h("div", { class: "card stack" },
        h("b", null, "This erases"),
        h("div", { class: "note" }, "Your word bank and reviews, shadowing history and recordings, your own and generated shadow texts, Listen first, tone-pair and ear-training results, scenes, stories, writing, grammar, fluency rounds and voice diary, the activity log, week plan and difficulty, the teacher's chat, comments and notes, idioms, and your profile, interests, goals and placement result."),
        h("b", null, "This is kept"),
        h("div", { class: "note" }, "Your Anthropic and Azure keys, the tester token, language, theme, pinyin, first language, voice and practice settings, new words per day, the dictionary, cached voice audio, the example sentences and your test recordings for the pronunciation model."),
        h("div", { class: "note" }, "It cannot be undone. Export a backup first if you might want your data back."),
        ctx.exportData ? h("button", { class: "btn block", type: "button", onclick: () => ctx.exportData() }, "Export a backup first") : null,
        go),
      h("button", { class: "btn ghost block", type: "button", onclick: () => start() }, "Back"));
  }
  // Start clean keeps only keys, display and practice settings, the dictionary, the voice cache, the sentence library and test
  // recordings. Everything else the app stores is erased: a keep-list, so data added by new modules is erased too.
  const KEEP_LS = new Set(["mandapp-api-key", "mandapp-azure-key", "mandapp-azure-region", "mandapp-azure-voices", "mandapp-voice-opts",
    "mandapp-qwen-key", "mandapp-qwen-region", "mandapp-qwen-workspace", "mandapp-text-provider", "mandapp-voice-provider", "mandapp-voice-opts-qwen", "mandapp-voice-opts-qwen-qa31", "mandapp-qwen-voice-model",
    "mandapp-lang", "mandapp-theme", "mandapp-pinyin", "mandapp-pinyin-reveal", "mandapp-l1", "mandapp-explain-en", "mandapp-mode", "mandapp-produce",
    "mandapp-review-ui", "mandapp-known-hsk", "mandapp-calls", "mandapp-teacher-practice", "mandapp-shadow-src",
    "studio-gh-repo", "studio-gh-token", "studio-voice", "studio-speed", "studio-gen", "studio-acc", "studio-curve2", "studio-syl",
    "shadow-after", "shadow-hands", "shadow-pre", "shadow-text", "shadow-tab2", "ls-speed", "ls-mode", "ls-src", "fluency-mode", "fluency-short", "story-skip-listen"]);
  const keepLs = k => KEEP_LS.has(k) || /^mandapp-fb-/.test(k);                  // tester feedback set-up and queue
  const APP_LS = /^(mandapp-|studio-|shadow-|ls-|story-|fluency-)/;               // other pages on the same github.io origin are left alone
  const keepMain = k => k === "cedict-v1" || k === "data-v1" || k === "voice-index" || /^voice:/.test(String(k));   // data-v1 is reset by resetAll
  const keepStudio = k => k === "tests" || k === "words-text" || /^seeded/.test(String(k));
  // delete every key of an object store that keep() does not keep; never creates the database
  function sweep(dbName, stores, perStore) {
    return new Promise(res => {
      let r; try { r = indexedDB.open(dbName); } catch { return res(); }
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch { } };
      r.onerror = () => res(); r.onblocked = () => res();
      r.onsuccess = () => {
        const d = r.result; let tx;
        try { tx = d.transaction(stores.filter(n => d.objectStoreNames.contains(n)), "readwrite"); } catch { d.close(); return res(); }
        for (const n of tx.objectStoreNames) perStore(n, tx.objectStore(n));
        tx.oncomplete = () => { d.close(); res(); }; tx.onerror = () => { d.close(); res(); }; tx.onabort = () => { d.close(); res(); };
      };
    });
  }
  const dropKeys = (st, keep) => { const q = st.getAllKeys(); q.onsuccess = () => { for (const k of q.result || []) if (!keep(k)) st.delete(k); }; };
  async function wipe() {
    audio.pause();
    await ctx.resetAll();                          // words, logs and profile in the main store (keeps settings in the profile)
    // the rest of the main store: scenes, stories, writing, grammar, fluency, voice diary and anything a module adds later
    await sweep("mandapp", ["kv"], (n, st) => dropKeys(st, keepMain));
    // shadowing: attempts, schedules, focus, results and own/generated texts; keep the sentence library and test recordings
    await sweep("mandapp-studio", ["attempts", "kv", "items"], (n, st) => {
      if (n === "attempts") st.clear();
      else if (n === "kv") dropKeys(st, keepStudio);
      else { const q = st.getAll(); q.onsuccess = () => { for (const it of q.result || []) if (!PACKS.has(it.source)) st.delete(it.id); }; }
    });
    const keys = []; try { for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); } catch { }
    for (const k of keys) if (k && APP_LS.test(k) && !keepLs(k)) { try { localStorage.removeItem(k); } catch { } }
  }

  /* ---------- deep step 1: about you ---------- */
  function about() {
    S.step = "about"; const p = ctx.profile() || {}; const A = S.about;
    Object.assign(A, { minutesPerDay: A.minutesPerDay || p.minutesPerDay || 30, daysPerWeek: A.daysPerWeek || p.daysPerWeek || 5, focus: A.focus || p.focus || ["listening", "speaking"], goals: A.goals != null ? A.goals : (p.goals || ""), goalDate: A.goalDate || p.goalDate || "", interests: A.interests != null ? A.interests : (p.interests || ""), interestIds: A.interestIds || (Mandapp.interests ? Mandapp.interests.ids() : []) });
    const goals = h("input", { type: "text", value: A.goals, placeholder: t("e.g. pass HSK 5 in June"), oninput: e => A.goals = e.target.value });
    const date = h("input", { type: "date", value: A.goalDate, oninput: e => A.goalDate = e.target.value, style: "max-width:200px" });
    const ints = h("input", { type: "text", value: A.interests, placeholder: t(Mandapp.interests ? "Anything more specific? (optional)" : "e.g. cooking, football, travel in Taiwan"), oninput: e => A.interests = e.target.value });
    show(deepHeader("How do you want to study?", 1), h("div", { class: "card stack" },
      h("div", { class: "note" }, "First a few questions about how you want to study. The week plan on the start screen is built from them."),
      h("label", { class: "lbl" }, "Language / 语言"),
      chips(Object.entries(I18N.LANGS), I18N.lang(), false, v => { I18N.setLang(v); }),
      h("label", { class: "lbl" }, "Minutes per day"),
      chips([10, 20, 30, 45, 60].map(n => [n, t("{n} min", { n })]), A.minutesPerDay, false, v => A.minutesPerDay = v),
      h("label", { class: "lbl" }, "Days per week"),
      chips([3, 4, 5, 6, 7].map(n => [n, String(n)]), A.daysPerWeek, false, v => A.daysPerWeek = v),
      h("label", { class: "lbl" }, "What do you want to focus on?"),
      chips(FOCUS, A.focus, true, v => A.focus = v),
      h("label", { class: "lbl" }, "Goal"), goals,
      h("label", { class: "lbl" }, "Goal date (optional)"), date,
      h("label", { class: "lbl" }, "Interests (used in texts and example sentences)"),
      Mandapp.interests ? Mandapp.interests.picker(new Set(A.interestIds), sel => { A.interestIds = [...sel]; A.pickedInterests = true; }) : null,
      ints,
      h("button", { class: "btn primary block", type: "button", onclick: () => selfAssess() }, "Next"),
      h("button", { class: "btn block", type: "button", onclick: () => { saveAbout(); ctx.toast(t("Saved")); location.hash = "hem"; } }, "Only save this, skip the test")));
  }
  function saveAbout(extra) {
    const A = S.about; const p = Object.assign({}, ctx.profile() || {});
    if (S.mode === "deep" && A.minutesPerDay) Object.assign(p, { minutesPerDay: A.minutesPerDay, daysPerWeek: A.daysPerWeek, focus: A.focus || [], goals: (A.goals || "").trim(), goalDate: A.goalDate || "", interests: (A.interests || "").trim() });
    Object.assign(p, extra || {});
    if (Mandapp.week) Mandapp.week.reset();
    return ctx.saveProfile(p).then(() => interestsAfter()).catch(e => console.warn("placement save", e));
  }

  // interests picked in the deep test are the learner's own choice (confirmed); words in the goal or the free text only
  // become suggestions that the learner says yes or no to on Home
  function interestsAfter() {
    const I = Mandapp.interests; if (!I) return; const A = S.about;
    const more = I.fromText([A.goals, A.interests].join(" "));
    if (S.mode === "deep" && A.pickedInterests) return I.set(A.interestIds || []).then(() => I.suggest(more.filter(id => !(A.interestIds || []).includes(id)), "placement"));
    return I.suggest(more, "placement");
  }

  /* ---------- self-assessment (can-do) ---------- */
  function selfAssess() {
    S.step = "self";
    const hdr = S.mode === "deep" ? deepHeader("Which sentence fits you best?", 2, 0) : quickHeader("Which sentence fits you best?");
    show(hdr, h("div", { class: "card stack" },
      h("div", { class: "note" }, "This is only the starting point. The questions after it decide your level."),
      h("div", { class: "stack", style: "gap:8px" }, CANDO.map(([mu, s]) => h("button", { type: "button", class: "btn block", style: "text-align:left", onclick: () => {
        S.prior = mu; S.self = s;
        if (S.mode === "deep") { vocabStart(); } else { quickStart(); }
      } }, t(s)))),
      h("button", { type: "button", class: "btn ghost block", onclick: () => { S.prior = null; S.self = null; S.mode === "deep" ? vocabStart() : quickStart(); } }, "Not sure, just start")));
  }

  /* ---------- vocabulary: yes/no on real HSK words and made-up words ---------- */
  function realWords(band) { const H = ctx.hsk(); return Object.keys(H).filter(w => H[w] === band && hanCount(w) === w.length && w.length <= 3); }
  function fakeWord(band) {
    const H = ctx.hsk(); const pool = realWords(band).concat(realWords(Math.max(1, band - 1)));
    const chars = [...new Set(pool.join(""))];
    for (let guard = 0; guard < 2000; guard++) {
      const w = chars[Math.floor(Math.random() * chars.length)] + chars[Math.floor(Math.random() * chars.length)];
      if (w[0] === w[1] || H[w] != null || S.used.has(w)) continue;
      if (dictReady && ctx.lookup(w).length) continue;
      if (!dictReady && Object.keys(H).some(k => k.includes(w))) continue;
      return w;
    }
    return null;
  }
  function nextVocab(skillEst) {
    const nFake = S.ans.filter(a => a.kind === "fake").length, nVocab = S.ans.filter(a => a.skill === "vocab").length + nFake;
    const band = clamp(Math.round(skillEst.theta + 0.5 + (nVocab > 3 ? [-1, 0, 0, 0, 1][Math.floor(Math.random() * 5)] : 0)), 1, TOP);
    // about one in four is a made-up word, at least one in the first five
    if ((nVocab >= 2 && nFake === 0) || (nVocab >= 4 && Math.random() < 0.25 && nFake < nVocab / 3)) { const w = fakeWord(band); if (w) return { w, kind: "fake", band }; }
    const cand = realWords(band).filter(w => !S.used.has(w)); const w = cand[Math.floor(Math.random() * cand.length)];
    return w ? { w, kind: "yn", band } : null;
  }
  function vocabShow(x, hdr, done) {
    S.used.add(x.w);
    const answer = yes => { S.ans.push({ skill: "vocab", kind: x.kind, w: x.w, band: x.band, d: x.band - 0.5, yes }); done(); };
    show(hdr, h("div", { class: "card stack", style: "text-align:center" },
      h("div", { class: "note" }, "Answer yes only if you know what it means. Some of the words are made up, to check how sure you are."),
      h("div", { class: "zh", lang: "zh-CN", style: "font-size:3rem;margin:18px 0" }, x.w),
      h("div", { class: "row", style: "justify-content:center;gap:10px" },
        h("button", { class: "btn", type: "button", style: "min-width:120px", onclick: () => answer(false) }, "No"),
        h("button", { class: "btn primary", type: "button", style: "min-width:120px", onclick: () => answer(true) }, "Yes"))));
  }
  function vocabStart() {
    S.step = "vocab"; loading(deepHeader(null, 2, 0), "Loading the dictionary…");
    ensureDict().then(() => { if (S && S.step === "vocab") vocabNext(); });
  }
  function vocabNext() {
    const e = estimate("vocab"); const n = S.ans.filter(a => a.skill === "vocab").length;
    if (n >= VOCAB_MAX || (n >= VOCAB_MIN && e.sd < 0.35)) return listenStart();
    const x = nextVocab(e); if (!x) return listenStart();
    vocabShow(x, deepHeader("Do you know this word?", 2, n / VOCAB_MAX), vocabNext);
  }

  /* ---------- listening: hear a sentence from the sentence bank (native recording, Azure or device voice), pick the one you heard ---------- */
  const lenD = n => 0.5 + n * 0.22;
  function sentD(it) { const sb = Mandapp.level ? Mandapp.level.sentenceBand(it.zh) : null; const ld = lenD(hanCount(it.zh)); return sb == null ? ld : 0.5 * (Math.min(7, sb) - 0.5) + 0.5 * ld; }
  async function listenPool() {
    if (S.listen) return S.listen;
    const SK = ctx.SK && ctx.SK();
    if (SK && SK.whenReady) await Promise.race([SK.whenReady(), new Promise(r => setTimeout(r, 15000))]);
    const all = (SK && SK.sentences ? SK.sentences() : []).filter(i => { const n = hanCount(i.zh); return n >= 3 && n <= 30; });
    S.listen = { all, ok: all.length >= 20 };
    return S.listen;
  }
  function nextListen(est) {
    const L = S.listen; const cand = pick(L.all.filter(i => !S.used.has(i.id)), 150);
    let best = null, bd = 1e9; for (const it of cand) { const d = sentD(it); const dist = Math.abs(d - est.theta); if (dist < bd) { bd = dist; best = Object.assign({ d }, { it }); } }
    if (!best) return null;
    const n = hanCount(best.it.zh);
    const near = L.all.filter(x => x.id !== best.it.id && x.zh !== best.it.zh && Math.abs(hanCount(x.zh) - n) <= 3);
    return { it: best.it, d: best.d, opts: shuffle([best.it].concat(pick(near.length >= 3 ? near : L.all.filter(x => x.id !== best.it.id), 3))) };
  }
  function listenShow(x, hdr, done) {
    S.used.add(x.it.id); let plays = 0;
    const play = async () => {
      const b = await ctx.SK().audio(x.it);
      if (!b) { audio.pause(); plays++; await ctx.speak(x.it.zh); return; }   // no native audio and no Azure key: the device voice reads it
      if (audioUrl) URL.revokeObjectURL(audioUrl); audioUrl = URL.createObjectURL(b); audio.src = audioUrl;
      try { await audio.play(); plays++; } catch { }
    };
    const choose = (o, btn) => {
      const ok = o.id === x.it.id; S.ans.push({ skill: "listening", kind: "mc", g: 0.25, d: x.d, ok, zh: x.it.zh, plays });
      [...list.children].forEach(b => { b.disabled = true; if (b.dataset.id === x.it.id) b.classList.add("on"); });
      if (!ok) btn.style.borderColor = "var(--bad, #c33)";
      setTimeout(() => { audio.pause(); done(); }, ok ? 500 : 1200);
    };
    const list = h("div", { class: "stack" }, x.opts.map(o => { const b = h("button", { type: "button", class: "btn block", "data-id": o.id, lang: "zh-CN", style: "text-align:left;font-size:1.05rem", onclick: () => choose(o, b) }, o.zh); return b; }));
    show(hdr, h("div", { class: "card stack" },
      h("div", { class: "note" }, "Listen (up to two times is normal), then tap the sentence you heard."),
      h("button", { class: "btn primary block", type: "button", onclick: play }, "▶ Listen"), list));
    setTimeout(() => { if (!plays && list.isConnected) play(); }, 300);
  }
  async function listenStart() {
    S.step = "listen"; loading(deepHeader(null, 3, 0), "Loading sentences…");
    await listenPool(); if (!S || S.step !== "listen") return;
    if (!S.listen.ok) return readStart();
    listenNext();
  }
  function listenNext() {
    const n = S.ans.filter(a => a.skill === "listening").length;
    if (n >= LISTEN_N) return readStart();
    const x = nextListen(estimate()); if (!x) return readStart();
    listenShow(x, deepHeader("Which sentence did you hear?", 3, n / LISTEN_N), listenNext);
  }

  /* ---------- quick: can-do, then vocabulary and listening mixed ---------- */
  async function quickStart() {
    S.step = "quick"; loading(quickHeader(null), "Loading…");
    await Promise.all([ensureDict(), listenPool()]); if (!S || S.step !== "quick") return;
    quickNext();
  }
  function quickNext() {
    const e = estimate(); S.qn = S.ans.length;
    if (S.qn >= QUICK_MAX || (S.qn >= QUICK_MIN && e.sd < 0.45)) return finish();
    const listenTurn = S.listen && S.listen.ok && S.qn % 4 === 3;
    if (listenTurn) { const x = nextListen(e); if (x) return listenShow(x, quickHeader("Which sentence did you hear?"), quickNext); }
    const v = nextVocab(estimate("vocab").n ? estimate("vocab") : e); if (!v) return finish();
    vocabShow(v, quickHeader("Do you know this word?"), quickNext);
  }

  /* ---------- reading: short texts with two questions, adaptive ---------- */
  function readStart() { S.step = "read"; readShow(); }
  function readShow() {
    const R = S.read; if (R.done.length >= READ_N) return clozeStart();
    const e = estimate(); const left = READING.map((x, i) => i).filter(i => !R.done.includes(i));
    if (!left.length) return clozeStart();
    const idx = left.sort((a, b) => Math.abs(READING[a].band - 0.3 - e.theta) - Math.abs(READING[b].band - 0.3 - e.theta))[0];
    const T = READING[idx]; R.cur = idx;
    const picks = {};
    const qs = T.qs.map(([q, opts], qi) => {
      const order = shuffle(opts.map((o, k) => [o, k]));
      return h("div", { class: "stack", style: "gap:6px" }, h("div", { lang: "zh-CN", style: "font-weight:600" }, q),
        h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, order.map(([o, k]) => h("button", { type: "button", class: "chip", lang: "zh-CN", "data-k": k, onclick: ev => { picks[qi] = k; [...ev.target.parentNode.children].forEach(c => c.classList.toggle("on", c === ev.target)); } }, o))));
    });
    const record = rights => { rights.forEach(ok => S.ans.push({ skill: "reading", kind: "mc", g: 0.25, d: T.band - 0.3, ok, band: T.band })); R.done.push(idx); readShow(); };
    show(deepHeader("Read the text and answer", 4, R.done.length / READ_N), h("div", { class: "card stack" },
      h("div", { lang: "zh-CN", style: "font-size:1.15rem;line-height:1.9" }, T.text), ...qs,
      h("button", { class: "btn primary block", type: "button", onclick: () => {
        if (Object.keys(picks).length < T.qs.length) { ctx.toast(t("Answer both questions")); return; }
        record(T.qs.map((q, qi) => picks[qi] === 0));
      } }, "Next"),
      h("button", { class: "btn ghost block", type: "button", onclick: () => record(T.qs.map(() => false)) }, "Too hard, skip")));
  }

  /* ---------- grammar: fill in the gap ---------- */
  function clozeStart() { S.step = "cloze"; S.clozeDone = S.clozeDone || []; clozeShow(); }
  function clozeShow() {
    const n = S.clozeDone.length; if (n >= CLOZE_N) return tonesStart();
    const e = estimate(); const left = CLOZE.map((x, i) => i).filter(i => !S.clozeDone.includes(i));
    const idx = shuffle(left).sort((a, b) => Math.abs(CLOZE[a].band - 0.5 - e.theta) - Math.abs(CLOZE[b].band - 0.5 - e.theta))[0];
    const C = CLOZE[idx]; const order = shuffle(C.o.map((o, k) => [o, k]));
    const box = h("div", { class: "stack", style: "gap:8px" }, order.map(([o, k]) => h("button", { type: "button", class: "btn block", lang: "zh-CN", "data-k": k, style: "font-size:1.05rem", onclick: ev => {
      const ok = k === 0; S.ans.push({ skill: "grammar", kind: "mc", g: 0.25, d: C.band - 0.5, ok, band: C.band }); S.clozeDone.push(idx);
      [...box.children].forEach(b => { b.disabled = true; if (b.dataset.k === "0") b.classList.add("primary"); });
      if (!ok) ev.target.style.borderColor = "var(--bad, #c33)";
      setTimeout(clozeShow, ok ? 500 : 1300);
    } }, o)));
    show(deepHeader("Which word fills the gap?", 5, n / CLOZE_N), h("div", { class: "card stack" },
      h("div", { class: "note" }, "Pick what fits best in the gap (___). Two-part answers fill two gaps."),
      h("div", { lang: "zh-CN", style: "font-size:1.3rem;line-height:1.8;text-align:center;margin:10px 0" }, C.s), box));
  }

  /* ---------- tones: hear a two-syllable word, pick its tones ---------- */
  async function tonesStart() {
    S.step = "tones"; loading(deepHeader(null, 6, 0), "Loading…");
    let data = null; try { const r = await fetch("audio/tonpar.json"); if (r.ok) data = await r.json(); } catch { }
    if (!S || S.step !== "tones") return;
    if (!data) { S.tonesResult = null; return finish(); }
    const keys = Object.keys(data).filter(k => data[k] && data[k].length);
    S.tones.keys = keys; S.tones.items = pick(keys, TN).map(k => { const w = data[k][Math.floor(Math.random() * data[k].length)]; return { k, zh: w.zh }; });
    S.tones.i = 0; S.tones.ans = []; tonesShow();
  }
  const pairLabel = k => k[0] + " + " + k[1];
  function tonesShow() {
    const T = S.tones; const x = T.items[T.i]; if (!x) return tonesDone();
    const play = () => { const sk = ctx.SK && ctx.SK(); if (sk && sk.sayWord) { audio.pause(); return sk.sayWord(x.zh); } ctx.speak(x.zh, 0.8); };
    const opts = shuffle([x.k].concat(pick(T.keys.filter(k => k !== x.k), 3)));
    const box = h("div", { class: "row", style: "flex-wrap:wrap;gap:8px;justify-content:center" }, opts.map(k => h("button", { type: "button", class: "btn", style: "min-width:90px", onclick: () => {
      const ok = k === x.k; T.ans.push({ k: x.k, said: k, ok });
      [...box.children].forEach(b => { b.disabled = true; if (b.textContent === pairLabel(x.k)) b.classList.add("primary"); });
      setTimeout(() => { T.i++; tonesShow(); }, ok ? 500 : 1200);
    } }, pairLabel(k))));
    show(deepHeader("Which tones do you hear?", 6, T.i / T.items.length), h("div", { class: "card stack", style: "text-align:center" },
      h("div", { class: "note" }, "A two-syllable word. Pick the tones as they are written (3 + 3 is pronounced 2 + 3)."),
      h("button", { class: "btn primary block", type: "button", onclick: play }, "▶ Listen"), box,
      h("div", { class: "note mono" }, t("{a} of {b}", { a: T.i + 1, b: T.items.length }))));
    setTimeout(play, 250);
  }
  function tonesDone() { const A = S.tones.ans; S.tonesResult = { pct: A.length ? Math.round(A.filter(a => a.ok).length / A.length * 100) : 0, n: A.length }; finish(); }

  /* ---------- result ---------- */
  const WEIGHT = { vocab: 0.35, listening: 0.25, reading: 0.25, grammar: 0.15 };
  function computeResult() {
    const all = estimate(); const skills = {}; let wsum = 0, msum = 0;
    for (const sk of Object.keys(WEIGHT)) {
      const e = estimate(sk); if (!e.n) continue;
      const o = { theta: r1(e.theta), sd: r1(e.sd), band: bandOf(e.theta) };
      const A = S.ans.filter(a => a.skill === sk);
      if (sk === "vocab") Object.assign(o, { words: vocabSize(e.theta), falseYes: Math.round(faRate() * 100) });
      else Object.assign(o, { correct: A.filter(a => a.ok).length, n: A.length });
      skills[sk] = o; wsum += WEIGHT[sk]; msum += WEIGHT[sk] * e.theta;
    }
    if (S.tonesResult) skills.tones = S.tonesResult;
    const theta = S.mode === "deep" && wsum ? msum / wsum : all.theta;
    const level = bandOf(theta);
    return { date: new Date().toISOString().slice(0, 10), mode: S.mode, level, theta: r1(theta), sd: r1(all.sd), label: labelOf(level), self: S.self || null, skills, comment: null };
  }
  function summaryEn(P) {
    const s = P.skills || {}; const p = [];
    if (s.vocab) p.push("vocabulary θ " + s.vocab.theta + " (~" + s.vocab.words + " words)");
    if (s.listening) p.push("listening θ " + s.listening.theta);
    if (s.reading) p.push("reading θ " + s.reading.theta);
    if (s.grammar) p.push("grammar θ " + s.grammar.theta);
    if (s.tones) p.push("tone recognition " + s.tones.pct + " %");
    return (P.mode === "beginner" ? "Beginner, chose to start from zero" : P.mode === "hsk" ? "Chose their HSK level without a test: " + P.label + " (HSK 3.0)" : (P.mode === "deep" ? "Deep" : "Quick") + " test: " + P.label + " (θ " + P.theta + " ± " + P.sd + " on the HSK 3.0 scale, θ = n means HSK n vocabulary mastered, 7 = HSK 7–9)") + (p.length ? ": " + p.join(", ") : "");
  }
  async function finish() {
    audio.pause();
    const P = computeResult(); P.summary = summaryEn(P);
    S.result = P; S.step = "result";
    await saveAbout({ placement: P, level: P.label });
    try { localStorage.setItem("mandapp-placement-offered", "1"); } catch { }
    showResult();
  }
  async function beginner() {
    S.mode = "beginner";
    const P = { date: new Date().toISOString().slice(0, 10), mode: "beginner", level: 0, theta: 0.3, sd: 0.5, label: labelOf(0), skills: {}, comment: null };
    P.summary = summaryEn(P); S.result = P;
    await saveAbout({ placement: P, level: P.label });
    try { localStorage.setItem("mandapp-placement-offered", "1"); } catch { }
    S.step = "pack"; ensureDict().then(() => { if (S && S.step === "pack") packShow(); });
    loading(h("h2", { style: "margin:0" }, t("Your level: {l}", { l: t(P.label) })), "Loading the dictionary…");
  }
  // skip the test: the learner picks the HSK 3.0 level they are at (θ = that level, so words, texts and scenes aim there)
  function pickHsk() {
    S.step = "hsk";
    const lv = (n, label, sub) => h("button", { type: "button", class: "btn block", style: "text-align:left;padding:12px 16px;display:block", onclick: () => setHsk(n) },
      h("b", { style: "display:block" }, label), sub ? h("span", { class: "note", style: "display:block;margin-top:2px" }, t(sub)) : null);
    show(h("h2", { style: "margin:0" }, "Which HSK level are you at?"),
      h("div", { class: "note" }, "Pick the level you have studied or passed (HSK 3.0, the new standard). The app sets up words, sentences, texts and this week's exercises there. You can take the test or change level any time."),
      h("div", { class: "stack", style: "gap:8px" },
        ...[1, 2, 3, 4, 5, 6].map(n => lv(n, "HSK " + n, null)), lv(TOP, "HSK 7–9", "Advanced")),
      h("button", { class: "btn ghost block", type: "button", onclick: () => { S = fresh(); start(); } }, "Back"));
  }
  async function setHsk(n) {
    S.mode = "hsk";
    const P = { date: new Date().toISOString().slice(0, 10), mode: "hsk", level: n, theta: r1(n + 0.2), sd: 0.6, label: labelOf(n), skills: {}, comment: null };
    P.summary = summaryEn(P); S.result = P;
    await saveAbout({ placement: P, level: P.label });
    try { localStorage.setItem("mandapp-placement-offered", "1"); } catch { }
    S.step = "pack"; ensureDict().then(() => { if (S && S.step === "pack") packShow(); });
    loading(h("h2", { style: "margin:0" }, t("Your level: {l}", { l: t(P.label) })), "Loading the dictionary…");
  }
  function showResult() {
    const P = S.result || (ctx.profile() || {}).placement; if (!P) { S = fresh(); return start(); }
    S.result = P; S.step = "result";
    const s = P.skills || {};
    const lvl = x => x == null ? "–" : (bandOf(x) ? labelOf(bandOf(x)) : t("Below HSK 1"));
    const tile = (big, label, sub) => h("div", { class: "tile" }, h("b", null, big), t(label), sub ? h("div", { class: "note" }, sub) : null);
    const comment = h("div", { class: "note" });
    if (P.comment && P.comment.lang === I18N.lang()) comment.textContent = P.comment.text;
    const ask = h("button", { class: "btn block", type: "button", onclick: async () => {
      if (!ctx.hasClaude()) { ctx.toast(ctx.sampleMsg({ code: "no_key" })); return; }
      ask.disabled = true; comment.textContent = t("Generating…");
      try {
        const lang = I18N.lang() === "zh" ? "simple Simplified Chinese (at the learner's level)" : "English";
        const j = await ctx.claude(`A Chinese learner just took a placement test. Results: ${P.summary || summaryEn(P)}. ${ctx.profileSummary()}.
Write a short, warm and concrete comment (3–4 sentences) in ${lang}: what the result means, the most useful thing to focus on the next weeks given their time, focus and weakest skill, and one encouraging observation. Answer only with JSON: {"comment":"..."}`, { modelTier: "quick" });
        const text = String((j && j.comment) || "").trim(); comment.textContent = text;
        const p = Object.assign({}, ctx.profile()); p.placement = Object.assign({}, p.placement, { comment: { lang: I18N.lang(), text } }); await ctx.saveProfile(p);
      } catch (e) { comment.textContent = ctx.sampleMsg(e); }
      ask.disabled = false;
    } }, "Ask Claude for a comment on the result");
    // strengths and weaknesses: a skill at least 0.7 above or below the overall estimate
    const notes = [];
    for (const [k, name] of [["vocab", "Vocabulary"], ["listening", "Listening"], ["reading", "Reading"], ["grammar", "Grammar"]]) {
      if (!s[k] || P.theta == null) continue; const d = s[k].theta - P.theta;
      if (d >= 0.7) notes.push(t("{s} is a strength.", { s: t(name) })); else if (d <= -0.7) notes.push(t("{s} is behind the rest and worth some extra time.", { s: t(name) }));
    }
    const lo = P.theta != null ? Math.max(0, P.theta - (P.sd || 0)) : null, hi = P.theta != null ? Math.min(7, P.theta + (P.sd || 0)) : null;
    show(h("h2", { style: "margin:0" }, t("Your level: {l}", { l: t(P.label || labelOf(P.level)) })),
      h("div", { class: "note" }, t("Placement test {d}", { d: P.date }) + (P.mode ? " · " + t(P.mode === "deep" ? "Deep test" : P.mode === "quick" ? "Quick test" : P.mode === "hsk" ? "Chosen HSK level" : "Starting from zero") : "")
        + (P.theta != null && P.mode !== "beginner" && P.mode !== "hsk" ? " · " + t("estimate {a} (likely {lo}–{hi})", { a: P.theta, lo: r1(lo), hi: r1(hi) }) : "")),
      Object.keys(s).length ? h("div", { class: "tiles", style: "grid-template-columns:repeat(2,1fr)" },
        s.vocab ? tile(lvl(s.vocab.theta), "Vocabulary", t("about {n} words", { n: s.vocab.words })) : null,
        s.listening ? tile(lvl(s.listening.theta), "Listening", t("{a} of {b}", { a: s.listening.correct, b: s.listening.n })) : null,
        s.reading ? tile(lvl(s.reading.theta), "Reading", t("{a} of {b}", { a: s.reading.correct, b: s.reading.n })) : null,
        s.grammar ? tile(lvl(s.grammar.theta), "Grammar", t("{a} of {b}", { a: s.grammar.correct, b: s.grammar.n })) : null,
        s.tones ? tile(s.tones.pct + " %", "Tones", t("{a} of {b}", { a: Math.round(s.tones.pct * s.tones.n / 100), b: s.tones.n })) : null) : null,
      s.vocab && s.vocab.falseYes >= 30 ? h("div", { class: "note" }, "You said yes to many made-up words, so the vocabulary estimate is uncertain.") : null,
      notes.length ? h("div", { class: "note" }, notes.join(" ")) : null,
      P.mode === "quick" ? h("div", { class: "note" }, "The quick test measures vocabulary and listening. Take the deep test for reading, grammar and tones too.") : null,
      h("div", { class: "card stack" }, comment, ask),
      h("button", { class: "btn primary block", type: "button", onclick: () => { S.step = "pack"; loading(h("h2", { style: "margin:0" }, "Practise at your level"), "Loading the dictionary…"); ensureDict().then(() => { if (S && S.step === "pack") packShow(); }); } }, "Set up practice at my level"),
      h("button", { class: "btn ghost block", type: "button", onclick: () => { S = fresh(); start(); } }, "Redo the test"));
  }

  /* ---------- starter pack: content at the learner's level, right away ---------- */
  const DAY = 86400000, KNOWN_DAYS = 60;
  const knownCard = card => { const n = Date.now(); return Object.assign({}, card || {}, { state: 2, stability: KNOWN_DAYS, difficulty: 5, elapsed_days: 0, scheduled_days: KNOWN_DAYS, learning_steps: 0, reps: Math.max(1, (card && card.reps) || 0), lapses: (card && card.lapses) || 0, due: n + KNOWN_DAYS * DAY, last_review: n }); };
  function buildPack(count) {
    const P = S.result; const L = P.level; const nb = clamp(L + 1, 1, TOP);
    const has = w => ctx.hasWord(w);
    const vocabAns = S.ans.filter(a => a.skill === "vocab" && a.kind === "yn");
    // words the learner said they did not know, at or just above their level, first; then the rest of the next band
    const missed = vocabAns.filter(a => !a.yes && a.band <= nb).sort((a, b) => a.band - b.band).map(a => a.w);
    const fill = shuffle(realWords(nb)).concat(L >= 1 && L < TOP ? shuffle(realWords(L)) : []);
    const learn = [...new Set(missed.concat(fill))].filter(w => !has(w)).slice(0, count);
    const known = faRate() < 0.34 ? [...new Set(vocabAns.filter(a => a.yes && a.band <= Math.max(1, L)).map(a => a.w))].filter(w => !has(w) && !learn.includes(w)) : [];
    return { nb, learn, known };
  }
  function packShow() {
    const P = S.result; let count = 20; let addKnown = true;
    let pack = buildPack(count); const removed = new Set();
    const SK = ctx.SK && ctx.SK();
    const sents = SK && SK.sentences ? SK.sentences() : [];
    const fitN = Mandapp.level ? sents.filter(i => Mandapp.level.fits(i.zh, rangeFor(P.level))).length : 0;
    const list = h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" });
    const drawList = () => list.replaceChildren(...pack.learn.map(w => h("button", { type: "button", class: "chip" + (removed.has(w) ? "" : " on"), lang: "zh-CN", title: t("Tap to leave it out"), onclick: () => { removed.has(w) ? removed.delete(w) : removed.add(w); drawList(); } }, w)));
    drawList();
    const knownBox = h("input", { type: "checkbox", checked: true, onchange: e => addKnown = e.target.checked });
    const go = h("button", { class: "btn primary block", type: "button", onclick: async () => {
      go.disabled = true; go.textContent = t("Setting up…");
      const r = await applyPack(pack.learn.filter(w => !removed.has(w)), addKnown ? pack.known : []);
      S.step = "ready"; readyShow(r);
    } }, "Add and start");
    show(h("h2", { style: "margin:0" }, "Practise at your level"),
      h("div", { class: "note" }, t("Your level: {l}. This is what the app sets up now:", { l: t(P.label) })),
      h("div", { class: "card stack" },
        h("b", null, t("New words for Review (HSK {n})", { n: pack.nb >= TOP ? "7–9" : pack.nb })),
        h("div", { class: "note" }, P.mode === "hsk" ? t("Words from the next HSK level. They are introduced a few per day in Review (New words per day in Settings). Tap a word to leave it out. To skip the levels you already know, use Mark HSK levels as known in Word bank.") : t("Words at the edge of your level, starting with the ones you did not know in the test. They are introduced a few per day in Review (New words per day in Settings). Tap a word to leave it out.")),
        chips([10, 20, 30].map(n => [n, String(n)]), count, false, v => { count = v; pack = buildPack(count); removed.clear(); drawList(); }),
        list,
        pack.known.length ? h("label", { class: "row small", style: "align-items:flex-start;gap:8px;flex-wrap:nowrap" }, knownBox, h("span", null, t("Also save the {n} words you said you know as known (first review in about two months)", { n: pack.known.length }))) : null),
      h("div", { class: "card stack" },
        h("b", null, "Shadowing and listening"),
        h("div", { class: "note" }, fitN ? t("In Shadow, the random button under Explore picks sentences at your level ({n} sentences fit).", { n: fitN }) : t("In Shadow, the random button under Explore picks sentences at your level.")),
        h("div", { class: "note" }, P.level <= 3 ? "Listen first is set to medium-length sentences (8–11 characters)." : "Listen first is set to longer sentences (12+ characters).")),
      h("div", { class: "card stack" },
        h("b", null, "This week"),
        h("div", { class: "note" }, "The week plan on the start screen is made again from your time and focus. Generated texts, example sentences and scenes now use this level.")),
      go,
      h("a", { class: "btn ghost block", href: "#hem", style: "text-decoration:none;text-align:center" }, "Skip, go to the start screen"));
  }
  function rangeFor(L) { return [Math.max(1, L - 1), L >= 5 ? TOP + 1 : Math.max(2, L + 1)]; }
  async function applyPack(learn, known) {
    const added = await ctx.addWords(learn.map(w => ({ hanzi: w, extra: { source: "placement" } })));
    const knownN = known.length ? await ctx.addWords(known.map(w => ({ hanzi: w, extra: { source: "placement (known)", known: Date.now() } })), knownCard) : 0;
    try { localStorage.setItem("ls-len", S.result.level <= 3 ? "mid" : "long"); } catch { }
    if (Mandapp.week) Mandapp.week.reset();
    if (Mandapp.activity) Mandapp.activity.record("placement", 1);
    return { added, known: knownN };
  }
  function readyShow(r) {
    const big = (href, title, sub) => h("a", { class: "btn block", href, style: "text-decoration:none;text-align:left;padding:14px 16px;display:block" }, h("b", { style: "display:block" }, t(title)), h("span", { class: "note", style: "display:block" }, sub));
    show(h("h2", { style: "margin:0" }, "You are ready"),
      h("div", { class: "note" }, t("Added {a} new words and {b} known words.", { a: r.added, b: r.known })),
      h("div", { class: "stack", style: "gap:10px" },
        big("#repetera", "Learn your first words", t("Review: new words at your level, a few per day.")),
        big("#skugga", "Shadow", t("Pick a recording or a text and practise it as long as you like.")),
        big("#lyssna", "Listen first", t("Hear a sentence, then read it.")),
        big("#scenes", "Make a scene", t(Mandapp.account && Mandapp.account.enabled ? "A mini course for a real situation, at your level." : "A mini course for a real situation, at your level (needs an API key)."))),
      h("a", { class: "btn primary block", href: "#hem", style: "text-decoration:none;text-align:center" }, "Go to the start screen"));
  }

  /* ---------- module registration ---------- */
  function render() {
    if (!S) S = fresh();
    const fn = { start, clean, about, self: selfAssess, result: showResult, pack: packShow, ready: () => showResult() }[S.step];
    if (fn) return fn();
    // mid-test: start the current section again from its next question
    ({ vocab: vocabNext, listen: listenNext, quick: quickNext, read: readShow, cloze: clozeShow, tones: tonesShow })[S.step]();
  }
  Mandapp.modules.register({
    id: "placement",
    views: [{ id: "placement", title: "Placement test", render(host, qs, c) {
      ctx = c; el = host; host.classList.add("stack");
      const q = new URLSearchParams(qs || "");
      if (q.get("new")) { S = fresh(); history.replaceState(null, "", "#placement"); }
      if (q.get("clean")) { S = fresh(); history.replaceState(null, "", "#placement"); return clean(); }
      if (q.get("result") && (c.profile() || {}).placement) { S = fresh(); S.result = c.profile().placement; history.replaceState(null, "", "#placement"); return showResult(); }
      let cleaned = false; try { cleaned = sessionStorage.getItem("mandapp-cleaned") === "1"; sessionStorage.removeItem("mandapp-cleaned"); } catch { }
      if (cleaned) c.toast(t("Everything is erased. Pick how to find your level."));
      render();
    } }],
    home: { order: 0.5, render(host, c) {
      const p = c.profile() || {}; let later = false; try { later = localStorage.getItem("mandapp-placement-later") === c.dayKey(); } catch { }
      if (p.placement || later) return false;
      host.append(h2(c, "div", { class: "card stack" },
        h2(c, "b", null, t("Find your level")),
        h2(c, "div", { class: "note" }, t("A quick (3 min) or deep (15 min) placement test. Then the app sets up words, sentences and exercises at your level.")),
        h2(c, "div", { class: "row" }, h2(c, "a", { class: "btn primary", href: "#placement", style: "text-decoration:none" }, t("Take the placement test")),
          h2(c, "button", { class: "btn ghost", type: "button", onclick: () => { try { localStorage.setItem("mandapp-placement-later", c.dayKey()); } catch { } host.remove(); } }, t("Later")))));
    } },
    activities: [],
    init(c) {
      ctx = c;
      // first visit: offer the placement test right away (only once, and only for a brand-new learner)
      let offered = false; try { offered = !!localStorage.getItem("mandapp-placement-offered"); } catch { }
      const p = c.profile() || {};
      // a result moved from the HSK 2.0 scale (index.html, migrateProfileHsk3) gets its summary rewritten with the new numbers
      if (p.placement && p.placement.hsk2 && !p.placement.summary3) {
        const P = p.placement; P.summary = summaryEn(P) + " Moved from an HSK 2.0 result (" + (P.hsk2.label || "HSK " + P.hsk2.level) + ") on " + c.dayKey() + "."; P.summary3 = true;
        c.saveProfile(p);
      }
      if (!offered && !p.placement && !c.words().length && (!location.hash || location.hash === "#hem")) {
        try { localStorage.setItem("mandapp-placement-offered", "1"); } catch { }
        location.hash = "placement";
      }
    }
  });
  function h2(c, ...a) { return c.h(...a); }
  window.addEventListener("langchange", () => { if (el && !el.hidden && S && ["start", "about", "self", "result", "pack"].includes(S.step)) render(); });

  /* ---------- strings ---------- */
  I18N.add("zh", {
    "Placement test": "分级测试", "Step {a} of {b}": "第 {a} 步，共 {b} 步", "About you": "关于你", "Vocabulary": "词汇量", "Listening": "听力", "Reading": "阅读", "Tones": "声调", "Grammar": "语法",
    "Cancel": "取消", "Quick test": "快速测试", "Deep test": "深入测试",
    "The test adapts to you: each answer decides how hard the next question is, and it stops when the app is sure enough. Afterwards the app sets up words, sentences and this week's exercises at your level, so you can start practising right away.": "测试会根据你的回答调整：每个答案决定下一题的难度，应用有把握时就结束。之后应用会按你的水平准备词语、句子和本周练习，你马上就可以开始练习。",
    "Last result: {l} ({d})": "上次结果：{l}（{d}）", "Show": "查看",
    "Quick test · about 3 minutes": "快速测试 · 约 3 分钟", "One question about what you can do, then mixed vocabulary and listening questions that adapt to you.": "先回答一个关于你能做什么的问题，然后做词汇和听力混合题，难度会自动调整。",
    "Deep test · about 15 minutes": "深入测试 · 约 15 分钟", "How you want to study, then vocabulary, listening, reading, grammar and tones. A level for each skill.": "先说说你想怎么学，然后测词汇、听力、阅读、语法和声调。每项技能都有一个水平。",
    "I am new to Chinese": "我是零基础", "Skip the test and start from the beginning (HSK 1).": "跳过测试，从头开始（HSK 1）。",
    "I know my HSK level": "我知道自己的 HSK 等级", "Skip the test and pick the HSK level you are at.": "跳过测试，直接选择你的 HSK 等级。", "Which HSK level are you at?": "你现在是 HSK 几级？", "Pick the level you have studied or passed (HSK 3.0, the new standard). The app sets up words, sentences, texts and this week's exercises there. You can take the test or change level any time.": "选择你学过或通过的等级（HSK 3.0 新标准）。应用会按这个等级准备词语、句子、短文和本周练习。你随时可以做测试或更改等级。", "Advanced": "高级", "Chosen HSK level": "自选 HSK 等级", "Words from the next HSK level. They are introduced a few per day in Review (New words per day in Settings). Tap a word to leave it out. To skip the levels you already know, use Mark HSK levels as known in Word bank.": "来自下一个 HSK 等级的词语。它们会在复习中每天介绍几个（在设置中调整每天新词数）。点一下可以去掉某个词。想跳过已经掌握的等级，请在词库里用“标记 HSK 等级为已掌握”。",
    "Start clean": "清空重来", "Erase your progress and start over from zero. Keys and settings are kept.": "清除学习进度，从零开始。密钥和设置会保留。",
    "Tap again to erase everything": "再点一次即全部清除", "Erase my progress": "清除我的进度", "Erasing…": "正在清除…", "Could not erase everything": "无法全部清除",
    "This erases": "会清除", "This is kept": "会保留",
    "Your word bank and reviews, shadowing history and recordings, your own and generated shadow texts, Listen first, tone-pair and ear-training results, scenes, stories, writing, grammar, fluency rounds and voice diary, the activity log, week plan and difficulty, the teacher's chat, comments and notes, idioms, and your profile, interests, goals and placement result.": "词库和复习记录、跟读记录和录音、自己的和生成的跟读文本、先听后读、声调组合和听辨结果、场景、故事、写作、语法、流利度练习和语音日记、活动记录、周计划和难度、老师的聊天、点评和笔记、成语，以及你的个人资料、兴趣、目标和分级结果。",
    "Your Anthropic and Azure keys, the tester token, language, theme, pinyin, first language, voice and practice settings, new words per day, the dictionary, cached voice audio, the example sentences and your test recordings for the pronunciation model.": "Anthropic 和 Azure 密钥、测试令牌、语言、主题、拼音、母语、语音和练习设置、每天新词数、词典、语音缓存、例句，以及为发音模型录的测试录音。",
    "It cannot be undone. Export a backup first if you might want your data back.": "此操作无法撤销。如果以后可能还需要这些数据，请先导出备份。",
    "Export a backup first": "先导出备份", "Back": "返回", "Everything is erased. Pick how to find your level.": "已全部清除。请选择如何测试你的水平。",
    "First a few questions about how you want to study. The week plan on the start screen is built from them.": "先回答几个关于学习方式的问题。首页的周计划会根据这些来安排。",
    "Minutes per day": "每天几分钟", "Days per week": "每周几天", "What do you want to focus on?": "你想重点练习什么？", "Speaking and pronunciation": "口语和发音", "Characters": "汉字",
    "Goal date (optional)": "目标日期（可选）", "Interests (used in texts and example sentences)": "兴趣（用于文章和例句）", "e.g. cooking, football, travel in Taiwan": "如：做饭、足球、去台湾旅行", "Anything more specific? (optional)": "更具体一点？（可选）",
    "Next": "下一步", "Only save this, skip the test": "只保存这些，跳过测试",
    "Which sentence fits you best?": "哪句话最符合你？", "This is only the starting point. The questions after it decide your level.": "这只是起点，后面的题目才决定你的水平。", "Not sure, just start": "不确定，直接开始",
    "I am new to Chinese, or know only a few words": "我刚开始学中文，或者只认识几个词", "I can greet people, introduce myself and use very simple phrases": "我会打招呼、自我介绍，会用很简单的句子",
    "I can talk about my day and everyday things in short sentences": "我能用短句谈自己的一天和日常事情", "I can handle most everyday situations (shopping, travel, eating out), slowly": "我能慢慢应付大部分日常情况（购物、旅行、在外吃饭）",
    "I can talk about familiar topics at length and read simple articles": "我能较长时间地谈熟悉的话题，也能读简单的文章", "I can follow TV series and read news with some help": "在一些帮助下，我能看懂电视剧、读新闻",
    "I can discuss abstract topics and read most texts": "我能讨论抽象话题，能读大部分文章",
    "Do you know this word?": "你认识这个词吗？", "Answer yes only if you know what it means. Some of the words are made up, to check how sure you are.": "只有知道意思时才选“认识”。有些词是编出来的，用来检查你有多确定。",
    "No": "不认识", "Yes": "认识", "Which sentence did you hear?": "你听到的是哪一句？",
    "Listen (up to two times is normal), then tap the sentence you heard.": "听一听（听两遍很正常），然后点你听到的句子。", "Read the text and answer": "阅读短文并回答",
    "Answer both questions": "请回答两个问题", "Too hard, skip": "太难了，跳过", "Loading…": "加载中…", "Loading sentences…": "正在加载句子…",
    "Which word fills the gap?": "哪个词填在空里？", "Pick what fits best in the gap (___). Two-part answers fill two gaps.": "选出最适合填在空（___）里的词。两段的答案填两个空。",
    "Which tones do you hear?": "你听到的是哪几个声调？", "A two-syllable word. Pick the tones as they are written (3 + 3 is pronounced 2 + 3).": "一个双音节词。按书面声调选择（3 + 3 读作 2 + 3）。",
    "Your level: {l}": "你的水平：{l}", "Beginner (below HSK 1)": "零基础（HSK 1 以下）", "Starting from zero": "从零开始", "Placement test {d}": "分级测试 {d}", "about {n} words": "约 {n} 个词",
    "estimate {a} (likely {lo}–{hi})": "估计 {a}（大概 {lo}–{hi}）",
    "You said yes to many made-up words, so the vocabulary estimate is uncertain.": "你对很多编出来的词选了“认识”，所以词汇量估计不太准确。",
    "{s} is a strength.": "{s}是你的强项。", "{s} is behind the rest and worth some extra time.": "{s}比其他方面弱一些，值得多花点时间。",
    "The quick test measures vocabulary and listening. Take the deep test for reading, grammar and tones too.": "快速测试只测词汇和听力。想同时测阅读、语法和声调，请做深入测试。",
    "Ask Claude for a comment on the result": "请 Claude 点评结果", "Set up practice at my level": "按我的水平准备练习", "Redo the test": "重新测试",
    "Practise at your level": "按你的水平练习", "Your level: {l}. This is what the app sets up now:": "你的水平：{l}。应用现在会准备这些：", "New words for Review (HSK {n})": "复习用的新词（HSK {n}）",
    "Words at the edge of your level, starting with the ones you did not know in the test. They are introduced a few per day in Review (New words per day in Settings). Tap a word to leave it out.": "刚好在你水平边缘的词，先放测试中你不认识的。它们会在复习中每天出现几个（每天新词数在设置里）。点一个词可以去掉它。",
    "Tap to leave it out": "点击去掉", "Also save the {n} words you said you know as known (first review in about two months)": "把你说认识的 {n} 个词也存为已认识（大约两个月后第一次复习）",
    "Shadowing and listening": "跟读和听力", "In Shadow, the random button under Explore picks sentences at your level ({n} sentences fit).": "在跟读的“探索”里，“随机”按钮会选适合你水平的句子（有 {n} 个句子合适）。",
    "In Shadow, the random button under Explore picks sentences at your level.": "在跟读的“探索”里，“随机”按钮会选适合你水平的句子。",
    "Listen first is set to medium-length sentences (8–11 characters).": "“先听后读”设为中等长度的句子（8–11 个字）。", "Listen first is set to longer sentences (12+ characters).": "“先听后读”设为较长的句子（12 个字以上）。",
    "This week": "本周", "The week plan on the start screen is made again from your time and focus. Generated texts, example sentences and scenes now use this level.": "首页的周计划会根据你的时间和重点重新制定。生成的文章、例句和场景现在都会用这个水平。",
    "Add and start": "添加并开始", "Setting up…": "正在准备…", "Skip, go to the start screen": "跳过，回到首页",
    "You are ready": "准备好了", "Added {a} new words and {b} known words.": "已添加 {a} 个新词和 {b} 个已认识的词。",
    "Learn your first words": "学习你的第一批词", "Review: new words at your level, a few per day.": "复习：适合你水平的新词，每天几个。",
    "Pick a recording or a text and practise it as long as you like.": "选一段录音或一篇文字，想练多久就练多久。", "Listen first": "先听后读", "Hear a sentence, then read it.": "先听一句，再看文字。",
    "Make a scene": "做一个场景", "A mini course for a real situation, at your level (needs an API key).": "针对真实情境的小课程，按你的水平（需要 API 密钥）。", "A mini course for a real situation, at your level.": "针对真实情境的小课程，按你的水平。",
    "Go to the start screen": "回到首页", "Find your level": "测一测你的水平",
    "A quick (3 min) or deep (15 min) placement test. Then the app sets up words, sentences and exercises at your level.": "快速（3 分钟）或深入（15 分钟）的分级测试。之后应用会按你的水平准备词语、句子和练习。",
    "Later": "以后再说", "Start clean…": "清空重来…", "How do you want to study?": "你想怎么学习？", "Below HSK 1": "HSK 1 以下"
  });
})();
