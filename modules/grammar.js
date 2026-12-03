/* Grammar: patterns (语法点) learned in four steps, following the research summary in the project
   (explicit explanation first, then structured input, spaced retrieval and output with corrective feedback):
   1 Understand  – a pattern card: formula, a short explanation by Claude, pitfalls, examples, sentences from the sentence bank with the pattern.
   2 Notice      – "Hear the grammar" (#grammar-hear): structured input. You hear a sentence without the text and answer a
                   question about its meaning that only the pattern can answer (who did what with 把/被, finished or not …).
                   Without an API key: sentences from the sentence bank (native recordings when switched on,
                   otherwise the Azure or device voice), "did you hear the pattern?".
   3 Retrieve    – "Build sentences" (#grammar-review): build a new sentence with the pattern from word tiles or say it from
                   the English, scheduled per pattern with FSRS; a new sentence every time so no single sentence is memorised.
   4 Use         – a short task (in the current scene if there is one), you write 2–3 sentences, Claude first gives a hint
                   that lets you correct yourself and only then the corrected version. Mistakes are kept per pattern.
   The patterns of the week also go into generated shadowing texts, and Listen first sentences.
   Data in IndexedDB (kv "grammar-v1"); the pattern list is modules/grammar-patterns.js. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "grammar-v1";
  const PATTERNS = (window.MandappGrammarPatterns || []).map(p => Object.assign({}, p, { rx: new RegExp(p.re) }));
  const P = id => PATTERNS.find(p => p.id === id) || null;
  let ctx = null, G = { p: {}, week: null }, loaded = null;
  const load = () => loaded || (loaded = ctx.kv.get(KEY).then(v => { if (v && v.p) G = Object.assign({ p: {}, week: null }, v); }).catch(() => { }));
  const save = () => ctx.kv.set(KEY, G).catch(e => console.warn("grammar save", e));
  const str = (x, n) => String(x == null ? "" : x).slice(0, n || 400);
  const day = () => Mandapp.activity.day();
  const rec = id => G.p[id] || (G.p[id] = { id, status: "", info: null, hear: [], build: [], seen: [], stats: { hr: 0, ht: 0, br: 0, bt: 0 }, mistakes: [], steps: {} });
  const isLearning = id => !!(G.p[id] && G.p[id].status === "learning");
  const learning = () => Object.values(G.p).filter(r => r.status === "learning" && P(r.id));
  const dueList = () => learning().filter(r => r.card && r.card.due <= Date.now()).sort((a, b) => a.card.due - b.card.due);
  const band = () => { try { return Math.max(1, Math.min(6, Mandapp.level.get().band || 1)); } catch { return 4; } };
  const lvl = () => Mandapp.difficulty ? Mandapp.difficulty.prompt("topic") : "Pitch it at their level.";
  const shuffle = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const PUNCT = /[，。！？、；：,.!?;:“”"'‘’《》（）()…—\s]/g;
  const han = s => [...String(s || "")].filter(c => /[㐀-鿿]/.test(c)).length;

  /* ---------- FSRS, one card per pattern (same settings as the word cards) ---------- */
  let F = null;
  const fsrs = () => F || (F = FSRS.fsrs(FSRS.generatorParameters({ request_retention: 0.9, enable_fuzz: true, enable_short_term: true })));
  const RATINGS = [["Again", 1], ["Hard", 2], ["Good", 3], ["Easy", 4]];
  async function startLearning(id) {
    const r = rec(id); if (r.status === "learning") return false;
    r.status = "learning"; r.added = Date.now(); if (!r.card) r.card = window.newCardData(); r.steps.understand = r.steps.understand || day();
    addToWeek(id); await save(); return true;
  }
  function rate(r, g) { r.card = window.cardToData(fsrs().next(window.dataToCard(r.card), new Date(), g).card); if (g === 1 && r.known) { delete r.known; delete r.knownPrev; delete r.knownBatch; } }

  /* ---------- mark as known: a pattern you already master gets a card due in about two months (same as known words);
     the first Again in Build sentences puts it back into normal review. The state before is kept so it can be undone. ---------- */
  const KNOWN_DAYS = 60;
  const knownCard = card => { const n = Date.now(); return Object.assign({}, card || window.newCardData(), { state: 2, stability: KNOWN_DAYS, difficulty: 5, elapsed_days: 0, scheduled_days: KNOWN_DAYS, learning_steps: 0, reps: Math.max(1, (card && card.reps) || 0), lapses: (card && card.lapses) || 0, due: n + KNOWN_DAYS * 864e5, last_review: n }); };
  const isKnown = id => !!(G.p[id] && G.p[id].known && G.p[id].status === "learning");
  function markKnown(id, batch) {
    const r = rec(id); if (r.known) return false;
    r.knownPrev = { status: r.status || "", card: r.card ? JSON.parse(JSON.stringify(r.card)) : null };
    r.status = "learning"; r.card = knownCard(r.card); r.known = Date.now(); r.steps.understand = r.steps.understand || day();
    if (batch) r.knownBatch = batch; else delete r.knownBatch;
    if (G.week) G.week.ids = G.week.ids.filter(x => x !== id);
    return true;
  }
  function unmarkKnown(id) {
    const r = G.p[id]; if (!r || !r.known) return false;
    const pv = r.knownPrev || { status: "", card: null };
    r.status = pv.status; r.card = pv.card || (pv.status === "learning" ? window.newCardData() : r.card);
    if (!pv.status && !pv.card) delete r.card;
    delete r.known; delete r.knownPrev; delete r.knownBatch; return true;
  }
  function preview(r) { try { const x = fsrs().repeat(window.dataToCard(r.card), new Date()); const out = {}; for (const [, g] of RATINGS) out[g] = +new Date(x[g].card.due) - Date.now(); return out; } catch { return {}; } }

  /* ---------- the week's patterns ---------- */
  const weekKey = () => day(Mandapp.activity.weekStart());
  function suggestions(n) {
    const b = band(); const order = [b, b - 1, b + 1, b - 2, b + 2].filter(x => x >= 1 && x <= 6);
    const out = []; for (const l of order) for (const p of PATTERNS) if (p.hsk === l && !G.p[p.id]?.status && out.length < n) out.push(p.id);
    return out;
  }
  function weekIds() {
    const wk = weekKey();
    if (!G.week || G.week.wk !== wk) {
      const young = learning().filter(r => (r.card?.stability || 0) < 21).sort((a, b) => (b.added || 0) - (a.added || 0)).map(r => r.id).slice(0, 3);
      G.week = { wk, ids: young.concat(suggestions(3 - young.length)).slice(0, 3) }; save();
    }
    return G.week.ids.filter(P);
  }
  function addToWeek(id) { weekIds(); if (!G.week.ids.includes(id)) { G.week.ids.unshift(id); G.week.ids = G.week.ids.slice(0, 4); } }
  // for the other parts of the app: generated texts lean on these
  function promptLine() {
    try { const ps = weekIds().map(P).filter(Boolean); if (!ps.length) return ""; return " Where it fits naturally, use these grammar patterns the learner is practising this week: " + ps.map(p => p.name + " (" + p.f + ")").join("; ") + "."; } catch { return ""; }
  }
  function focusMatch(zh) { try { return weekIds().map(P).filter(p => p && p.rx.test(zh)); } catch { return []; } }

  /* ---------- sentences and audio ---------- */
  const SKx = () => ctx.SK && ctx.SK();
  const sentencePool = () => { const sk = SKx(); return sk && sk.sentences ? sk.sentences().filter(i => han(i.zh) >= 5) : []; };
  function natives(p, n) {
    const all = sentencePool().filter(i => p.rx.test(i.zh));
    const fit = Mandapp.level ? all.filter(i => Mandapp.level.fits(i.zh)) : [];
    return [...new Set(fit.concat(all))].slice(0, n || 999);
  }
  // the sentence with pinyin above each character (core/ruby.js) and the pattern highlighted
  function marked(zh, p, pinyin) {
    const h = ctx.h; const m = p && zh.match(p.rx);
    if (!window.Ruby) { if (!m) return h("span", { class: "zh", "data-noi18n": "" }, zh); return h("span", { class: "zh", "data-noi18n": "" }, zh.slice(0, m.index), h("mark", { class: "gmmark" }, m[0]), zh.slice(m.index + m[0].length)); }
    const el = Ruby.text(zh, pinyin, { onWord: ctx.openWordSheet });
    if (m) {
      const han = c => /[\u3400-\u9fff\uf900-\ufaff]/.test(c);
      const lo = [...zh.slice(0, m.index)].filter(han).length, n = [...m[0]].filter(han).length;
      [...el.querySelectorAll(".rh")].slice(lo, lo + n).forEach(r => r.classList.add("gmmark"));
    }
    return el;
  }
  let au = null;
  function stopAudio() { if (au) { au.pause(); au = null; } try { Mandapp.voice && Mandapp.voice.stop && Mandapp.voice.stop(); } catch { } }
  async function say(zh, k) {
    const V = Mandapp.voice;
    if (V && V.on()) { try { return await V.speak(zh, { voice: V.varied(k || 0) }); } catch (e) { console.warn(e); } }
    return ctx.speak(zh);
  }
  async function playItem(it, k) {
    if (it.native) {
      const sk = SKx(); const b = sk && sk.audio ? await sk.audio(it.native).catch(() => null) : null;
      if (b) { stopAudio(); au = new Audio(URL.createObjectURL(b)); return new Promise(r => { au.onended = r; au.onerror = r; au.play().catch(r); }); }
    }
    return say(it.zh, k);
  }
  // split a sentence into 3–7 tiles (dictionary words, joined when there are too many)
  function tilesOf(zh) {
    let w = ctx.segment(zh.replace(PUNCT, "")).filter(s => s.w).map(s => s.t);
    while (w.length > 7) { let k = 0, best = 99; for (let i = 0; i < w.length - 1; i++) { const l = w[i].length + w[i + 1].length; if (l < best) { best = l; k = i; } } w.splice(k, 2, w[k] + w[k + 1]); }
    return w;
  }

  /* ---------- Claude ---------- */
  const PY = "pinyin with tone marks";
  async function explain(p) {
    const r = rec(p.id);
    const j = await ctx.claude(
`Explain this Mandarin grammar pattern to a learner. ${ctx.profileSummary()}.
Pattern: ${p.name} — ${p.f} (${p.en}). Usually taught around HSK ${p.hsk}.
- expl: 2–4 short sentences in ${ctx.explainIn()}: what it does and when people use it. Plain words, little grammar jargon.
- form: the structure as a short formula (you may refine "${p.f}").
- pitfalls: 1–2 mistakes learners (especially ${Mandapp.l1 ? Mandapp.l1.speakers() : "speakers of English"}) often make with it: each one short sentence in ${ctx.explainIn()} with a wrong → right example.
- examples: 4 natural sentences that people really say, 6–18 characters, in different situations. ${lvl()}
Answer only with JSON: {"expl":"...","form":"...","pitfalls":["..."],"examples":[{"zh":"...","pinyin":"${PY}","en":"English"}]}`, { modelTier: "default" });
    if (!j || !j.expl) throw { code: "invalid_json" };
    r.info = { expl: str(j.expl, 800), form: str(j.form, 120), pitfalls: (Array.isArray(j.pitfalls) ? j.pitfalls : []).slice(0, 3).map(x => str(x, 300)), examples: (Array.isArray(j.examples) ? j.examples : []).filter(x => x && x.zh).slice(0, 6).map(x => ({ zh: str(x.zh, 60), pinyin: str(x.pinyin, 160), en: str(x.en, 200) })), lang: ctx.explainIn() };
    await save(); return r.info;
  }
  const avoidOf = r => { const s = (r.seen || []).slice(-25); return s.length ? " Do not reuse any of these sentences: " + s.join(" / ") + "." : ""; };
  async function genHear(p) {
    const r = rec(p.id);
    const j = await ctx.claude(
`Write 8 items for a structured-input listening exercise on the Mandarin grammar pattern ${p.name} (${p.f}: ${p.en}). ${ctx.profileSummary()}. ${lvl()}
The learner hears a sentence read aloud (no text) and answers a question about its meaning. The question must be impossible to answer without processing the pattern itself: for example who did what to whom (把/被), whether something is finished, has happened before or is about to happen (了/过/快…了), which one is bigger (比/没有…那么), what is the condition and what the result, what is emphasised (是…的). Make about half of the items contrast with a similar form (a 被 sentence among 把 sentences, the same sentence without 了, 只要 vs 只有 …) so the learner cannot answer by listening for one word. Sentences 6–20 characters, natural spoken Mandarin, varied everyday situations.${avoidOf(r)}
- q: the question in ${ctx.explainIn()}; options: 2 or 3 short answers in ${ctx.explainIn()} that differ exactly in what the pattern expresses; answer: index of the right option (0-based); why: one sentence in ${ctx.explainIn()} pointing at the words that give the answer; en: English translation.
Answer only with JSON: {"items":[{"zh":"...","pinyin":"${PY}","en":"...","q":"...","options":["...","..."],"answer":0,"why":"..."}]}`, { modelTier: "default" });
    const items = (j && Array.isArray(j.items) ? j.items : []).filter(x => x && x.zh && Array.isArray(x.options) && x.options.length >= 2 && x.options[+x.answer] != null).slice(0, 10).map(x => {
      const opts = shuffle(x.options.slice(0, 4).map((o, k) => ({ o: str(o, 160), ok: k === +x.answer })));
      return { pid: p.id, zh: str(x.zh, 60), pinyin: str(x.pinyin, 160), en: str(x.en, 200), q: str(x.q, 200), options: opts.map(o => o.o), answer: opts.findIndex(o => o.ok), why: str(x.why, 300) };
    });
    if (!items.length) throw { code: "invalid_json" };
    r.hear = (r.hear || []).concat(items); await save(); return items.length;
  }
  async function genBuild(p) {
    const r = rec(p.id);
    let known = []; try { known = typeof knownSample === "function" ? knownSample(80) : []; } catch { }
    const j = await ctx.claude(
`Write 6 new sentences that use the Mandarin grammar pattern ${p.name} (${p.f}: ${p.en}) naturally, for an exercise where the learner rebuilds each sentence from memory. ${ctx.profileSummary()}. ${lvl()}
Each 6–16 characters, everyday spoken Mandarin, each in a different situation.${known.length ? " Use mostly words the learner knows, e.g. " + known.join("、") + "." : ""}${avoidOf(r)}
- tokens: the sentence split into 3–7 chunks (words or short fixed phrases; leave out punctuation) in the correct order; joined together they must give exactly the sentence without punctuation.
- en: natural English translation (the learner sees it as the prompt).
Answer only with JSON: {"items":[{"zh":"...","pinyin":"${PY}","en":"...","tokens":["..."]}]}`, { modelTier: "default" });
    const items = (j && Array.isArray(j.items) ? j.items : []).filter(x => x && x.zh).slice(0, 8).map(x => {
      const zh = str(x.zh, 60); let tk = Array.isArray(x.tokens) ? x.tokens.map(s => String(s).replace(PUNCT, "")).filter(Boolean) : [];
      if (tk.join("") !== zh.replace(PUNCT, "") || tk.length < 2 || tk.length > 9) tk = tilesOf(zh);
      return { pid: p.id, zh, pinyin: str(x.pinyin, 160), en: str(x.en, 200), tokens: tk };
    }).filter(x => x.tokens.length >= 2);
    if (!items.length) throw { code: "invalid_json" };
    r.build = (r.build || []).concat(items); await save(); return items.length;
  }
  async function genTask(p) {
    const sc = await (Mandapp.scenes ? Mandapp.scenes.list().then(l => l.find(s => s.status !== "done")).catch(() => null) : null);
    const j = await ctx.claude(
`Give a Mandarin learner a short writing task to practise the grammar pattern ${p.name} (${p.f}: ${p.en}). ${ctx.profileSummary()}.
${sc ? "Set it in a situation they are preparing for: «" + sc.situation + "»." : "Use an everyday situation that fits their interests."} The task asks for 2–3 sentences in Chinese that need the pattern naturally. Write the task in ${ctx.explainIn()}, at most 2 sentences, without giving any Chinese answer. ${lvl()}
Answer only with JSON: {"task":"..."}`, { modelTier: "quick" });
    if (!j || !j.task) throw { code: "invalid_json" };
    return str(j.task, 400);
  }
  async function feedback(p, task, text, attempt) {
    const j = await ctx.claude(
`A Mandarin learner is practising the grammar pattern ${p.name} (${p.f}: ${p.en}). ${ctx.profileSummary()}.
Task: «${task}»
Their answer: «${text}»${attempt > 1 ? "\nThis is their second try, after a hint." : ""}
Judge whether the Chinese is correct and natural; small style preferences do not count as mistakes.
- correct: true if there are no real grammar or word mistakes.
- usedPattern: true if they used the pattern, and used it correctly.
- hint: if not correct, a prompt that helps them find and fix the main mistake themselves, WITHOUT giving the corrected words: say where the problem is and what kind it is (e.g. "Look at where the time word is." or "What has to follow the verb in a 把 sentence?"). In ${ctx.explainIn()}. Empty if correct.
- corrected: their answer with as few changes as possible to make it correct and natural (the same text if it is correct).
- explanation: 1–2 sentences in ${ctx.explainIn()}: what was wrong and why, or what was good.
- mistake: a very short English label of the main mistake for their record (e.g. "no result after the verb in a 把 sentence"), or empty.
Answer only with JSON: {"correct":true,"usedPattern":true,"hint":"","corrected":"...","explanation":"...","mistake":""}`, { modelTier: "default" });
    if (!j || typeof j.correct !== "boolean") throw { code: "invalid_json" };
    return { correct: j.correct, usedPattern: !!j.usedPattern, hint: str(j.hint, 400), corrected: str(j.corrected, 300), explanation: str(j.explanation, 500), mistake: str(j.mistake, 120) };
  }

  /* ---------- shared bits of UI ---------- */
  function subtabs(c) {
    return c.h("div", { class: "subtabs gmsub" }, c.h("a", { href: "#repetera" }, "Review"), c.h("a", { href: "#ord" }, "Word bank"), c.h("a", { href: "#lagg-till" }, "Add"), c.h("a", { href: "#statistik" }, "Progress"), c.h("a", { href: "#grammar", class: "on" }, "Grammar"));
  }
  // the Words sub-pages in index.html get a fourth link to Grammar
  function patchSubtabs() {
    document.querySelectorAll(".subtabs:not(.gmsub)").forEach(s => {
      if (!s.querySelector('a[href="#ord"]')) return;
      let a = s.querySelector('a[href="#grammar"]');
      if (!a) { a = document.createElement("a"); a.href = "#grammar"; s.append(a); s.style.gridTemplateColumns = "repeat(4,1fr)"; }
      a.textContent = t("Grammar");
    });
    const hub = document.querySelector("#v-listen .stack");
    if (hub && !hub.querySelector('a[href="#grammar-hear?from=listen"]')) {
      const a = document.createElement("a"); a.className = "tile2 wide"; a.href = "#grammar-hear?from=listen";   // back goes to Listen (tester feedback #5)
      const i = document.createElement("i"); i.textContent = "语"; const sp = document.createElement("span"); const b = document.createElement("b"); const sm = document.createElement("small");
      sp.append(b, sm); a.append(i, sp); hub.append(a);
    }
    const tile = hub && hub.querySelector('a[href="#grammar-hear?from=listen"]');
    if (tile) { tile.querySelector("b").textContent = t("Hear the grammar"); tile.querySelector("small").textContent = t("Sentences where the grammar decides the meaning"); }
  }
  const STEPS = [["understand", "Understand"], ["notice", "Notice"], ["retrieve", "Retrieve"], ["use", "Use"]];
  const dots = (c, r) => c.h("span", { class: "scdots" }, STEPS.map(([k]) => c.h("i", { class: r && r.steps && r.steps[k] ? "d" : "" })));
  const back = (c, href, label) => c.h("div", { class: "subhead" }, c.h("a", { href }, "‹ " + t(label)));
  const noKey = c => c.h("div", { class: "note" }, c.sampleMsg({ code: "no_key" }));
  function patRow(c, p) {
    const r = G.p[p.id]; const due = r && r.status === "learning" && r.card && r.card.due <= Date.now(); const kn = isKnown(p.id);
    return c.h("a", { class: "hrow gmrow", href: "#grammar-p?q=" + p.id },
      c.h("span", { style: "min-width:0;flex:1" }, c.h("b", { class: "zh", "data-noi18n": "" }, p.name), " ", c.h("small", { class: "muted", "data-noi18n": "" }, p.f), c.h("small", { "data-noi18n": "" }, p.en)),
      r && r.status === "learning" ? c.h("span", { class: "chip" + (due ? " on" : "") }, due ? t("Due") : kn ? t("Known") : t("Learning")) : null, c.h("span", { class: "muted" }, "›"));
  }

  /* ---------- mark HSK levels as known (bulk, one batch can be undone) ---------- */
  function knownBox(c, redraw) {
    const h = c.h; const b = band();
    const opts = v => [1, 2, 3, 4, 5, 6].map(n => h("option", { value: n, selected: n === v || null }, "HSK " + n));
    const from = h("select", { "aria-label": t("From") }, opts(1)), to = h("select", { "aria-label": t("To") }, opts(Math.max(1, b - 1)));
    const go = h("button", { class: "btn primary", type: "button" });
    const range = () => { let a = +from.value, z = +to.value; if (a > z) [a, z] = [z, a]; return [a, z]; };
    const ids = () => { const [a, z] = range(); return PATTERNS.filter(p => p.hsk >= a && p.hsk <= z && !isKnown(p.id) && !(G.p[p.id] && G.p[p.id].card && G.p[p.id].status === "learning" && (G.p[p.id].card.stability || 0) >= KNOWN_DAYS)).map(p => p.id); };
    const update = () => { const n = ids().length; go.textContent = n ? t("Mark {n} patterns as known", { n }) : t("All of these are known already"); go.disabled = !n || null; };
    from.onchange = to.onchange = update;
    go.onclick = async () => {
      const [a, z] = range(); const batch = "kb" + Date.now().toString(36); let n = 0;
      for (const id of ids()) if (markKnown(id, batch)) n++;
      G.knownLast = { id: batch, label: a === z ? "HSK " + a : "HSK " + a + "–" + z }; await save();
      c.toast(t("{n} patterns marked as known", { n })); redraw();
    };
    const L = G.knownLast; const lastN = L ? Object.values(G.p).filter(r => r.known && r.knownBatch === L.id).length : 0;
    const totalK = Object.values(G.p).filter(r => r.known && P(r.id)).length;
    update();
    return h("details", { class: "card" }, h("summary", { class: "small", style: "cursor:pointer;font-weight:600" }, t("Mark HSK levels as known") + (totalK ? " (" + t("{n} known", { n: totalK }) + ")" : "")),
      h("div", { class: "stack", style: "margin-top:8px" },
        h("div", { class: "note" }, "For patterns you already master. They are left out of this week's patterns and come back once in about two months in Build sentences; if you miss one, it goes back into normal review."),
        h("div", { class: "row", style: "gap:8px;align-items:center;flex-wrap:wrap" }, from, h("span", null, "–"), to),
        h("div", { class: "row" }, go),
        lastN ? h("div", { class: "row", style: "gap:8px;flex-wrap:wrap;align-items:center" }, h("span", { class: "small" }, t("Last time: {label}, {n} patterns", { label: L.label, n: lastN })),
          h("button", { class: "btn ghost", type: "button", onclick: async () => { let k = 0; for (const r of Object.values(G.p)) if (r.known && r.knownBatch === L.id && unmarkKnown(r.id)) k++; G.knownLast = null; await save(); c.toast(t("Undone: {n} patterns", { n: k })); redraw(); } }, "Undo")) : null,
        h("div", { class: "note" }, "Single patterns: open a pattern and tap I already know this.")));
  }

  /* ---------- #grammar: overview ---------- */
  let query = "";
  async function listView(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const wk = weekIds(), due = dueList(), b = band();
    const list = h("div", { class: "stack" });
    const draw = () => {
      const q = query.trim().toLowerCase();
      list.replaceChildren(...[1, 2, 3, 4, 5, 6].map(l => {
        const ps = PATTERNS.filter(p => p.hsk === l && (!q || (p.name + " " + p.f + " " + p.en).toLowerCase().includes(q)));
        if (!ps.length) return null;
        const n = ps.filter(p => isLearning(p.id) && !isKnown(p.id)).length, k = ps.filter(p => isKnown(p.id)).length;
        return h("details", { class: "card gmlvl", open: q || l === b || l === b + 1 ? true : null },
          h("summary", null, h("b", null, "HSK " + l), " ", h("span", { class: "note" }, t("{a} of {b} learning", { a: n, b: ps.length }) + (k ? " · " + t("{n} known", { n: k }) : ""))),
          h("div", null, ps.map(p => patRow(c, p))));
      }).filter(Boolean));
    };
    const search = h("input", { type: "search", placeholder: t("Search patterns, e.g. 把 or comparison"), value: query, oninput: e => { query = e.target.value; draw(); } });
    draw();
    el.replaceChildren(subtabs(c),
      h("div", { class: "note" }, "Grammar patterns in four steps: understand the pattern, notice it when you listen, rebuild sentences from memory, and use it yourself with feedback."),
      h("div", { class: "card stack" },
        h("div", { class: "lbl" }, "This week"),
        wk.length ? h("div", null, wk.map(id => patRow(c, P(id)))) : h("div", { class: "note" }, "Start a pattern below."),
        h("div", { class: "row", style: "flex-wrap:wrap;gap:8px" },
          h("a", { class: "btn primary", href: "#grammar-review", style: "text-decoration:none" }, due.length ? t("Build sentences ({n} due)", { n: due.length }) : t("Build sentences")),
          h("a", { class: "btn", href: "#grammar-hear", style: "text-decoration:none" }, "Hear the grammar"))),
      knownBox(c, () => listView(el, qs, c)),
      search, list,
      h("div", { class: "note" }, "Levels follow the HSK grading; the list is a curated core, not the complete official one. Tap a pattern to open it."));
  }

  /* ---------- #grammar-p?q=id: one pattern ---------- */
  const useState = {};   // per pattern: { task, text, attempt, fb }
  async function patternView(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const p = P(new URLSearchParams(qs || "").get("q"));
    if (!p) { el.replaceChildren(back(c, "#grammar", "Grammar"), h("div", { class: "card note" }, "This pattern was not found.")); return; }
    const r = G.p[p.id] || null; const L = r && r.status === "learning"; const K = isKnown(p.id);
    const redraw = () => patternView(el, qs, c);
    const step = (k, n, title, body) => h("details", { class: "card scstep", open: (k === "understand" && !L) || (L && k !== "understand" && !(r.steps || {})[k] && STEPS.findIndex(([x]) => !(r.steps || {})[x]) === n) ? true : null },
      h("summary", null, h("span", { class: "scn" + (r && r.steps && r.steps[k] ? " d" : "") }, r && r.steps && r.steps[k] ? "✓" : String(n + 1)), " ", h("b", null, t(title))), ...body.filter(Boolean));
    // 1 understand
    const infoBox = h("div", { class: "stack", style: "gap:8px;margin-top:8px" });
    const drawInfo = () => {
      const I = r && r.info;
      if (I) {
        infoBox.replaceChildren(
          h("div", { "data-noi18n": "" }, I.expl),
          I.pitfalls.length ? h("div", { class: "ctx" }, h("div", { class: "lbl" }, "Watch out"), ...I.pitfalls.map(x => h("div", { class: "small", "data-noi18n": "" }, x))) : null,
          h("div", { class: "lbl" }, "Examples"),
          ...I.examples.map((x, k) => h("div", { class: "wrow" }, h("div", { style: "min-width:0" }, marked(x.zh, p, x.pinyin), h("small", { "data-noi18n": "" }, x.en)),
            h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => say(x.zh, k) }, "▶"))),
          h("button", { class: "chip", type: "button", style: "align-self:flex-start", onclick: async ev => { ev.currentTarget.disabled = true; infoBox.prepend(h("div", { class: "thinking" }, "Claude is explaining the pattern…")); try { await explain(p); } catch (e) { c.toast(c.sampleMsg(e)); } redraw(); } }, "↻ Explain again"));
      } else if (c.hasClaude()) {
        infoBox.replaceChildren(h("div", { class: "thinking" }, "Claude is explaining the pattern…"));
        explain(p).then(redraw).catch(e => infoBox.replaceChildren(h("div", { class: "note" }, c.sampleMsg(e))));
      } else infoBox.replaceChildren(noKey(c));
    };
    if (!r) rec(p.id);
    drawInfo();
    const nat = natives(p, 6);
    const natBox = nat.length ? h("div", { class: "stack", style: "gap:4px" }, h("div", { class: "lbl" }, t("Sentences with the pattern ({n})", { n: natives(p).length })),
      ...nat.map(it => h("div", { class: "wrow" }, h("div", { style: "min-width:0" }, marked(it.zh, p, it.pinyin), it.sv ? h("small", { "data-noi18n": "" }, it.sv) : null),
        h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => playItem({ zh: it.zh, native: it }) }, "▶")))) : null;
    const understand = step("understand", 0, "Understand", [infoBox, natBox,
      L && !K ? h("div", { class: "ok", style: "margin-top:6px" }, t("You are learning this pattern. Next sentence building: {t}", { t: r.card.due <= Date.now() ? t("now") : t("in {t}", { t: c.fmtIvl(r.card.due - Date.now()) }) }))
        : h("div", { class: "row", style: "flex-wrap:wrap;gap:8px;margin-top:8px" },
          h("button", { class: "btn primary", type: "button", onclick: async () => { await startLearning(p.id); Mandapp.activity.record("grammar"); c.toast(t("Learning {p}", { p: p.name })); redraw(); } }, "Start learning this pattern"),
          h("button", { class: "btn", type: "button", onclick: async () => { markKnown(p.id); await save(); c.toast(t("Marked as known: back in about two months")); redraw(); } }, "I already know this"))]);
    // 2 notice
    const sk = SKx(); const nN = natives(p).length;
    const notice = step("notice", 1, "Notice", [
      h("div", { class: "note", style: "margin-top:6px" }, "Listen without the text and answer what the sentence means. Only the grammar gives the answer."),
      h("div", { class: "row", style: "flex-wrap:wrap;gap:8px" }, h("a", { class: "btn primary", href: "#grammar-hear?q=" + p.id, style: "text-decoration:none" }, "Hear the grammar"),
        nN && sk && sk.startList ? h("button", { class: "btn", type: "button", onclick: () => sk.startList(natives(p, 15).map(i => i.id), p.name) }, t("Shadow {n} sentences with it", { n: Math.min(15, nN) })) : null),
      r && r.stats && r.stats.ht ? h("div", { class: "note" }, t("Heard so far: {a} of {b} right", { a: r.stats.hr, b: r.stats.ht })) : null]);
    // 3 retrieve
    const retrieve = step("retrieve", 2, "Retrieve", [
      h("div", { class: "note", style: "margin-top:6px" }, "Build new sentences with the pattern from memory. A new sentence each time, spaced out with FSRS."),
      h("div", { class: "row" }, h("a", { class: "btn primary", href: "#grammar-review?q=" + p.id, style: "text-decoration:none" }, "Build sentences")),
      r && r.stats && r.stats.bt ? h("div", { class: "note" }, t("Built so far: {a} of {b} right", { a: r.stats.br, b: r.stats.bt })) : null]);
    // 4 use
    const U = useState[p.id] || (useState[p.id] = { task: "", text: "", attempt: 0, fb: null });
    const useBox = h("div", { class: "stack", style: "margin-top:6px" });
    const drawUse = () => {
      if (!c.hasClaude()) { useBox.replaceChildren(noKey(c)); return; }
      const ta = h("textarea", { rows: 3, placeholder: t("Write 2–3 sentences in Chinese (or use the keyboard's microphone)"), "data-noi18n": "", oninput: e => { U.text = e.target.value; } }); ta.value = U.text;
      const note = h("div", { class: "note" });
      const newTask = async ev => { if (ev) ev.currentTarget.disabled = true; note.textContent = t("Claude is writing a task…"); try { U.task = await genTask(p); U.text = ""; U.attempt = 0; U.fb = null; } catch (e) { note.textContent = c.sampleMsg(e); return; } drawUse(); };
      const check = async ev => {
        const v = (U.text || "").trim(); if (!han(v)) { note.textContent = t("Write something in Chinese first."); return; }
        ev.currentTarget.disabled = true; note.textContent = t("Claude is reading your answer…");
        try {
          U.attempt++; U.fb = await feedback(p, U.task, v, U.attempt);
          const R = rec(p.id); Mandapp.activity.record("grammar");
          if (U.fb.mistake && !U.fb.correct) { R.mistakes = (R.mistakes || []).concat({ d: day(), wrong: str(v, 200), right: U.fb.corrected, what: U.fb.mistake }).slice(-20); }
          if (U.fb.correct && U.fb.usedPattern) R.steps.use = R.steps.use || day();
          await save();
        } catch (e) { U.attempt = Math.max(0, U.attempt - 1); note.textContent = c.sampleMsg(e); ev.currentTarget.disabled = false; return; }
        drawUse();
      };
      const fb = U.fb; const showAnswer = fb && (fb.correct || U.attempt >= 2 || U.reveal);
      useBox.replaceChildren(...[
        U.task ? h("div", { class: "ctx", "data-noi18n": "" }, U.task) : h("div", { class: "note" }, "Claude gives you a small situation, you answer with a few sentences. If something is wrong you first get a hint, so you can fix it yourself."),
        U.task ? ta : null,
        fb ? h("div", { class: "ctx stack", style: "gap:6px" },
          h("b", { class: fb.correct ? "ok" : "bad" }, fb.correct ? (fb.usedPattern ? t("Correct, and the pattern is used well.") : t("Correct, but the pattern is missing.")) : t("Not quite yet.")),
          !fb.correct && fb.hint && !showAnswer ? h("div", { "data-noi18n": "" }, "💡 " + fb.hint) : null,
          showAnswer && !fb.correct ? h("div", null, h("div", { class: "lbl" }, "Corrected"), marked(fb.corrected, p), h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => say(fb.corrected) }, "▶")) : null,
          showAnswer || fb.correct ? h("div", { class: "small", "data-noi18n": "" }, fb.explanation) : null) : null,
        h("div", { class: "row", style: "flex-wrap:wrap;gap:8px" },
          !U.task ? h("button", { class: "btn primary", type: "button", onclick: newTask }, "Give me a task") : null,
          U.task && !showAnswer ? h("button", { class: "btn primary", type: "button", onclick: check }, fb ? "Check again" : "Check") : null,
          fb && !fb.correct && !showAnswer ? h("button", { class: "btn", type: "button", onclick: () => { U.reveal = true; drawUse(); U.reveal = false; } }, "Show the answer") : null,
          U.task ? h("button", { class: "btn" + (showAnswer ? " primary" : ""), type: "button", onclick: newTask }, "New task") : null),
        note].filter(Boolean));
    };
    drawUse();
    const ms = (r && r.mistakes || []).slice(-5).reverse();
    const use = step("use", 3, "Use", [useBox, ms.length ? h("details", { class: "ctx" }, h("summary", { class: "small" }, t("Your recent mistakes ({n})", { n: ms.length })),
      ...ms.map(m => h("div", { class: "small", style: "margin-top:6px", "data-noi18n": "" }, h("span", { class: "bad" }, m.wrong), " → ", h("span", { class: "ok" }, m.right), h("div", { class: "muted" }, m.what)))) : null]);
    el.replaceChildren(...[back(c, "#grammar", "Grammar"),
      h("div", { class: "card stack", style: "gap:4px" },
        h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" }, h("b", { class: "zh", style: "font-size:1.5rem", "data-noi18n": "" }, p.name), dots(c, r)),
        h("div", { class: "gmform zh", "data-noi18n": "" }, (r && r.info && r.info.form) || p.f),
        h("div", { class: "note", "data-noi18n": "" }, p.en + " · HSK " + p.hsk),
        K ? h("div", { class: "stack", style: "gap:6px;margin-top:6px" }, h("div", { class: "ok" }, t("Marked as known. It comes back in Build sentences {t}.", { t: r.card.due <= Date.now() ? t("now") : t("in {t}", { t: c.fmtIvl(r.card.due - Date.now()) }) })),
        h("button", { class: "btn ghost", type: "button", style: "align-self:flex-start", onclick: async () => { unmarkKnown(p.id); await save(); c.toast(t("No longer marked as known")); redraw(); } }, "Not known (undo)")) : null),
      understand, notice, retrieve, use,
      L && !K ? h("button", { class: "btn ghost", type: "button", style: "align-self:flex-start", onclick: async () => { r.status = ""; if (G.week) G.week.ids = G.week.ids.filter(x => x !== p.id); await save(); redraw(); } }, "Stop learning this pattern") : null].filter(Boolean));
  }

  /* ---------- #grammar-hear: structured input ---------- */
  const HS = { items: [], i: 0, right: 0, done: false, key: "" };
  function sessionIds(qs) { const q = new URLSearchParams(qs || "").get("q"); if (q && P(q)) return [q]; const l = weekIds(); return l.length ? l : learning().map(r => r.id).slice(0, 3); }
  async function buildHear(ids) {
    const items = [];
    if (ctx.hasClaude()) {
      const per = Math.max(2, Math.ceil(8 / ids.length));
      for (const id of ids) { const r = rec(id); if ((r.hear || []).length < per) await genHear(P(id)); items.push(...r.hear.splice(0, per)); }
      await save(); return shuffle(items).slice(0, 8);
    }
    // without a key: sentences from the sentence bank, "did you hear the pattern?"
    const sk = SKx(); if (sk && sk.whenReady) await sk.whenReady();
    const pool = sentencePool();
    for (const id of ids) {
      const p = P(id); const yes = shuffle(natives(p)).slice(0, 3); const no = shuffle(pool.filter(i => !p.rx.test(i.zh) && han(i.zh) <= 20)).slice(0, 2);
      for (const it of yes.concat(no)) items.push({ pid: id, zh: it.zh, en: it.sv || "", native: it, q: t("Did you hear {p}?", { p: p.name }), options: [t("Yes"), t("No")], answer: p.rx.test(it.zh) ? 0 : 1, why: "" });
    }
    return shuffle(items).slice(0, 8);
  }
  async function hearView(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const ids = sessionIds(qs); const key = ids.join(",");
    const fromListen = new URLSearchParams(qs || "").get("from") === "listen";
    const top = [fromListen ? back(c, "#listen", "Listen") : back(c, new URLSearchParams(qs || "").get("q") ? "#grammar-p?q=" + ids[0] : "#grammar", "Grammar")];
    if (!ids.length) { el.replaceChildren(...top, h("div", { class: "card note" }, "Start a grammar pattern first."), h("a", { class: "btn", href: "#grammar" }, "Choose patterns")); return; }
    if (HS.key !== key || !HS.items.length) {
      Object.assign(HS, { items: [], i: 0, right: 0, done: false, key });
      el.replaceChildren(...top, h("div", { class: "card stack" }, h("b", null, t("Hear the grammar: {p}", { p: ids.map(id => P(id).name).join(" · ") })), h("div", { class: "thinking" }, c.hasClaude() ? "Claude is writing sentences…" : "Picking sentences…")));
      try { HS.items = await buildHear(ids); } catch (e) { el.replaceChildren(...top, h("div", { class: "card note" }, c.sampleMsg(e))); HS.key = ""; return; }
      if (!HS.items.length) { el.replaceChildren(...top, h("div", { class: "card note" }, "No sentences were found for this pattern.")); HS.key = ""; return; }
    }
    drawHear(el, c, top);
  }
  function drawHear(el, c, top) {
    const h = c.h;
    if (HS.i >= HS.items.length) {
      if (!HS.done) { HS.done = true; Mandapp.activity.record("grammar", HS.items.length); for (const id of new Set(HS.items.map(x => x.pid))) { const r = rec(id); r.steps.notice = r.steps.notice || day(); } save(); }
      el.replaceChildren(...top, h("div", { class: "card stack" }, h("b", { class: HS.right >= HS.items.length * 0.75 ? "ok" : "" }, t("{a} of {b} right", { a: HS.right, b: HS.items.length })),
        h("div", { class: "note" }, "Wrong answers are normal at first: the point is to make the form carry the meaning."),
        h("div", { class: "row", style: "flex-wrap:wrap;gap:8px" }, h("button", { class: "btn primary", type: "button", onclick: () => { HS.key = ""; route(); } }, "New sentences"), h("a", { class: "btn", href: "#grammar-review", style: "text-decoration:none" }, "Build sentences"))));
      return;
    }
    const it = HS.items[HS.i]; const p = P(it.pid); let answered = false;
    const after = h("div", { class: "stack", style: "gap:6px" });
    const opts = h("div", { class: "stack", style: "gap:6px" }, it.options.map((o, k) => h("button", { class: "btn", type: "button", style: "text-align:left", "data-noi18n": "", onclick: ev => {
      if (answered) return; answered = true; const ok = k === it.answer; if (ok) HS.right++;
      const r = rec(it.pid); r.stats.ht++; if (ok) r.stats.hr++; r.seen = (r.seen || []).concat(it.zh).slice(-40); save();
      [...opts.children].forEach((b, j) => { if (j === it.answer) b.style.borderColor = "var(--good)"; });
      if (!ok) ev.currentTarget.style.borderColor = "var(--bad)";
      after.replaceChildren(h("div", { class: "ctx stack", style: "gap:4px" }, h("div", { class: "row", style: "align-items:center;gap:8px" }, marked(it.zh, p, it.pinyin), h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => playItem(it, HS.i) }, "▶")),
        it.en ? h("small", { "data-noi18n": "" }, it.en) : null, it.why ? h("div", { class: "small", "data-noi18n": "" }, it.why) : null),
        h("button", { class: "btn primary block", type: "button", onclick: () => { HS.i++; drawHear(el, c, top); } }, HS.i + 1 < HS.items.length ? "Next" : "Done"));
    } }, o)));
    el.replaceChildren(...top,
      h("div", { class: "progress" }, h("span", null, t("Sentence {a} of {b}", { a: HS.i + 1, b: HS.items.length })), h("span", null, t("{n} right", { n: HS.right }))),
      h("div", { class: "card stack", style: "align-items:center;text-align:center" },
        h("button", { class: "btn gmplay", type: "button", "aria-label": t("Listen again"), onclick: () => playItem(it, HS.i) }, "🔊"),
        h("div", { class: "note" }, "Listen. The text comes after you answer."),
        h("b", { "data-noi18n": "" }, it.q)),
      opts, after);
    setTimeout(() => playItem(it, HS.i), 250);
  }
  const route = () => window.dispatchEvent(new HashChangeEvent("hashchange"));

  /* ---------- #grammar-review: build the sentence (FSRS) ---------- */
  const RS = { queue: [], i: 0, mode: "due", key: "", n: 0, right: 0 };
  async function nextBuildItem(p) {
    const r = rec(p.id);
    if (!(r.build || []).length && ctx.hasClaude()) await genBuild(p);
    let it = (r.build || []).shift();
    if (!it) {   // without a key: a sentence-bank sentence with the pattern, as tiles, read aloud as the prompt
      const seen = new Set(r.seen || []); const cand = shuffle(natives(p).filter(i => han(i.zh) <= 18));
      const n = cand.find(i => !seen.has(i.zh)) || cand[0]; if (!n) return null;
      it = { pid: p.id, zh: n.zh, en: n.sv || "", tokens: tilesOf(n.zh), native: n };
    }
    if (ctx.hasClaude() && (r.build || []).length < 2) genBuild(p).catch(() => { });   // refill in the background
    await save(); return it;
  }
  async function reviewView(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const q = new URLSearchParams(qs || "").get("q"); const top = [back(c, q ? "#grammar-p?q=" + q : "#grammar", "Grammar")];
    const key = q || "due";
    if (RS.key !== key) {
      Object.assign(RS, { key, i: 0, n: 0, right: 0, mode: q ? "practice" : "due" });
      RS.queue = q && P(q) ? [q, q, q, q, q] : dueList().map(r => r.id);
    }
    if (!RS.queue.length) {
      const wk = weekIds();
      el.replaceChildren(...top, h("div", { class: "card empty" }, h("b", null, "Nothing to build right now"),
        learning().length ? (() => { const nx = learning().filter(r => r.card).sort((a, b) => a.card.due - b.card.due)[0]; return nx ? h("div", null, t("Next pattern in {t}.", { t: c.fmtIvl(nx.card.due - Date.now()) })) : null; })() : h("div", null, "Start a pattern first."),
        wk.length ? h("div", { class: "row", style: "justify-content:center;flex-wrap:wrap;gap:6px;margin-top:12px" }, h("span", { class: "small muted" }, "Practise anyway:"), ...wk.map(id => h("a", { class: "chip", href: "#grammar-review?q=" + id, "data-noi18n": "" }, P(id).name))) : null));
      RS.key = ""; return;
    }
    if (RS.i >= RS.queue.length) {
      for (const id of new Set(RS.queue)) { const r = rec(id); r.steps.retrieve = r.steps.retrieve || day(); } save();
      el.replaceChildren(...top, h("div", { class: "card empty" }, h("b", null, "Done for now!"), h("div", null, t("{a} of {b} built right", { a: RS.right, b: RS.n })),
        h("div", { class: "row", style: "justify-content:center;gap:8px;margin-top:12px" }, h("a", { class: "btn", href: "#grammar", style: "text-decoration:none" }, "Grammar"), q ? h("button", { class: "btn primary", type: "button", onclick: () => { RS.key = ""; route(); } }, "Five more") : null)));
      RS.key = ""; return;
    }
    const p = P(RS.queue[RS.i]); const r = rec(p.id);
    el.replaceChildren(...top, h("div", { class: "card stack" }, h("div", { class: "thinking" }, c.hasClaude() ? "Getting a sentence…" : "")));
    let it; try { it = await nextBuildItem(p); } catch (e) { el.replaceChildren(...top, h("div", { class: "card note" }, c.sampleMsg(e))); RS.key = ""; return; }
    if (!it) { RS.i++; return reviewView(el, qs, c); }
    const sayMode = !!it.en && RS.i % 3 === 2;
    const placed = []; let pool = shuffle(it.tokens.map((x, k) => ({ x, k })));
    if (pool.map(o => o.x).join("") === it.tokens.join("") && pool.length > 2) pool = pool.slice(1).concat(pool[0]);
    const ans = h("div", { class: "gmans" }), bank = h("div", { class: "gmbank" }), res = h("div", { class: "stack", style: "gap:8px" });
    let checked = false;
    const drawTiles = () => {
      ans.replaceChildren(...(placed.length ? placed.map((o, j) => h("button", { class: "gmtile on", type: "button", "data-noi18n": "", onclick: () => { if (checked) return; placed.splice(j, 1); pool.push(o); drawTiles(); } }, o.x)) : [h("span", { class: "note" }, "Tap the tiles in order")]));
      bank.replaceChildren(...pool.map((o, j) => h("button", { class: "gmtile", type: "button", "data-noi18n": "", onclick: () => { if (checked) return; pool.splice(j, 1); placed.push(o); drawTiles(); } }, o.x)));
    };
    const finish = ok => {
      checked = true; r.seen = (r.seen || []).concat(it.zh).slice(-40);
      if (!sayMode) { RS.n++; r.stats.bt++; if (ok) { RS.right++; r.stats.br++; } }
      save();
      const pv = RS.mode === "due" && r.card ? preview(r) : {};
      res.replaceChildren(
        sayMode ? null : h("b", { class: ok ? "ok" : "bad" }, ok ? t("Right!") : t("Not quite. The sentence:")),
        h("div", { class: "ctx stack", style: "gap:4px" }, h("div", { class: "row", style: "align-items:center;gap:8px" }, marked(it.zh, p, it.pinyin), h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => playItem(it) }, "▶")),
          it.en ? h("small", { "data-noi18n": "" }, it.en) : null),
        h("div", { class: "lbl" }, RS.mode === "due" ? "How did it go?" : "How did it go? (practice: not scheduled)"),
        h("div", { class: "gmgrades" }, RATINGS.map(([l, g]) => h("button", { class: "btn" + ((ok ? g === 3 : g === 1) && !sayMode ? " primary" : ""), type: "button", onclick: () => {
          if (RS.mode === "due" && r.card) rate(r, g);
          if (sayMode) { RS.n++; r.stats.bt++; if (g >= 3) { RS.right++; r.stats.br++; } }
          Mandapp.activity.record("grammar"); save(); RS.i++; reviewView(el, qs, c);
        } }, h("span", null, t(l)), pv[g] != null ? h("small", null, c.fmtIvl(pv[g])) : null))));
      playItem(it);
    };
    const body = sayMode
      ? [h("div", { class: "lbl" }, "Say it in Chinese with the pattern"), h("div", { class: "gmprompt", "data-noi18n": "" }, it.en),
        h("div", { class: "note" }, "Say it aloud (or in your head), then check."), h("button", { class: "btn primary block", type: "button", onclick: ev => { ev.currentTarget.remove(); finish(true); } }, "Show the answer")]
      : [h("div", { class: "lbl" }, "Build the sentence"), it.en ? h("div", { class: "gmprompt", "data-noi18n": "" }, it.en) : h("div", { class: "note" }, "Listen and build what you hear."),
        it.en ? h("button", { class: "chip", type: "button", style: "align-self:flex-start", onclick: () => playItem(it) }, "▶ Hint: hear it") : h("button", { class: "btn", type: "button", onclick: () => playItem(it) }, "🔊"),
        ans, bank,
        h("div", { class: "row", style: "gap:8px" }, h("button", { class: "btn primary", type: "button", onclick: ev => { if (checked || pool.length) { if (pool.length) c.toast(t("Use all the tiles")); return; } ev.currentTarget.disabled = true; finish(placed.map(o => o.x).join("") === it.tokens.join("")); } }, "Check"),
          h("button", { class: "btn ghost", type: "button", onclick: ev => { if (checked) return; ev.currentTarget.disabled = true; finish(false); } }, "I don't know"))];
    if (!sayMode) drawTiles();
    el.replaceChildren(...top,
      h("div", { class: "progress" }, h("span", null, t("{n} left", { n: RS.queue.length - RS.i })), h("span", { class: "chip", "data-noi18n": "" }, p.name + " · " + p.f)),
      h("div", { class: "bar" }, h("i", { style: "width:" + Math.round(RS.i / RS.queue.length * 100) + "%" })),
      h("div", { class: "card stack" }, ...body.filter(Boolean)), res);
    if (!it.en && !sayMode) playItem(it);
  }

  /* ---------- Home card ---------- */
  function home(el, c) {
    ctx = c; if (!loaded) { load().then(() => c.refreshHome && c.refreshHome()); return false; }
    const wk = weekIds(); if (!wk.length) return false; const h = c.h; const due = dueList().length;
    el.append(h("div", { class: "card stack", style: "gap:6px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" }, h("div", { class: "lbl" }, "Grammar this week"), h("a", { href: "#grammar", class: "small" }, "All patterns")),
      h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, wk.map(id => { const p = P(id); return h("a", { class: "chip" + (isLearning(id) ? " on" : ""), href: "#grammar-p?q=" + id, "data-noi18n": "", title: p.en }, p.name); })),
      h("div", { class: "row", style: "flex-wrap:wrap;gap:8px" },
        due ? h("a", { class: "btn primary", href: "#grammar-review", style: "text-decoration:none" }, t("Build sentences ({n} due)", { n: due })) : null,
        h("a", { class: "btn", href: wk.some(isLearning) ? "#grammar-hear" : "#grammar-p?q=" + wk[0], style: "text-decoration:none" }, wk.some(isLearning) ? t("Hear the grammar") : t("Start with {p}", { p: P(wk[0]).name })))));
  }

  /* ---------- teacher tools ---------- */
  if (Mandapp.teacherTools) {
    Mandapp.teacherTools.register({ name: "get_grammar", status: "Looking at your grammar…", description: "The learner's grammar patterns (语法点): this week's patterns, the patterns they are learning with FSRS due date (known: true means the learner marked it as already mastered; it only comes back every couple of months), results in Hear the grammar (structured listening) and Build sentences (retrieval), steps done (understand, notice, retrieve, use) and their recent mistakes from writing tasks; plus not-started patterns near their level. Link a pattern as #grammar-p?q=<id>, the listening exercise as #grammar-hear, sentence building as #grammar-review.", input_schema: { type: "object", properties: {}, additionalProperties: false },
      run: async (i, c) => { ctx = ctx || c; await load(); const b = band();
        return { level: "HSK " + b, week: weekIds().map(id => ({ id, pattern: P(id).name, formula: P(id).f, learning: isLearning(id) })),
          learning: learning().map(r => { const p = P(r.id); return { id: r.id, known: !!r.known, pattern: p.name, formula: p.f, hsk: p.hsk, due: r.card ? new Date(r.card.due).toISOString().slice(0, 10) : null, stability: r.card ? Math.round(r.card.stability || 0) : 0, hear: r.stats.hr + "/" + r.stats.ht, build: r.stats.br + "/" + r.stats.bt, steps: Object.keys(r.steps || {}), mistakes: (r.mistakes || []).slice(-3).map(m => m.what + ": " + m.wrong + " → " + m.right), link: "#grammar-p?q=" + r.id }; }),
          notStartedNearLevel: PATTERNS.filter(p => Math.abs(p.hsk - b) <= 1 && !isLearning(p.id)).map(p => p.id + " " + p.name + " (HSK " + p.hsk + "): " + p.en) }; } });
    Mandapp.teacherTools.register({ name: "start_grammar_patterns", write: true, description: "Start learning 1–4 grammar patterns (ids from get_grammar): they get a card in Build sentences and join this week's patterns, which also steer generated texts. Requires approval.", input_schema: { type: "object", properties: { ids: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 4 } }, required: ["ids"], additionalProperties: false },
      describe: i => t("Start learning grammar: {p}", { p: (i.ids || []).map(P).filter(Boolean).map(p => p.name).join(", ") || "–" }),
      async apply(i, c) { ctx = ctx || c; await load(); const ids = (i.ids || []).filter(P).slice(0, 4); if (!ids.length) throw new Error("unknown pattern ids"); const started = []; for (const id of ids) if (await startLearning(id)) started.push(id); c.refreshHome && c.refreshHome(); return { result: { started: started.map(id => P(id).name), links: ids.map(id => "#grammar-p?q=" + id) }, undo: { started } }; },
      async revert(u) { await load(); for (const id of (u && u.started) || []) { if (G.p[id]) G.p[id].status = ""; if (G.week) G.week.ids = G.week.ids.filter(x => x !== id); } await save(); } });
  }

  /* ---------- exercise info (the i button) ---------- */
  function addInfo() {
    if (!Mandapp.info) return;
    Mandapp.info.add("grammar", {
      en: { title: "Grammar patterns", what: "Grammar is learned one pattern (语法点) at a time, ordered by HSK level. Each pattern goes through four steps: understand it, notice it when you listen, rebuild sentences with it from memory, and use it yourself with feedback.", how: ["Pick two or three patterns for the week (or let the teacher suggest some).", "Read the short explanation and listen to the examples.", "Do Hear the grammar, then Build sentences when they are due.", "Finish with a writing task: if something is wrong you first get a hint, then the corrected version."], why: "Explicit explanation gives a starting point, but the pattern becomes usable only through input where it carries meaning, spaced retrieval and your own output with feedback. The patterns of the week also show up in generated shadowing and listening texts." },
      zh: { title: "语法点", what: "按 HSK 等级一次学一个语法点。每个语法点有四步：理解、在听力中注意到它、凭记忆组句、自己使用并得到反馈。", how: ["每周选两三个语法点（或让老师推荐）。", "读简短的解释，听例句。", "做「听语法」，到期时做「组句」。", "最后做一个写作任务：有错时先给提示，再给改正后的句子。"], why: "明确的解释是起点，但只有在输入中用它理解意思、间隔提取、自己输出并得到反馈，语法才会真正会用。本周的语法点也会出现在生成的跟读和听力材料里。" },
      refs: [
        { en: "Explicit instruction works better than implicit instruction, and the effects last.", zh: "明确教学比隐性教学效果更好，而且效果持久。", cite: "Norris, J. M., & Ortega, L. (2000). Effectiveness of L2 instruction: A research synthesis and quantitative meta-analysis. Language Learning, 50(3), 417–528." },
        { en: "Explicit instruction helped with both simple and complex grammar, also in free use.", zh: "明确教学对简单和复杂语法都有帮助，在自由使用中也是。", cite: "Spada, N., & Tomita, Y. (2010). Interactions between type of instruction and type of language feature: A meta-analysis. Language Learning, 60(2), 263–308." },
        { en: "Feedback that lets learners correct themselves (prompts) worked better than only hearing the right form (recasts).", zh: "让学习者自己改正的反馈（提示）比只听到正确形式（重述）更有效。", cite: "Lyster, R., & Saito, K. (2010). Oral feedback in classroom SLA: A meta-analysis. Studies in Second Language Acquisition, 32(2), 265–302." }]
    }, ["grammar", "grammar-p"]);
    Mandapp.info.add("grammar-hear", {
      en: { title: "Hear the grammar", what: "You hear a sentence without the text and answer a question about what it means. The question can only be answered by processing the grammar: who did what with 把 or 被, whether something is finished, which one is bigger.", how: ["Listen; tap 🔊 to hear it again.", "Pick the meaning.", "Read the sentence and the short reason, then go on."], why: "This is structured input from processing instruction: learners tend to skip grammar and guess from the words, so the task forces the form to carry the meaning. Without an API key you get sentences from the sentence bank and only answer whether the pattern was there." },
      zh: { title: "听语法", what: "你先不看文字听一句话，然后回答它的意思。只有理解语法才能答对：用「把」还是「被」、动作完成了没有、哪个更大。", how: ["听；点 🔊 再听一遍。", "选出意思。", "看句子和简短说明，再继续。"], why: "这是「输入加工教学」中的结构化输入：学习者常常跳过语法、只靠词语猜意思，这个练习让语法形式承担意思。没有 API 密钥时用句子库里的句子，只判断有没有这个语法点。" },
      refs: [
        { en: "Learners taught with structured input understood and produced the form better than those taught with traditional output drills.", zh: "接受结构化输入教学的学习者，在理解和产出上都比传统操练组好。", cite: "VanPatten, B., & Cadierno, T. (1993). Explicit instruction and input processing. Studies in Second Language Acquisition, 15(2), 225–243." },
        { en: "Comprehension-based instruction led in the short term; production-based caught up later, so both are used here.", zh: "以理解为主的教学短期领先，以产出为主的之后赶上，所以这里两者都用。", cite: "Shintani, N., Li, S., & Ellis, R. (2013). Comprehension-based versus production-based grammar instruction: A meta-analysis of comparative studies. Language Learning, 63(2), 296–329." }]
    }, ["grammar-hear"]);
    Mandapp.info.add("grammar-review", {
      en: { title: "Build sentences", what: "Rebuild a new sentence with the pattern from memory: put word tiles in order from the English, or say the whole sentence. Every pattern has its own spaced-repetition card (FSRS), and each time you get a sentence you have not seen.", how: ["Read the English (tap Hint to hear it if you are stuck).", "Tap the tiles in order, then Check, or say it and show the answer.", "Grade yourself: Again, Hard, Good or Easy. The pattern comes back accordingly."], why: "Retrieving a pattern spread out over days makes it stick better than practising it all at once, and new sentences each time train the pattern rather than one memorised sentence." },
      zh: { title: "组句", what: "凭记忆用这个语法点组成新句子：根据英文把词块排好，或者把整句说出来。每个语法点有自己的间隔重复卡片（FSRS），每次都是没见过的句子。", how: ["看英文（想不起来可以点「提示」听一听）。", "按顺序点词块再检查，或者说出来再看答案。", "给自己打分：重来、困难、良好、简单。"], why: "把提取分散在不同的日子里比一次练完记得更牢；每次换新句子，练的是语法点，而不是背一个句子。" },
      refs: [
        { en: "Spaced practice beat massed practice in most second-language studies.", zh: "在大多数二语研究中，间隔练习优于集中练习。", cite: "Kim, S. K., & Webb, S. (2022). The effects of spaced practice on second language learning: A meta-analysis. Language Learning, 72(1), 269–319." },
        { en: "Practice turns explicit knowledge of a rule into fast, automatic use.", zh: "练习把对规则的明确知识变成快速、自动的运用。", cite: "DeKeyser, R. (Ed.). (2007). Practice in a second language: Perspectives from applied linguistics and cognitive psychology. Cambridge University Press." }]
    }, ["grammar-review"]);
  }

  Mandapp.modules.register({
    id: "grammar",
    views: [{ id: "grammar", title: "Grammar", tab: "ord", render: listView }, { id: "grammar-p", title: "Grammar", tab: "ord", render: patternView },
      { id: "grammar-hear", title: "Hear the grammar", tab: "listen", render: hearView }, { id: "grammar-review", title: "Build sentences", tab: "ord", render: reviewView }],
    home: { order: 1.7, render: home },
    activities: [{ type: "grammar", label: "Grammar exercises", unit: "exercises", href: "#grammar", perMin: 2, weight: 1.5, focus: ["grammar", "reading", "speaking"] }],
    init(c) { ctx = c; load(); addInfo(); patchSubtabs(); window.addEventListener("langchange", () => setTimeout(patchSubtabs, 0)); window.addEventListener("hashchange", () => { if (!/^#grammar-hear/.test(location.hash)) stopAudio(); }); }
  });
  Mandapp.grammar = { patterns: () => PATTERNS.slice(), weekIds: () => { try { return weekIds(); } catch { return []; } }, promptLine, focusMatch, dueCount: () => dueList().length, start: startLearning };

  const css = document.createElement("style");
  css.textContent = ".gmsub{grid-template-columns:repeat(5,1fr)}.gmrow{display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--line);text-decoration:none;color:inherit}.gmrow:last-child{border-bottom:0}.gmrow small{display:block;color:var(--muted)}.gmlvl summary{cursor:pointer}"
    + ".gmmark{background:var(--accent-soft);color:var(--accent);border-radius:4px;padding:0 2px}.gmform{font-size:1.05rem;font-weight:600;color:var(--accent)}.gmplay{font-size:2rem;padding:16px 26px}.gmprompt{font-size:1.1rem;font-weight:600}"
    + ".gmans{min-height:52px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;border:1px dashed var(--line);border-radius:12px}.gmbank{display:flex;flex-wrap:wrap;gap:6px}"
    + ".gmtile{font-family:var(--han);font-size:1.15rem;padding:8px 12px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--fg);cursor:pointer}.gmtile.on{background:var(--accent-soft);border-color:var(--accent)}"
    + ".gmgrades{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.gmgrades .btn{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px}.gmgrades small{font-size:.72rem;opacity:.8}";
  document.head.append(css);

  I18N.add("zh", {
    "Known": "已认识", "{n} known": "已认识 {n} 个", "From": "从", "To": "到", "Mark HSK levels as known": "把 HSK 等级标为已认识", "Mark {n} patterns as known": "把 {n} 个语法点标为已认识", "All of these are known already": "这些都已经标为认识了",
    "{n} patterns marked as known": "已把 {n} 个语法点标为已认识", "Last time: {label}, {n} patterns": "上一次：{label}，{n} 个语法点", "Undone: {n} patterns": "已撤销：{n} 个语法点", "Undo": "撤销",
    "For patterns you already master. They are left out of this week's patterns and come back once in about two months in Build sentences; if you miss one, it goes back into normal review.": "用于你已经掌握的语法点。它们不会进入本周语法点，大约两个月后在「组句」里出现一次；答错就回到正常复习。",
    "Single patterns: open a pattern and tap I already know this.": "单个语法点：打开它，点“我已经会了”。", "I already know this": "我已经会了", "Not known (undo)": "还不会（撤销）", "No longer marked as known": "已取消“已认识”标记",
    "Marked as known: back in about two months": "已标为认识：大约两个月后再出现", "Marked as known. It comes back in Build sentences {t}.": "已标为认识。{t}会在「组句」里再出现。",
    "Grammar": "语法", "Grammar this week": "本周语法", "All patterns": "全部语法点", "Hear the grammar": "听语法", "Build sentences": "组句", "Grammar exercises": "语法练习", "exercises": "个练习",
    "Sentences where the grammar decides the meaning": "靠语法决定意思的句子", "Build sentences ({n} due)": "组句（{n} 个到期）", "Start with {p}": "从「{p}」开始", "Due": "到期", "Learning": "学习中",
    "Grammar patterns in four steps: understand the pattern, notice it when you listen, rebuild sentences from memory, and use it yourself with feedback.": "语法点分四步：理解它、在听力中注意到它、凭记忆组句、自己使用并得到反馈。",
    "This week": "本周", "Start a pattern below.": "在下面选一个语法点开始。", "Search patterns, e.g. 把 or comparison": "搜索语法点，例如：把、比较", "{a} of {b} learning": "{b} 个中学习 {a} 个",
    "Levels follow the HSK grading; the list is a curated core, not the complete official one. Tap a pattern to open it.": "等级按 HSK 划分；这是精选的核心语法点，不是完整的官方大纲。点语法点打开。",
    "This pattern was not found.": "找不到这个语法点。", "Understand": "理解", "Notice": "注意", "Retrieve": "提取", "Use": "使用", "Watch out": "注意", "Examples": "例句", "↻ Explain again": "↻ 重新解释",
    "Claude is explaining the pattern…": "Claude 正在解释这个语法点…", "Sentences with the pattern ({n})": "含这个语法点的句子（{n}）", "Start learning this pattern": "开始学这个语法点",
    "You are learning this pattern. Next sentence building: {t}": "你在学这个语法点。下次组句：{t}", "now": "现在", "in {t}": "{t}后", "Learning {p}": "开始学「{p}」",
    "Listen without the text and answer what the sentence means. Only the grammar gives the answer.": "不看文字听句子，回答它的意思。只有语法能给出答案。", "Shadow {n} sentences with it": "跟读 {n} 个含它的句子",
    "Heard so far: {a} of {b} right": "听力：{b} 题答对 {a} 题", "Build new sentences with the pattern from memory. A new sentence each time, spaced out with FSRS.": "凭记忆用这个语法点组新句子。每次都是新句子，用 FSRS 间隔安排。", "Built so far: {a} of {b} right": "组句：{b} 句对了 {a} 句",
    "Write 2–3 sentences in Chinese (or use the keyboard's microphone)": "用中文写两三句话（也可以用键盘的语音输入）", "Claude is writing a task…": "Claude 正在出题…", "Write something in Chinese first.": "请先用中文写点什么。", "Claude is reading your answer…": "Claude 正在看你的回答…",
    "Claude gives you a small situation, you answer with a few sentences. If something is wrong you first get a hint, so you can fix it yourself.": "Claude 给你一个小情境，你用几句话回答。有错时先给提示，让你自己改。",
    "Correct, and the pattern is used well.": "对了，语法点也用得好。", "Correct, but the pattern is missing.": "句子对了，但没用上这个语法点。", "Not quite yet.": "还不太对。", "Corrected": "改正后", "Give me a task": "给我一个任务", "Check": "检查", "Check again": "再检查", "Show the answer": "看答案", "New task": "换一个任务",
    "Your recent mistakes ({n})": "最近的错误（{n}）", "Stop learning this pattern": "停止学这个语法点", "Start a grammar pattern first.": "请先开始一个语法点。", "Choose patterns": "选择语法点", "Hear the grammar: {p}": "听语法：{p}",
    "Claude is writing sentences…": "Claude 正在写句子…", "Picking sentences…": "正在挑选句子…", "No sentences were found for this pattern.": "没有找到这个语法点的句子。", "Did you hear {p}?": "你听到「{p}」了吗？", "Yes": "有", "No": "没有",
    "{a} of {b} right": "{b} 题答对 {a} 题", "Wrong answers are normal at first: the point is to make the form carry the meaning.": "开始答错很正常：目的是让语法形式承担意思。", "New sentences": "新句子", "Sentence {a} of {b}": "第 {a}/{b} 句", "{n} right": "答对 {n}",
    "Listen again": "再听一遍", "Listen. The text comes after you answer.": "听。回答后再看文字。", "Next": "下一个", "Done": "完成", "Nothing to build right now": "现在没有要组的句子", "Next pattern in {t}.": "下一个语法点在 {t} 后。", "Start a pattern first.": "请先开始一个语法点。", "Practise anyway:": "照样练习：",
    "Done for now!": "暂时完成了！", "{a} of {b} built right": "{b} 句组对 {a} 句", "Five more": "再来五句", "Getting a sentence…": "正在准备句子…", "Tap the tiles in order": "按顺序点词块", "Right!": "对了！", "Not quite. The sentence:": "不太对。正确的句子：",
    "How did it go?": "怎么样？", "How did it go? (practice: not scheduled)": "怎么样？（练习：不计入安排）", "Again": "重来", "Hard": "困难", "Good": "良好", "Easy": "简单", "Say it in Chinese with the pattern": "用这个语法点说中文", "Say it aloud (or in your head), then check.": "说出来（或在心里说），然后检查。",
    "Build the sentence": "组句", "Listen and build what you hear.": "听，然后组出你听到的句子。", "▶ Hint: hear it": "▶ 提示：听一听", "Use all the tiles": "请用上所有词块", "I don't know": "我不知道", "{n} left": "还剩 {n}",
    "Looking at your grammar…": "正在查看你的语法…", "Start learning grammar: {p}": "开始学语法：{p}", "Read aloud": "朗读", "Word bank": "词库", "Add": "添加", "Progress": "进度"
  });
})();
