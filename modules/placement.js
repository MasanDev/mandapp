/* Placement test module.
   Step 1 asks about the learner (language, time, focus, goal, interests). Then four short adaptive tests:
   vocabulary (yes/no with made-up control words, binary search over HSK 1–6), listening (native sentence, pick what you heard),
   reading (short texts with questions) and tones (tone pair recordings). Scores are computed locally.
   Claude is only used (optionally) to write a short comment on the result. The result is saved in the profile:
   profile.placement, profile.level, minutesPerDay, daysPerWeek, focus, goals, goalDate, interests. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);

  /* ---------- fixed reading texts (HSK 2–6), two questions each, first option is correct ---------- */
  const READING = [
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
  const FOCUS = [["listening", "Listening"], ["speaking", "Speaking and pronunciation"], ["reading", "Reading"], ["vocabulary", "Vocabulary"], ["tones", "Tones"], ["characters", "Characters"]];
  const BAND_WORDS = { 1: 150, 2: 149, 3: 295, 4: 598, 5: 1300, 6: 2499 };
  const hanCount = s => [...s].filter(c => /[一-鿿]/.test(c)).length;
  const shuffle = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const pick = (a, n) => shuffle(a).slice(0, n);

  let ctx = null, el = null;
  let S = null;   // state of the current run
  const fresh = () => ({ step: "about", about: {}, vocab: { lo: 1, hi: 6, rounds: 0, bands: {}, queue: [], i: 0, band: 0, ans: [] }, listen: { items: [], i: 0, lvl: 1, ans: [] }, read: { idx: 1, done: [], ans: {} }, tones: { items: [], i: 0, ans: [] }, result: null });
  const audio = new Audio(); let audioUrl = null;

  function h(...a) { return ctx.h(...a); }
  function header(title, n) {
    const steps = ["About you", "Vocabulary", "Listening", "Reading", "Tones"];
    return h("div", { class: "stack", style: "gap:6px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:center" }, h("span", { class: "lbl" }, t("Step {a} of {b}", { a: n, b: steps.length }) + " · " + t(steps[n - 1])),
        h("a", { href: "#skugga", class: "note", onclick: () => audio.pause() }, "Cancel")),
      h("div", { class: "progress" }, h("div", { class: "bar", style: "width:" + Math.round((n - 1) / steps.length * 100) + "%" })),
      title ? h("h2", { style: "margin:4px 0 0" }, title) : null);
  }
  function chips(opts, sel, multi, onchange) {
    const box = h("div", { class: "row", role: "group", style: "flex-wrap:wrap;gap:6px" });
    const cur = new Set([].concat(sel || []));
    const draw = () => box.replaceChildren(...opts.map(([v, label]) => h("button", { type: "button", class: "chip" + (cur.has(v) ? " on" : ""), onclick: () => {
      if (multi) { cur.has(v) ? cur.delete(v) : cur.add(v); } else { cur.clear(); cur.add(v); }
      draw(); onchange(multi ? [...cur] : v);
    } }, t(label))));
    draw(); return box;
  }

  /* ---------- step 1: about you ---------- */
  function about() {
    const p = ctx.profile() || {}; const A = S.about;
    Object.assign(A, { minutesPerDay: A.minutesPerDay || p.minutesPerDay || 30, daysPerWeek: A.daysPerWeek || p.daysPerWeek || 5, focus: A.focus || p.focus || ["listening", "speaking"], goals: A.goals != null ? A.goals : (p.goals || ""), goalDate: A.goalDate || p.goalDate || "", interests: A.interests != null ? A.interests : (p.interests || "") });
    const goals = h("input", { type: "text", value: A.goals, placeholder: t("e.g. pass HSK 5 in June"), oninput: e => A.goals = e.target.value });
    const date = h("input", { type: "date", value: A.goalDate, oninput: e => A.goalDate = e.target.value, style: "max-width:200px" });
    const ints = h("input", { type: "text", value: A.interests, placeholder: t("e.g. cooking, football, travel in Taiwan"), oninput: e => A.interests = e.target.value });
    el.replaceChildren(header("How do you want to study?", 1), h("div", { class: "card stack" },
      h("div", { class: "note" }, "About ten minutes. First a few questions about how you want to study, then four short tests. The app uses the result to pick the level of texts, sentences and words. You can redo it at any time under Settings."),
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
      h("label", { class: "lbl" }, "Interests (used in texts and example sentences)"), ints,
      h("button", { class: "btn primary block", type: "button", onclick: () => { S.step = "vocab"; vocabNext(); } }, "Start the test"),
      h("button", { class: "btn block", type: "button", onclick: () => { saveAbout(); ctx.toast(t("Saved")); location.hash = "skugga"; } }, "Only save this, skip the test")));
  }
  function saveAbout(extra) {
    const A = S.about; const p = Object.assign({}, ctx.profile() || {});
    Object.assign(p, { minutesPerDay: A.minutesPerDay, daysPerWeek: A.daysPerWeek, focus: A.focus || [], goals: (A.goals || "").trim(), goalDate: A.goalDate || "", interests: (A.interests || "").trim() }, extra || {});
    if (Mandapp.week) Mandapp.week.reset();
    return ctx.saveProfile(p).catch(e => console.warn("placement save", e));
  }

  /* ---------- vocabulary: yes/no with made-up control words ---------- */
  function realWords(band) { const H = ctx.hsk(); return Object.keys(H).filter(w => H[w] === band && hanCount(w) === w.length && w.length <= 3); }
  function fakeWords(band, n) {
    const H = ctx.hsk(); const pool = realWords(band).concat(realWords(Math.max(1, band - 1)));
    const chars = [...new Set(pool.join(""))]; const out = new Set(); let guard = 0;
    while (out.size < n && guard++ < 2000) {
      const w = chars[Math.floor(Math.random() * chars.length)] + chars[Math.floor(Math.random() * chars.length)];
      if (w[0] === w[1] || H[w] != null || out.has(w)) continue;
      if (ctx.lookup && ctx.lookup(w).length) continue;
      if (!ctx.lookup || !dictReady) { if (Object.keys(H).some(k => k.includes(w))) continue; }
      out.add(w);
    }
    return [...out];
  }
  let dictReady = false;
  function vocabStartBand() {
    const V = S.vocab; if (V.rounds >= 3 || V.lo > V.hi) return vocabDone();
    V.band = Math.round((V.lo + V.hi) / 2);
    const real = pick(realWords(V.band), 8).map(w => ({ w, real: true })); const fake = fakeWords(V.band, 3).map(w => ({ w, real: false }));
    V.queue = shuffle(real.concat(fake)); V.i = 0; V.cur = { yesReal: 0, real: real.length, yesFake: 0, fake: fake.length };
    vocabShow();
  }
  function vocabNext() {
    const p = ctx.loadDict ? ctx.loadDict().then(() => { dictReady = true; }).catch(() => { }) : Promise.resolve();
    el.replaceChildren(header(null, 2), h("div", { class: "card" }, h("div", { class: "note" }, "Loading the dictionary…")));
    Promise.race([p, new Promise(r => setTimeout(r, 8000))]).then(() => { if (S.step === "vocab") vocabStartBand(); });
  }
  function vocabShow() {
    const V = S.vocab; const x = V.queue[V.i]; if (!x) return vocabBandDone();
    const answer = yes => { if (yes) x.real ? V.cur.yesReal++ : V.cur.yesFake++; V.ans.push({ w: x.w, real: x.real, yes, band: V.band }); V.i++; vocabShow(); };
    el.replaceChildren(header("Do you know this word?", 2), h("div", { class: "card stack", style: "text-align:center" },
      h("div", { class: "note" }, "Answer yes only if you know what it means. Some of the words are made up, to check how sure you are."),
      h("div", { class: "zh", lang: "zh-CN", style: "font-size:3rem;margin:18px 0" }, x.w),
      h("div", { class: "row", style: "justify-content:center;gap:10px" },
        h("button", { class: "btn", type: "button", style: "min-width:120px", onclick: () => answer(false) }, "No"),
        h("button", { class: "btn primary", type: "button", style: "min-width:120px", onclick: () => answer(true) }, "Yes")),
      h("div", { class: "note mono" }, t("{a} of {b}", { a: V.i + 1, b: V.queue.length }) + " · " + t("round {n}", { n: V.rounds + 1 }))));
  }
  // share of real words known, corrected for guessing with the made-up words
  function known(c) { const hit = c.real ? c.yesReal / c.real : 0; const fa = c.fake ? c.yesFake / c.fake : 0; return fa >= 1 ? 0 : Math.max(0, (hit - fa) / (1 - fa)); }
  function vocabBandDone() {
    const V = S.vocab; const k = known(V.cur); V.bands[V.band] = { known: Math.round(k * 100) / 100, yesFake: V.cur.yesFake, fake: V.cur.fake }; V.rounds++;
    if (k >= 0.7) V.lo = V.band + 1; else V.hi = V.band - 1;
    vocabStartBand();
  }
  function vocabDone() {
    const V = S.vocab; const level = Math.max(0, Math.min(6, V.hi));
    let words = 0; for (let b = 1; b <= 6; b++) { const r = V.bands[b]; const k = r ? r.known : (b <= level ? 0.9 : (b === level + 1 ? 0.3 : 0.05)); words += BAND_WORDS[b] * k; }
    const fakeYes = V.ans.filter(a => !a.real && a.yes).length, fakeN = V.ans.filter(a => !a.real).length;
    S.vocabResult = { band: level, words: Math.round(words / 50) * 50, bands: V.bands, falseYes: fakeN ? Math.round(fakeYes / fakeN * 100) : 0 };
    S.step = "listen"; listenStart();
  }

  /* ---------- listening: hear a native sentence, pick the one you heard ---------- */
  const LBUCKETS = [[3, 6, 2], [7, 10, 3], [11, 15, 4], [16, 40, 5]];   // [min chars, max chars, HSK band]
  async function listenStart() {
    el.replaceChildren(header(null, 3), h("div", { class: "card" }, h("div", { class: "note" }, "Loading sentences…")));
    const SK = ctx.SK && ctx.SK();
    if (SK && SK.whenReady) await Promise.race([SK.whenReady(), new Promise(r => setTimeout(r, 15000))]);
    const all = SK && SK.sentences ? SK.sentences() : [];
    S.listen.pool = LBUCKETS.map(([a, b]) => all.filter(i => { const n = hanCount(i.zh); return n >= a && n <= b; }));
    if (S.listen.pool.some(p => p.length < 6)) { S.listenResult = null; S.step = "read"; return readShow(); }
    S.listen.lvl = 1; S.listen.i = 0; S.listen.ans = []; S.listen.used = new Set(); listenShow();
  }
  const LN = 6;
  async function listenShow() {
    const L = S.listen; if (L.i >= LN) return listenDone();
    const pool = L.pool[L.lvl].filter(i => !L.used.has(i.id)); const it = pool[Math.floor(Math.random() * pool.length)]; L.used.add(it.id);
    const opts = shuffle([it].concat(pick(pool.filter(x => x.id !== it.id && x.zh !== it.zh), 3)));
    let plays = 0;
    const play = async () => {
      const b = await ctx.SK().audio(it); if (!b) { ctx.toast(t("The audio could not be fetched")); return; }
      if (audioUrl) URL.revokeObjectURL(audioUrl); audioUrl = URL.createObjectURL(b); audio.src = audioUrl;
      try { await audio.play(); plays++; } catch { }
    };
    const choose = (x, btn) => {
      const ok = x.id === it.id; L.ans.push({ zh: it.zh, lvl: L.lvl, ok, plays });
      [...list.children].forEach(b => { b.disabled = true; if (b.dataset.id === it.id) b.classList.add("on"); });
      if (!ok) btn.style.borderColor = "var(--bad, #c33)";
      L.lvl = Math.max(0, Math.min(LBUCKETS.length - 1, L.lvl + (ok ? 1 : -1)));
      setTimeout(() => { L.i++; listenShow(); }, ok ? 500 : 1200);
    };
    const list = h("div", { class: "stack" }, opts.map(x => { const b = h("button", { type: "button", class: "btn block", "data-id": x.id, lang: "zh-CN", style: "text-align:left;font-size:1.05rem", onclick: () => choose(x, b) }, x.zh); return b; }));
    el.replaceChildren(header("Which sentence did you hear?", 3), h("div", { class: "card stack" },
      h("div", { class: "note" }, "Listen (up to two times is normal), then tap the sentence you heard."),
      h("button", { class: "btn primary block", type: "button", onclick: play }, "▶ Listen"), list,
      h("div", { class: "note mono" }, t("{a} of {b}", { a: L.i + 1, b: LN }))));
    setTimeout(() => { if (S.step === "listen" && !plays) play(); }, 300);
  }
  function listenDone() {
    const A = S.listen.ans; let band = 1;
    for (let k = 0; k < LBUCKETS.length; k++) { const at = A.filter(a => a.lvl === k); if (at.length && at.filter(a => a.ok).length / at.length >= 0.5) band = LBUCKETS[k][2]; }
    if (!A.some(a => a.ok)) band = 1;
    S.listenResult = { band, correct: A.filter(a => a.ok).length, n: A.length };
    audio.pause(); S.step = "read"; readShow();
  }

  /* ---------- reading: short texts with two questions, adaptive ---------- */
  function readShow() {
    const R = S.read; const T = READING[R.idx];
    if (!T || R.done.includes(R.idx) || R.done.length >= 3) return readDone();
    const picks = {};
    const qs = T.qs.map(([q, opts], qi) => {
      const order = shuffle(opts.map((o, k) => [o, k]));
      const row = h("div", { class: "stack", style: "gap:6px" }, h("div", { lang: "zh-CN", style: "font-weight:600" }, q),
        h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, order.map(([o, k]) => h("button", { type: "button", class: "chip", lang: "zh-CN", onclick: e => { picks[qi] = k; [...e.target.parentNode.children].forEach(c => c.classList.toggle("on", c === e.target)); } }, o))));
      return row;
    });
    el.replaceChildren(header("Read the text and answer", 4), h("div", { class: "card stack" },
      h("div", { lang: "zh-CN", style: "font-size:1.15rem;line-height:1.9" }, T.text), ...qs,
      h("button", { class: "btn primary block", type: "button", onclick: () => {
        if (Object.keys(picks).length < T.qs.length) { ctx.toast(t("Answer both questions")); return; }
        const right = Object.values(picks).filter(k => k === 0).length;
        R.ans[T.band] = right; R.done.push(R.idx);
        R.idx = right === T.qs.length ? R.idx + 1 : R.idx - 1;
        readShow();
      } }, "Next"),
      h("button", { class: "btn ghost block", type: "button", onclick: () => { R.ans[T.band] = 0; R.done.push(R.idx); R.idx--; readShow(); } }, "Too hard, skip")));
  }
  function readDone() {
    const ans = S.read.ans; let band = 1;
    for (const b of Object.keys(ans).map(Number).sort((a, b) => a - b)) if (ans[b] === 2) band = Math.max(band, b);
    if (Object.values(ans).every(v => v < 2)) band = Math.min(...Object.keys(ans).map(Number)) - 1 || 1;
    S.readResult = { band: Math.max(1, band), answers: ans };
    S.step = "tones"; tonesStart();
  }

  /* ---------- tones: hear a two-syllable word, pick its tones ---------- */
  const TN = 8;
  async function tonesStart() {
    el.replaceChildren(header(null, 5), h("div", { class: "card" }, h("div", { class: "note" }, "Loading…")));
    let data = null; try { const r = await fetch("audio/tonpar.json"); if (r.ok) data = await r.json(); } catch { }
    if (!data) { S.tonesResult = null; return finish(); }
    const keys = Object.keys(data).filter(k => data[k] && data[k].length);
    S.tones.keys = keys; S.tones.items = pick(keys, TN).map(k => { const w = data[k][Math.floor(Math.random() * data[k].length)]; return { k, zh: w.zh }; });
    S.tones.i = 0; S.tones.ans = []; tonesShow();
  }
  const pairLabel = k => k[0] + " + " + k[1];
  function tonesShow() {
    const T = S.tones; const x = T.items[T.i]; if (!x) return tonesDone();
    const play = () => { audio.src = "audio/tonpar/" + encodeURIComponent(x.zh) + ".mp3"; audio.play().catch(() => ctx.toast(t("Could not play"))); };
    const opts = shuffle([x.k].concat(pick(T.keys.filter(k => k !== x.k), 3)));
    const box = h("div", { class: "row", style: "flex-wrap:wrap;gap:8px;justify-content:center" }, opts.map(k => h("button", { type: "button", class: "btn", style: "min-width:90px", onclick: e => {
      const ok = k === x.k; T.ans.push({ k: x.k, said: k, ok });
      [...box.children].forEach(b => { b.disabled = true; if (b.textContent === pairLabel(x.k)) b.classList.add("primary"); });
      setTimeout(() => { T.i++; tonesShow(); }, ok ? 500 : 1200);
    } }, pairLabel(k))));
    el.replaceChildren(header("Which tones do you hear?", 5), h("div", { class: "card stack", style: "text-align:center" },
      h("div", { class: "note" }, "A two-syllable word. Pick the tones as they are written (3 + 3 is pronounced 2 + 3)."),
      h("button", { class: "btn primary block", type: "button", onclick: play }, "▶ Listen"), box,
      h("div", { class: "note mono" }, t("{a} of {b}", { a: T.i + 1, b: T.items.length }))));
    setTimeout(play, 250);
  }
  function tonesDone() { const A = S.tones.ans; S.tonesResult = { pct: A.length ? Math.round(A.filter(a => a.ok).length / A.length * 100) : 0, n: A.length }; finish(); }

  /* ---------- result ---------- */
  function overallBand() {
    const b = [S.vocabResult && S.vocabResult.band, S.listenResult && S.listenResult.band, S.readResult && S.readResult.band].filter(x => x != null);
    if (!b.length) return 1; b.sort((x, y) => x - y); return Math.max(1, b[Math.floor((b.length - 1) / 2)]);
  }
  function summaryEn(level) {
    const p = [];
    if (S.vocabResult) p.push("vocabulary " + (S.vocabResult.band ? "about HSK " + S.vocabResult.band : "below HSK 1") + " (~" + S.vocabResult.words + " words)");
    if (S.listenResult) p.push("listening HSK " + S.listenResult.band);
    if (S.readResult) p.push("reading HSK " + S.readResult.band);
    if (S.tonesResult) p.push("tone recognition " + S.tonesResult.pct + " %");
    return "Overall HSK " + level + ": " + p.join(", ");
  }
  async function finish() {
    audio.pause();
    const level = overallBand(); const date = new Date().toISOString().slice(0, 10);
    const placement = { date, level, vocab: S.vocabResult, listening: S.listenResult, reading: S.readResult, tones: S.tonesResult, summary: summaryEn(level), comment: null };
    S.result = placement; S.step = "result";
    await saveAbout({ placement, level: "HSK " + level });
    try { localStorage.setItem("mandapp-placement-offered", "1"); } catch { }
    showResult();
  }
  function showResult() {
    const P = S.result || (ctx.profile() || {}).placement; if (!P) { S = fresh(); return about(); }
    const tile = (big, label, sub) => h("div", { class: "tile" }, h("b", null, big), t(label), sub ? h("div", { class: "note" }, sub) : null);
    const comment = h("div", { class: "note" });
    if (P.comment && P.comment.lang === I18N.lang()) comment.textContent = P.comment.text;
    const ask = h("button", { class: "btn block", type: "button", onclick: async () => {
      if (!ctx.hasClaude()) { ctx.toast(ctx.sampleMsg({ code: "no_key" })); return; }
      ask.disabled = true; comment.textContent = t("Claude is writing…");
      try {
        const lang = I18N.lang() === "zh" ? "simple Simplified Chinese (at the learner's level)" : "English";
        const j = await ctx.claude(`A Chinese learner just took a placement test. Results: ${P.summary}. ${ctx.profileSummary()}.
Write a short, warm and concrete comment (3–4 sentences) in ${lang}: what the result means, the most useful thing to focus on the next weeks given their time and focus, and one encouraging observation. Answer only with JSON: {"comment":"..."}`, { modelTier: "quick" });
        const text = String((j && j.comment) || "").trim(); comment.textContent = text;
        const p = Object.assign({}, ctx.profile()); p.placement = Object.assign({}, p.placement, { comment: { lang: I18N.lang(), text } }); await ctx.saveProfile(p);
      } catch (e) { comment.textContent = ctx.sampleMsg(e); }
      ask.disabled = false;
    } }, "Ask Claude for a comment on the result");
    el.replaceChildren(h("h2", { style: "margin:0" }, t("Your level: HSK {n}", { n: P.level })),
      h("div", { class: "note" }, t("Placement test {d}", { d: P.date })),
      h("div", { class: "tiles", style: "grid-template-columns:repeat(2,1fr)" },
        P.vocab ? tile(P.vocab.band ? "HSK " + P.vocab.band : t("Below HSK 1"), "Vocabulary", t("about {n} words", { n: P.vocab.words })) : null,
        P.listening ? tile("HSK " + P.listening.band, "Listening", t("{a} of {b}", { a: P.listening.correct, b: P.listening.n })) : null,
        P.reading ? tile("HSK " + P.reading.band, "Reading") : null,
        P.tones ? tile(P.tones.pct + " %", "Tones", t("{a} of {b}", { a: Math.round(P.tones.pct * P.tones.n / 100), b: P.tones.n })) : null),
      P.vocab && P.vocab.falseYes >= 50 ? h("div", { class: "note" }, "You said yes to many made-up words, so the vocabulary estimate is uncertain.") : null,
      h("div", { class: "card stack" }, h("div", { class: "note" }, "The app now uses this level for texts, example sentences and new words. It is adjusted as you study, and you can redo the test at any time."), comment, ask),
      h("a", { class: "btn primary block", href: "#skugga", style: "text-decoration:none;text-align:center" }, "Go to the start screen"),
      h("button", { class: "btn ghost block", type: "button", onclick: () => { S = fresh(); about(); } }, "Redo the test"));
  }

  /* ---------- module registration ---------- */
  Mandapp.modules.register({
    id: "placement",
    views: [{ id: "placement", title: "Placement test", render(host, qs, c) {
      ctx = c; el = host; host.classList.add("stack");
      const q = new URLSearchParams(qs || "");
      if (q.get("new")) { S = fresh(); history.replaceState(null, "", "#placement"); }
      if (q.get("result") && (c.profile() || {}).placement) { S = S || fresh(); S.step = "result"; return showResult(); }
      if (!S) S = fresh();
      if (S.step === "result") return showResult();
      ({ about, vocab: vocabShow, listen: listenShow, read: readShow, tones: tonesShow })[S.step]();
    } }],
    home: { order: 0.5, render(host, c) {
      const p = c.profile() || {}; let later = false; try { later = localStorage.getItem("mandapp-placement-later") === c.dayKey(); } catch { }
      if (p.placement || later) return false;
      host.append(h2(c, "div", { class: "card stack" },
        h2(c, "b", null, t("Find your level")),
        h2(c, "div", { class: "note" }, t("A ten-minute placement test, so the app can choose texts, sentences and words at the right level.")),
        h2(c, "div", { class: "row" }, h2(c, "a", { class: "btn primary", href: "#placement", style: "text-decoration:none" }, t("Take the placement test")),
          h2(c, "button", { class: "btn ghost", type: "button", onclick: () => { try { localStorage.setItem("mandapp-placement-later", c.dayKey()); } catch { } host.remove(); } }, t("Later")))));
    } },
    init(c) {
      ctx = c;
      // first visit: offer the placement test right away (only once, and only for a brand-new learner)
      let offered = false; try { offered = !!localStorage.getItem("mandapp-placement-offered"); } catch { }
      const p = c.profile() || {};
      if (!offered && !p.placement && !c.words().length && (!location.hash || location.hash === "#skugga")) {
        try { localStorage.setItem("mandapp-placement-offered", "1"); } catch { }
        location.hash = "placement";
      }
    }
  });
  function h2(c, ...a) { return c.h(...a); }
  window.addEventListener("langchange", () => { if (el && !el.hidden && S && S.step === "about") about(); else if (el && !el.hidden && S && S.step === "result") showResult(); });

  /* ---------- strings ---------- */
  I18N.add("zh", {
    "Placement test": "分级测试", "Step {a} of {b}": "第 {a} 步，共 {b} 步", "About you": "关于你", "Vocabulary": "词汇量", "Listening": "听力", "Reading": "阅读", "Tones": "声调",
    "Cancel": "取消", "About ten minutes. First a few questions about how you want to study, then four short tests. The app uses the result to pick the level of texts, sentences and words. You can redo it at any time under Settings.": "大约十分钟。先回答几个关于学习方式的问题，然后做四个小测试。应用会根据结果选择文章、句子和词语的难度。你可以随时在设置中重新测试。",
    "Minutes per day": "每天几分钟", "Days per week": "每周几天", "What do you want to focus on?": "你想重点练习什么？", "Speaking and pronunciation": "口语和发音", "Characters": "汉字",
    "Goal date (optional)": "目标日期（可选）", "Interests (used in texts and example sentences)": "兴趣（用于文章和例句）", "e.g. cooking, football, travel in Taiwan": "如：做饭、足球、去台湾旅行",
    "Start the test": "开始测试", "Only save this, skip the test": "只保存这些，跳过测试", "Do you know this word?": "你认识这个词吗？",
    "Answer yes only if you know what it means. Some of the words are made up, to check how sure you are.": "只有知道意思时才选“认识”。有些词是编出来的，用来检查你有多确定。",
    "No": "不认识", "Yes": "认识", "round {n}": "第 {n} 轮", "Which sentence did you hear?": "你听到的是哪一句？",
    "Listen (up to two times is normal), then tap the sentence you heard.": "听一听（听两遍很正常），然后点你听到的句子。", "Read the text and answer": "阅读短文并回答",
    "Answer both questions": "请回答两个问题", "Too hard, skip": "太难了，跳过", "Loading…": "加载中…", "Which tones do you hear?": "你听到的是哪几个声调？",
    "A two-syllable word. Pick the tones as they are written (3 + 3 is pronounced 2 + 3).": "一个双音节词。按书面声调选择（3 + 3 读作 2 + 3）。",
    "Your level: HSK {n}": "你的水平：HSK {n}", "Placement test {d}": "分级测试 {d}", "about {n} words": "约 {n} 个词",
    "You said yes to many made-up words, so the vocabulary estimate is uncertain.": "你对很多编出来的词选了“认识”，所以词汇量估计不太准确。",
    "The app now uses this level for texts, example sentences and new words. It is adjusted as you study, and you can redo the test at any time.": "应用现在会按这个水平选择文章、例句和新词。学习过程中会自动调整，你也可以随时重新测试。",
    "Ask Claude for a comment on the result": "请 Claude 点评结果", "Go to the start screen": "回到首页", "Redo the test": "重新测试",
    "Find your level": "测一测你的水平", "A ten-minute placement test, so the app can choose texts, sentences and words at the right level.": "十分钟的分级测试，让应用为你选择合适难度的文章、句子和词语。",
    "Later": "以后再说", "How do you want to study?": "你想怎么学习？", "Below HSK 1": "HSK 1 以下", "Listening and reading": "听力和阅读"
  });
})();
