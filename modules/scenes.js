/* Scenes: learning in small, real situations ("pocket learning"). The learner names a situation (a restaurant, a game of
   mahjong, a taxi ride), Claude builds a short intensive course for it: key words, phrases you say and hear, customs, a
   dialogue and a tip for trying it for real. Four steps (learn, customs, listen and speak, check yourself), then the scene
   is "handled" and joins the collection. Words go into the normal word bank (FSRS) and phrases/dialogue lines into the
   shadow library, like everything else in the app. Stored in IndexedDB (kv "scenes-v1"). */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "scenes-v1";
  const STEPS = [["learn", "Learn the words and phrases"], ["customs", "Know the customs"], ["dialogue", "Listen and speak"], ["quiz", "Check yourself"]];
  const IDEAS = ["Order food in a restaurant", "Take a taxi", "Play a game of mahjong", "Shop at a market and bargain", "Check in at a hotel", "Introduce yourself at a dinner", "See a doctor", "Buy a train ticket", "Sing at KTV", "Ask for directions"];
  // more ideas that only come up for learners with that interest, and which interests each idea fits (modules/interests.js)
  const IDEAS_MORE = ["Watch a football match with fans", "Talk about a game with colleagues", "Meet a new client", "Negotiate a price with a supplier", "Fix your phone at a repair shop", "Set up WeChat Pay", "Go to a concert", "Buy tickets at the cinema", "Find a book in a bookshop", "Rent an apartment", "Join a gym", "Go hiking with friends", "Take your pet to the vet", "Visit a tea house", "Celebrate Spring Festival with a family", "Open a bank account", "Ask a classmate for help with homework", "Chat at a party"];
  const IDEA_TAGS = {
    "Order food in a restaurant": ["food", "daily", "travel"], "Take a taxi": ["transport", "travel", "city"], "Play a game of mahjong": ["games", "culture", "social"],
    "Shop at a market and bargain": ["shopping", "food", "money"], "Check in at a hotel": ["travel"], "Introduce yourself at a dinner": ["social", "family", "business", "daily"],
    "See a doctor": ["daily", "city"], "Buy a train ticket": ["transport", "travel"], "Sing at KTV": ["music", "social"], "Ask for directions": ["transport", "travel", "daily"],
    "Watch a football match with fans": ["football", "sports"], "Talk about a game with colleagues": ["football", "sports", "work"], "Meet a new client": ["business", "work"],
    "Negotiate a price with a supplier": ["business", "money"], "Fix your phone at a repair shop": ["tech", "city"], "Set up WeChat Pay": ["tech", "money", "city"],
    "Go to a concert": ["music"], "Buy tickets at the cinema": ["film"], "Find a book in a bookshop": ["books", "shopping"], "Rent an apartment": ["city", "money"],
    "Join a gym": ["sports"], "Go hiking with friends": ["nature", "sports", "social"], "Take your pet to the vet": ["pets"], "Visit a tea house": ["culture", "food"],
    "Celebrate Spring Festival with a family": ["culture", "family"], "Open a bank account": ["money", "city"], "Ask a classmate for help with homework": ["study"], "Chat at a party": ["social"]
  };
  // the general ideas first for a learner without interests; otherwise ideas on their interests first, in the order they picked them
  function ideas() {
    const mine = window.Mandapp && Mandapp.interests ? Mandapp.interests.ids() : [];
    if (!mine.length) return IDEAS.slice();
    // take turns between the interests, so the first few ideas cover several of them
    const all = IDEAS.concat(IDEAS_MORE); const lists = mine.map(id => all.filter(x => (IDEA_TAGS[x] || []).includes(id)));
    const out = []; for (let k = 0; lists.some(l => k < l.length); k++) for (const l of lists) if (l[k] && !out.includes(l[k])) out.push(l[k]);
    return [...new Set(out.concat(IDEAS))];
  }
  let ctx = null, S = [], loaded = null, busy = false;
  const load = () => loaded || (loaded = ctx.kv.get(KEY).then(v => { S = Array.isArray(v) ? v : []; }).catch(() => { S = []; }));
  const save = () => ctx.kv.set(KEY, S).catch(e => console.warn("scenes save", e));
  const byId = id => S.find(s => s.id === id);
  const stepsDone = s => STEPS.filter(([k]) => s.steps && s.steps[k]).length;
  const lvl = () => Mandapp.difficulty ? Mandapp.difficulty.prompt("scene") : "Pitch it at their level.";
  const str = (x, n) => String(x == null ? "" : x).slice(0, n || 400);

  /* ---------- generation ---------- */
  async function generate(situation) {
    await ctx.loadDict().catch(() => { });
    const mine = ctx.words().map(w => w.hanzi).slice(0, 300);
    const j = await ctx.claude(
`A Mandarin learner wants to handle one real-life situation, as a small intensive "scene": «${situation}». ${ctx.profileSummary()}.
Build a short course that makes them able to get through this situation for real. ${lvl()} It is fine to go a bit above that for the words that the situation needs.
- title: short English name; zh: short Chinese name; goal: one sentence, what they will be able to do.
- words: the 12 most useful words for this situation that they probably do not know yet${mine.length ? " (they already have: " + mine.join("、") + ")" : ""}; note = short tip in ${ctx.explainIn()} or empty.
- place: the city or province in China where this happens, in English, if the situation names or clearly implies one (e.g. "Chengdu"), otherwise "". People who live there are from there ("region").
- people: ${Mandapp.style.PEOPLE_ASK}
- phrases: 10 phrases, a mix of what the learner will say (role "say") and what they will hear from others (role "hear"), in the order the situation usually goes. Phrases are spoken language: what people really say there, not textbook sentences.
- customs: 3 or 4 cultural norms or practical customs for this situation in China (short title, 1–3 sentences in ${ctx.explainIn()}).
- dialogue: a realistic dialogue of 8–12 lines between A (the learner) and the people (who = their id), using the words and phrases. ${Mandapp.style.DIALOGUE}
${Mandapp.style.examples(4)}
- realLife: one concrete suggestion for trying this situation for real (or as close as possible), in ${ctx.explainIn()}.
Answer only with JSON: {"title":"...","zh":"...","goal":"...","place":"...","words":[{"hanzi":"...","pinyin":"with tone marks","gloss":"short English meaning","note":"..."}],"phrases":[{"zh":"...","pinyin":"with tone marks","sv":"English","role":"say"}],"customs":[{"title":"...","text":"..."}],${Mandapp.style.PEOPLE},"dialogue":[{"who":"A","zh":"...","sv":"English","style":"optional"}],"realLife":"..."}`, { modelTier: "default" });
    const words = (Array.isArray(j && j.words) ? j.words : []).filter(x => x && x.hanzi).slice(0, 16).map(x => ({ hanzi: str(x.hanzi, 12).trim(), pinyin: str(x.pinyin, 60), sv: str(x.gloss || x.sv, 120), note: str(x.note, 200) }));
    if (!words.length) throw { code: "invalid_json" };
    const people = Mandapp.style.people(j.people); if (Mandapp.voice) Mandapp.voice.cast(people);
    return {
      id: "sc" + Date.now().toString(36), situation: str(situation, 200), title: str(j.title, 60) || str(situation, 60), zh: str(j.zh, 30), place: str(j.place, 40), goal: str(j.goal, 200), created: Mandapp.activity.day(), status: "active",
      words, phrases: (Array.isArray(j.phrases) ? j.phrases : []).filter(x => x && x.zh).slice(0, 14).map(x => ({ zh: str(x.zh, 80), pinyin: str(x.pinyin, 160), sv: str(x.sv, 160), role: x.role === "hear" ? "hear" : "say" })),
      customs: (Array.isArray(j.customs) ? j.customs : []).filter(x => x && x.text).slice(0, 5).map(x => ({ title: str(x.title, 80), text: str(x.text, 500) })),
      people, dialogue: (Array.isArray(j.dialogue) ? j.dialogue : []).filter(x => x && x.zh).slice(0, 16).map(x => ({ who: Mandapp.style.whoOf(x.who, people), zh: str(x.zh, 140), sv: str(x.sv, 200), style: Mandapp.voice && Mandapp.voice.STYLES.includes(x.style) ? x.style : "" })),
      realLife: str(j.realLife, 300), steps: {}, quizBest: null
    };
  }
  async function create(situation) { await load(); const s = await generate(situation); S.unshift(s); await save(); return s; }

  async function regenWord(s, i) {
    const old = s.words[i]; const avoid = s.words.map(w => w.hanzi).concat(ctx.words().map(w => w.hanzi).slice(0, 300));
    const j = await ctx.claude(`A Mandarin learner is preparing for this situation: «${s.situation}». ${ctx.profileSummary()}.
${lvl()}
Give 1 other useful word for it that they probably do not know, none of: ${avoid.join("、")}.
Answer only with JSON: {"hanzi":"...","pinyin":"with tone marks","gloss":"short English meaning","note":"short tip in ${ctx.explainIn()}, or empty"}`, { modelTier: "quick" });
    if (!j || !j.hanzi) throw { code: "invalid_json" };
    s.words[i] = { hanzi: str(j.hanzi, 12).trim(), pinyin: str(j.pinyin, 60), sv: str(j.gloss, 120), note: str(j.note, 200) }; await save(); return old;
  }

  /* ---------- saving into the rest of the app ---------- */
  async function addAll(s) {
    let words = 0;
    for (const w of s.words) if (!ctx.hasWord(w.hanzi)) { await ctx.addWord(w.hanzi, { sv: w.sv, source: "scene: " + s.title, pinyinMarked: w.pinyin }); words++; }
    // phrases and dialogue lines go into the shadow library (needs dictionary pinyin per character)
    await ctx.loadDict().catch(() => { });
    const items = []; const seen = new Set();
    for (const x of s.phrases.concat(s.dialogue)) { if (seen.has(x.zh)) continue; seen.add(x.zh); const p = ctx.sentencePinyin ? ctx.sentencePinyin(x.zh) : null; if (p) items.push({ zh: x.zh, pinyin: p, sv: x.sv }); }
    const sk = ctx.SK && ctx.SK(); if (sk && sk.importText && items.length) await sk.importText(JSON.stringify({ app: "mandapp-studio-import", version: 1, items }));
    return { words, phrases: items.length };
  }
  async function markStep(s, k) { if (s.steps[k]) return; s.steps[k] = Mandapp.activity.day(); Mandapp.activity.record("scene"); await save(); }

  /* ---------- views ---------- */
  function overlaps(s) {
    const mine = new Set(s.words.map(w => w.hanzi)); const out = [];
    for (const o of S) { if (o === s) continue; const n = o.words.filter(w => mine.has(w.hanzi)).length; if (n) out.push(t("{n} with {s}", { n, s: o.title })); }
    return out;
  }
  function dots(c, s) { return c.h("span", { class: "scdots", "aria-label": t("{a} of {b} steps", { a: stepsDone(s), b: STEPS.length }) }, STEPS.map(([k]) => c.h("i", { class: s.steps && s.steps[k] ? "d" : "" }))); }

  async function listView(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const active = S.filter(s => s.status !== "done"), done = S.filter(s => s.status === "done");
    const input = h("textarea", { rows: 2, placeholder: t("e.g. order food in a Sichuan restaurant with friends"), "data-noi18n": "" });
    if (qs) { const q = new URLSearchParams(qs).get("new"); if (q) input.value = q; }
    const note = h("div", { class: "note" });
    const go = async () => {
      const v = input.value.trim(); if (!v) { note.textContent = t("Write a situation first."); return; }
      if (!c.hasClaude()) { note.textContent = c.sampleMsg({ code: "no_key" }); return; }
      if (busy) return; busy = true; btn.disabled = true; note.textContent = t("Generating the scene… (up to a minute)");
      try { const s = await create(v); location.hash = "scene?q=" + s.id; } catch (e) { note.textContent = c.sampleMsg(e); } finally { busy = false; btn.disabled = false; }
    };
    const btn = h("button", { class: "btn primary", type: "button", onclick: go }, "Build the scene");
    el.replaceChildren(...[
      h("div", { class: "note" }, "Learn Chinese one real situation at a time. Each scene is a short, intensive course; when you finish it, go and try it for real. Scenes soon start to overlap."),
      h("div", { class: "card stack" },
        h("label", { class: "lbl" }, "New scene: which situation do you want to handle?"), input,
        h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, ideas().filter(x => !S.some(s => s.situation === t(x))).slice(0, 6).map(x => h("button", { class: "chip", type: "button", onclick: () => { input.value = t(x); } }, x))),
        Mandapp.difficulty ? Mandapp.difficulty.picker("scene") : null,
        h("div", { class: "row" }, btn), note),
      active.length ? h("div", { class: "lbl" }, "In progress") : null,
      ...active.map(s => h("a", { class: "card scrow", href: "#scene?q=" + s.id },
        h("div", { style: "min-width:0;flex:1" }, h("b", { "data-noi18n": "" }, s.title), " ", h("span", { class: "zh muted", "data-noi18n": "" }, s.zh), h("div", { class: "note", "data-noi18n": "" }, s.goal)),
        dots(c, s))),
      done.length ? h("div", { class: "lbl" }, t("Situations you can handle ({n})", { n: done.length })) : null,
      done.length ? h("div", { class: "card", style: "padding:4px 14px" }, done.map(s => { const ov = overlaps(s); return h("a", { class: "scrow hrow", href: "#scene?q=" + s.id, style: "padding:10px 0" },
        h("div", { style: "min-width:0;flex:1" }, h("span", null, "✓ "), h("b", { "data-noi18n": "" }, s.title), " ", h("span", { class: "zh muted", "data-noi18n": "" }, s.zh),
          h("div", { class: "note" }, (s.knownMarked ? t("Marked as known") + " · " : "") + (s.realLife && s.triedForReal ? t("Tried for real") + " · " : "") + (ov.length ? t("Shares words:") + " " + ov.join(", ") : t("{n} words", { n: s.words.length })))),
        h("span", { class: "muted" }, "›")); })) : null,
      // Write and rewrite, Speak freely and Quick topic moved to Practice (menu B, 2026-12-04): Scenes holds only scenes
    ].filter(Boolean));
  }

  async function sceneView(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const id = new URLSearchParams(qs || "").get("q"); const s = byId(id);
    if (!s) { el.replaceChildren(h("div", { class: "card note" }, "This scene was not found."), h("a", { class: "btn", href: "#scenes" }, "‹ " + t("Scenes"))); return; }
    const redraw = () => sceneView(el, qs, c);
    const head = h("div", { class: "card stack", style: "gap:6px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" }, h("b", { style: "font-size:1.15rem", "data-noi18n": "" }, s.title), dots(c, s)),
      s.zh ? h("div", { class: "zh", style: "font-size:1.3rem", "data-noi18n": "" }, s.zh) : null,
      h("div", { class: "note", "data-noi18n": "" }, s.goal),
      s.status === "done" ? h("div", { class: "ok" }, t("You can handle this situation.")) : null);
    const step = (k, n, label, body, doneLabel) => {
      const ok = !!(s.steps && s.steps[k]);
      const d = h("details", { class: "card scstep", open: !ok && STEPS.findIndex(([x]) => !(s.steps && s.steps[x])) === n ? true : null },
        h("summary", null, h("span", { class: "scn" + (ok ? " d" : "") }, ok ? "✓" : String(n + 1)), " ", h("b", null, t(label))));
      d.append(...body.filter(Boolean));
      if (doneLabel && !ok) d.append(h("button", { class: "btn", type: "button", style: "margin-top:8px", onclick: async () => { await markStep(s, k); redraw(); } }, doneLabel));
      return d;
    };
    // 1 words and phrases
    const wordRows = s.words.map((w, i) => {
      const has = c.hasWord(w.hanzi); const e = c.bestEntry ? c.bestEntry(w.hanzi) : null;
      return h("div", { class: "wrow" },
        h("div", { style: "min-width:0" }, h("div", { class: "w" }, h("span", { class: "hz zh", role: "button", tabindex: "0", title: t("Read aloud"), "data-noi18n": "", onclick: () => c.speak(w.hanzi) }, Ruby.text(w.hanzi, w.pinyin || (e ? e.p : "")))), h("small", { "data-noi18n": "" }, w.sv + (w.note ? " · " + w.note : ""))),
        h("button", { class: "ib" + (has ? " done" : ""), type: "button", disabled: has || null, "aria-label": t("Add {w} to the word bank", { w: w.hanzi }), onclick: async () => { await c.addWord(w.hanzi, { sv: w.sv, source: "scene: " + s.title, pinyinMarked: w.pinyin }); redraw(); } }, has ? "✓" : "+"),
        h("button", { class: "ib", type: "button", "aria-label": t("Replace {w} with another word", { w: w.hanzi }), onclick: async ev => { ev.currentTarget.disabled = true; try { await regenWord(s, i); } catch (e) { c.toast(c.sampleMsg(e)); } redraw(); } }, "↻"));
    });
    const ppl = s.people || [];   // personas (older scenes have none: the other person then gets a default voice)
    const personOf = who => ppl.find(p => p.id === who);
    // "Use local dialect" (Qwen-Audio): the scene's place (or the situation text) gives a dialect; a person from somewhere else keeps their own
    const V = Mandapp.voice; const canDia = !!(V && V.canDialect && V.canDialect());
    const placeDia = V && V.dialectOf ? (V.dialectOf(s.place) || V.dialectOf(s.situation)) : "";
    const diaOf = p => (V && V.dialectOf(p.region)) || placeDia;
    const anyDia = canDia && ppl.some(p => diaOf(p));
    const applyDia = () => { for (const p of ppl) p.lang = anyDia && s.localDialect ? diaOf(p) : ""; if (V) V.cast(ppl); };
    applyDia();
    const phraseRows = s.phrases.map(p => h("div", { class: "wrow" },
      h("div", { style: "min-width:0" }, h("div", { class: "lbl" }, p.role === "hear" ? "You hear" : "You say"), h("div", { "data-noi18n": "" }, c.zhText(p.zh, null, p.pinyin)), h("small", { "data-noi18n": "" }, p.sv)),
      h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => Mandapp.style.speakLine(c, { who: p.role === "hear" ? ((ppl[0] || {}).id || "B") : "A", zh: p.zh }, ppl) }, "▶")));
    const nNative = (() => { const sk = c.SK && c.SK(); return sk && sk.topicCount ? sk.topicCount(s.words.map(w => w.hanzi)) : 0; })();
    const learn = step("learn", 0, STEPS[0][1], [
      h("div", { class: "lbl", style: "margin-top:6px" }, t("Words ({n})", { n: s.words.length })), h("div", null, wordRows),
      h("div", { class: "lbl", style: "margin-top:10px" }, t("Phrases ({n})", { n: s.phrases.length })), h("div", null, phraseRows),
      h("div", { class: "row", style: "margin-top:8px;flex-wrap:wrap" },
        h("button", { class: "btn primary", type: "button", onclick: async ev => { ev.currentTarget.disabled = true; const r = await addAll(s); c.toast(t("Added {a} words to Review and {b} phrases to the shadow library", { a: r.words, b: r.phrases })); await markStep(s, "learn"); redraw(); } }, s.steps.learn ? "Add any new ones again" : "Add all to Review and Shadow"),
        h("a", { class: "btn", href: "#repetera", style: "text-decoration:none" }, "Review")),
      h("div", { class: "note" }, "Tap a word to hear it. The words become cards in Review; phrases and dialogue lines go to the shadow library.")]);
    // 2 customs
    const customs = step("customs", 1, STEPS[1][1], s.customs.map(x => h("div", { class: "ctx", style: "margin-top:6px" }, h("b", { "data-noi18n": "" }, x.title), h("div", { class: "small", "data-noi18n": "" }, x.text))), t("Got it"));
    // 3 dialogue: listen, then role-play with your own lines hidden
    let hide = false; const lines = h("div");
    const drawLines = () => lines.replaceChildren(...s.dialogue.map(d => h("div", { class: "wrow" },
      h("div", { style: "min-width:0" }, h("div", { class: "lbl" }, d.who === "A" ? t("You") : (Mandapp.style.label(personOf(d.who)) || t("The other person"))),
        d.who === "A" && hide ? h("details", null, h("summary", { class: "small" }, "Say it, then check"), h("div", { "data-noi18n": "" }, c.zhText(d.zh)), h("small", { "data-noi18n": "" }, d.sv)) : h("div", null, h("div", { "data-noi18n": "" }, c.zhText(d.zh)), h("small", { "data-noi18n": "" }, d.sv))),
      h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => Mandapp.style.speakLine(c, d, ppl) }, "▶"))));
    drawLines();
    const playAll = async ev => { const b = ev.currentTarget; b.disabled = true; for (const d of s.dialogue) { if (!(hide && d.who === "A")) await Mandapp.style.speakLine(c, d, ppl); await new Promise(r => setTimeout(r, hide && d.who === "A" ? 3500 : 400)); } b.disabled = false; };
    const cast = ppl.length ? h("div", { class: "ctx", style: "margin-top:6px" }, h("div", { class: "lbl" }, "Who you will meet"),
      ...ppl.map(p => h("div", { class: "small", "data-noi18n": "" }, Mandapp.style.describe(p) + (Mandapp.voice && Mandapp.voice.on() && p.voice ? " · 🔊 " + Mandapp.voice.name(p.voice) : "") + (p.lang ? " · " + t(V.dialectName(p.lang)) : ""))),
      anyDia ? h("label", { class: "row small", style: "margin-top:6px" }, (() => { const cb = h("input", { type: "checkbox" }); cb.checked = !!s.localDialect; cb.onchange = async () => { s.localDialect = cb.checked; applyDia(); await save(); redraw(); }; return cb; })(), " ", t("Use local dialect"), placeDia ? " (" + t(V.dialectName(placeDia)) + ")" : "") : null,
      anyDia && s.localDialect && ppl.some(p => /yue|sh$|nb|zj|jx|hn/.test(p.lang || "")) ? h("div", { class: "note" }, t("This dialect is not Mandarin: good for the ear, not as a model to copy. Your own lines stay in standard Mandarin.")) : null) : null;
    const dialogue = step("dialogue", 2, STEPS[2][1], [cast,
      h("div", { class: "row", style: "margin:6px 0;flex-wrap:wrap" }, h("button", { class: "btn", type: "button", onclick: playAll }, "▶ Play the dialogue"),
        h("button", { class: "chip", type: "button", onclick: ev => { hide = !hide; ev.currentTarget.classList.toggle("on", hide); drawLines(); } }, "Role-play: hide my lines"),
        c.SK() && c.SK().shadowTexts ? h("button", { class: "chip", type: "button", onclick: () => { const V = Mandapp.voice; const others = V ? V.cast(ppl) : ppl; c.SK().shadowTexts(s.dialogue.map(d => { const o = { zh: d.zh, sv: d.sv }; if (V) { const ch = d.who === "A" ? V.choose({ role: "learner", others, style: d.style }) : V.choose({ person: others.find(p => p.id === d.who) || others[0] || { gender: "" }, style: d.style }); o.voice = ch.voice; o.style = ch.style; o.lang = ch.lang; o.ins = ch.ins; } return o; }), { title: s.zh || s.title, source: "gen" }); } }, "说 Shadow the dialogue") : null),
      lines,
      h("div", { class: "note" }, "In role-play your lines are hidden and the player pauses so you can say them."),
      nNative ? h("button", { class: "btn block", type: "button", style: "margin-top:6px", onclick: () => c.SK().startTopic(s.words.map(w => w.hanzi), s.title) }, t("Shadow {n} sentences with these words", { n: Math.min(15, nNative) })) : null], t("I practised the dialogue"));
    // 4 quiz
    const quizBox = h("div", { class: "stack", id: "scQuiz", style: "margin-top:6px" });
    const quiz = step("quiz", 3, STEPS[3][1], [h("div", { class: "note" }, t("Ten quick questions on the words and phrases. 8 right completes the step.") + (s.quizBest != null ? " " + t("Best so far: {n}/10", { n: s.quizBest }) : "")), quizBox,
      h("button", { class: "btn primary", type: "button", onclick: () => runQuiz(c, s, quizBox, redraw) }, s.quizBest != null ? "Try again" : "Start")]);
    // finish
    const all = stepsDone(s) === STEPS.length;
    const finish = h("div", { class: "card stack" },
      s.status === "done" && s.knownMarked
        ? [h("b", null, "Marked as known"), h("div", { class: "note" }, "You marked this situation as one you already handle, without doing the steps. The words were not added to your word bank."),
          h("button", { class: "btn ghost", type: "button", style: "align-self:flex-start", onclick: async () => { s.status = "active"; delete s.knownMarked; delete s.doneDate; await save(); c.toast(t("No longer marked as known")); redraw(); } }, "Not known (undo)")]
      : s.status === "done"
        ? [h("b", null, "Now try it for real"), s.realLife ? h("div", { "data-noi18n": "" }, s.realLife) : null,
          s.triedForReal ? h("div", { class: "ok" }, t("Tried for real on {d}", { d: s.triedForReal })) : h("button", { class: "btn", type: "button", onclick: async () => { s.triedForReal = Mandapp.activity.day(); await save(); redraw(); } }, "I tried it for real")]
        : [h("b", null, "Finish the scene"), h("div", { class: "note" }, all ? "All steps are done. Can you handle this situation now?" : t("Do the steps above first ({a} of {b} done).", { a: stepsDone(s), b: STEPS.length })),
          h("button", { class: "btn primary", type: "button", disabled: !all || null, onclick: async () => { s.status = "done"; s.doneDate = Mandapp.activity.day(); await save(); c.toast(t("Scene done: {s}", { s: s.title })); redraw(); } }, "I can handle this"),
          h("button", { class: "btn ghost", type: "button", style: "align-self:flex-start", onclick: async () => { s.status = "done"; s.knownMarked = Mandapp.activity.day(); s.doneDate = s.knownMarked; await save(); c.toast(t("Marked as known: {s}", { s: s.title })); redraw(); } }, "I already handle this (mark as known)")]);
    const talk = h("details", { class: "card scstep", open: s.talk && !s.talk.feedback ? true : null }, h("summary", null, h("span", { class: "scn" }, "说"), " ", h("b", null, t("Talk with someone from the scene")), (s.talks || []).length ? h("span", { class: "note" }, " · " + t("{n} done", { n: s.talks.length })) : null, Mandapp.info ? Mandapp.info.button("talk") : null), talkBox(c, s));
    el.replaceChildren(...[head, learn, customs, dialogue, talk, quiz, finish,
      h("div", { class: "row", style: "justify-content:space-between" }, h("a", { class: "btn", href: "#scenes", style: "text-decoration:none" }, "‹ " + t("Scenes")),
        h("a", { class: "note", href: "#amne?q=" + encodeURIComponent(s.situation) }, "Read a text about it"),
        h("button", { class: "btn ghost", type: "button", onclick: async e => { if (!e.currentTarget.dataset.arm) { e.currentTarget.dataset.arm = 1; e.currentTarget.textContent = t("Tap again to delete"); return; } S = S.filter(x => x !== s); await save(); location.hash = "scenes"; } }, "Delete"))].filter(Boolean));
  }

  /* ---------- talk with a persona (text role-play with feedback) ----------
     Claude plays one of the scene's people. The learner gets a goal (something they must find out or get done) and
     writes in Chinese (the keyboard microphone works). After each message Claude answers in character and, when the
     learner's Chinese has a mistake, gives a short hint first (no answer), so the learner can try again: prompts work
     better than recasts (Lyster & Saito 2010). "Finish" gives up to 5 corrected mistakes and whether the goal was met. */
  function talkBox(c, s) {
    const h = c.h; const ppl = s.people || []; const box = h("div", { class: "stack", style: "gap:8px;margin-top:6px" });
    const T0 = () => s.talk || null;
    const persona = () => { const tk = T0(); return ppl.find(p => p.id === (tk && tk.who)) || ppl[0] || { id: "B", name: "", role: t("The other person") }; };
    const hist = tk => tk.turns.map(x => (x.me ? "Learner: " : "You: ") + x.zh).join("\n");
    const draw = () => {
      const tk = T0();
      if (!tk) {
        box.replaceChildren(h("div", { class: "note" }, "Chat in Chinese with someone from this scene. You get a goal; they answer in character, and if your Chinese has a mistake you first get a hint so you can try again. At the end you get your mistakes corrected."),
          ppl.length > 1 ? h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, ppl.map(p => h("button", { class: "chip", type: "button", "data-noi18n": "", onclick: () => start(p) }, Mandapp.style.label(p)))) : h("button", { class: "btn primary", type: "button", onclick: () => start(ppl[0]) }, ppl[0] ? t("Talk with {p}", { p: Mandapp.style.label(ppl[0]) }) : t("Start the conversation")));
        return;
      }
      const p = persona(); const list = h("div", { class: "stack", style: "gap:6px" });
      for (const x of tk.turns) list.append(h("div", { class: "tcb" + (x.me ? " tcme" : ""), style: x.me ? "align-self:flex-end" : "" },
        h("div", { lang: "zh-CN", "data-noi18n": "" }, x.me ? x.zh : c.zhText(x.zh)), !x.me && x.sv ? h("details", null, h("summary", { class: "small" }, "Translation"), h("div", { class: "small", "data-noi18n": "" }, x.sv)) : null,
        !x.me ? h("button", { class: "chip", type: "button", style: "margin-top:4px", onclick: () => Mandapp.style.speakLine(c, { who: p.id, zh: x.zh }, ppl) }, "▶") : null,
        x.hint ? h("div", { class: "note warn", style: "margin-top:4px" }, "💡 ", h("span", { "data-noi18n": "" }, x.hint)) : null));
      const input = h("textarea", { rows: 2, lang: "zh-CN", placeholder: t("Write in Chinese…"), style: "flex:1" });
      const lastMe = [...tk.turns].reverse().find(x => x.me); const lastHint = tk.turns.length && tk.turns[tk.turns.length - 1].hint;
      if (lastHint && lastMe) input.value = lastMe.zh;
      const note = h("div", { class: "note" });
      const send = async () => {
        const v = input.value.trim(); if (!v || box.dataset.busy) return; box.dataset.busy = 1; note.textContent = t("Thinking…");
        try {
          const retry = !!lastHint; if (retry && tk.turns[tk.turns.length - 1].hint) tk.turns[tk.turns.length - 1].retried = true;
          tk.turns.push({ me: true, zh: v.slice(0, 300) });
          const j = await c.claude(`Role-play for a Mandarin learner. ${c.profileSummary()}.
Situation: «${s.situation}». You are ${Mandapp.style.describe(p) || "the other person"}. Stay in character. What only you know: ${tk.secret}.
The learner's goal: ${tk.goal}. ${lvl()} Reply in spoken Mandarin (口语), 1–2 short sentences, at the learner's level; keep the conversation going and let the learner do the work of reaching the goal.
Conversation so far:
${hist(tk)}
If the learner's LAST message has a real mistake in Chinese (grammar, wrong word, word order, wrong measure word; not missing punctuation or a style choice), give "hint": one short sentence in ${c.explainIn()} that says what kind of mistake and where, WITHOUT giving the correct form. Otherwise hint is "". Set goalReached true once the learner has reached the goal.
Answer only with JSON: {"reply":"...","sv":"English translation","hint":"...","goalReached":false}`, { modelTier: "default" });
          if (!j || !j.reply) throw { code: "invalid_json" };
          tk.turns.push({ zh: String(j.reply).slice(0, 200), sv: String(j.sv || "").slice(0, 300), hint: String(j.hint || "").slice(0, 300) });
          if (j.goalReached) tk.goalReached = true; await save(); Mandapp.activity.record("talk");
          Mandapp.style.speakLine(c, { who: p.id, zh: String(j.reply) }, ppl);
        } catch (e) { tk.turns.pop(); note.textContent = c.sampleMsg(e); delete box.dataset.busy; return; }
        delete box.dataset.busy; draw();
      };
      input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
      const finish = async ev => {
        const b = ev.currentTarget; b.disabled = true; note.textContent = t("Generating the feedback…");
        try {
          const j = await c.claude(`A Mandarin learner just had this role-play conversation (situation «${s.situation}», goal: ${tk.goal}). ${c.profileSummary()}.
${hist(tk)}
List up to 5 of the learner's most useful mistakes to learn from (skip trivial ones): what they wrote, a natural corrected version, and a one-sentence reason in ${c.explainIn()}. Also one sentence of encouragement on what went well, and whether the goal was reached.
Answer only with JSON: {"good":"...","goalReached":true,"mistakes":[{"you":"...","better":"...","why":"..."}]}`, { modelTier: "default" });
          tk.feedback = { good: String(j.good || ""), goalReached: !!j.goalReached || !!tk.goalReached, mistakes: (Array.isArray(j.mistakes) ? j.mistakes : []).slice(0, 5).map(m => ({ you: String(m.you || ""), better: String(m.better || ""), why: String(m.why || "") })) };
          s.talks = [{ date: Mandapp.activity.day(), who: tk.who, goal: tk.goal, feedback: tk.feedback, n: tk.turns.filter(x => x.me).length }].concat(s.talks || []).slice(0, 10);
          await save(); draw();
        } catch (e) { note.textContent = c.sampleMsg(e); b.disabled = false; }
      };
      const fb = tk.feedback;
      box.replaceChildren(...[
        h("div", { class: "ctx small" }, h("b", null, t("Your goal:") + " "), h("span", { "data-noi18n": "" }, tk.goal), tk.goalReached ? h("span", { class: "ok" }, " ✓ " + t("Goal reached")) : null),
        list,
        fb ? null : h("div", { class: "row", style: "gap:6px;align-items:flex-end" }, input, h("button", { class: "btn primary", type: "button", onclick: send }, lastHint ? "Try again" : "Send")),
        note,
        fb ? h("div", { class: "card stack", style: "gap:6px" }, h("b", null, "Feedback"), h("div", { class: fb.goalReached ? "ok" : "note" }, fb.goalReached ? t("Goal reached") : t("Goal not reached yet")), fb.good ? h("div", { "data-noi18n": "" }, fb.good) : null,
          ...fb.mistakes.map(m => h("div", { class: "ctx small" }, h("div", { class: "bad", lang: "zh-CN", "data-noi18n": "" }, "✗ " + m.you), h("div", { class: "ok", lang: "zh-CN", "data-noi18n": "" }, "✓ " + m.better), h("div", { class: "note", "data-noi18n": "" }, m.why))),
          fb.mistakes.length && c.SK && c.SK() && c.SK().shadowTexts ? h("button", { class: "btn", type: "button", onclick: () => c.SK().shadowTexts(fb.mistakes.map(m => ({ zh: m.better })), { title: t("Corrections: {s}", { s: s.zh || s.title }), source: "gen" }) }, "说 Shadow the corrected sentences") : null) : null,
        h("div", { class: "row", style: "flex-wrap:wrap" },
          fb ? null : h("button", { class: "btn", type: "button", disabled: !tk.turns.some(x => x.me) || null, onclick: finish }, "Finish and get feedback"),
          h("button", { class: "btn ghost", type: "button", onclick: async () => { s.talk = null; await save(); draw(); } }, fb ? "New conversation" : "Start over"))].filter(Boolean));
    };
    const start = async p => {
      if (!c.hasClaude()) { c.toast(c.sampleMsg({ code: "no_key" })); return; }
      box.replaceChildren(h("div", { class: "note thinking" }, t("Setting up the conversation…")));
      try {
        const j = await c.claude(`Set up a short role-play for a Mandarin learner. ${c.profileSummary()}. Situation: «${s.situation}». The other person: ${Mandapp.style.describe(p) || "someone in this situation"}.
Invent a concrete goal for the learner that needs 3–6 messages (find out or get something), and the information only the other person has. Then write the other person's first line in spoken Mandarin at the learner's level. ${lvl()}
Answer only with JSON: {"goal":"one sentence in ${c.explainIn()}","secret":"what only the other person knows, in English","opener":"...","sv":"English translation"}`, { modelTier: "default" });
        if (!j || !j.opener) throw { code: "invalid_json" };
        s.talk = { who: p ? p.id : "B", goal: String(j.goal || "").slice(0, 300), secret: String(j.secret || "").slice(0, 400), turns: [{ zh: String(j.opener).slice(0, 200), sv: String(j.sv || "").slice(0, 300) }] };
        await save(); draw(); Mandapp.style.speakLine(c, { who: s.talk.who, zh: s.talk.turns[0].zh }, ppl);
      } catch (e) { box.replaceChildren(h("div", { class: "note" }, c.sampleMsg(e))); setTimeout(draw, 3000); }
    };
    draw(); return box;
  }

  function runQuiz(c, s, box, done) {
    const h = c.h; const pool = s.words.map(w => ({ zh: w.hanzi, ans: w.sv, py: w.pinyin })).concat(s.phrases.map(p => ({ zh: p.zh, ans: p.sv, hear: p.role === "hear" }))).filter(x => x.ans);
    if (pool.length < 4) { box.replaceChildren(h("div", { class: "note" }, "Not enough material for a quiz.")); return; }
    const qs = pool.slice().sort(() => Math.random() - 0.5).slice(0, 10); let i = 0, right = 0;
    // every third question asks for the Chinese: free recall teaches more than recognition (needs a word with pinyin)
    if (window.Answer) { const prod = qs.filter(q => q.py && !q.hear); [2, 5, 8].forEach(k => { if (!qs[k]) return; let w = qs[k].py && !qs[k].hear ? qs[k] : prod.find(x => !x.prod && qs.indexOf(x) > k); if (!w) return; if (w !== qs[k]) { const j = qs.indexOf(w); [qs[k], qs[j]] = [qs[j], qs[k]]; } qs[k].prod = true; }); }
    const next = () => {
      if (i >= qs.length) {
        const best = Math.max(s.quizBest || 0, right); s.quizBest = best; save();
        box.replaceChildren(h("div", { class: right >= 8 ? "ok" : "bad" }, t("{a} of {b} right", { a: right, b: qs.length }) + (right >= 8 ? " · " + t("Step done!") : " · " + t("Review the words and try again."))));
        if (right >= 8) markStep(s, "quiz").then(done); return;
      }
      const q = qs[i];
      if (q.prod) {
        const inp = h("input", { type: "text", lang: "zh-CN", placeholder: t("Characters or pinyin (tone numbers are fine)"), autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
        const out = h("div"); let done = false;
        const check = () => {
          if (done) return; done = true; const r = Answer.word({ hanzi: q.zh, pinyin: q.py }, inp.value); const ok = r.kind === "ok" || r.kind === "sound" || r.kind === "toneless"; if (ok) right++;
          const msg = { ok: "Right!", sound: "Right sound; the usual characters are shown below.", toneless: "Right syllables. Add tones next time.", tone: "Right syllables, but a tone is wrong.", wrong: "Not quite.", empty: "Not quite." }[r.kind];
          out.replaceChildren(h("div", { class: ok ? "ok" : "bad" }, t(msg)), h("div", { class: "row", style: "align-items:center" }, h("span", { class: "zh", style: "font-size:1.5rem", "data-noi18n": "" }, q.zh), " ", h("span", { class: "mono note", "data-noi18n": "" }, q.py), h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => c.speak(q.zh) }, "▶")),
            h("button", { class: "btn primary", type: "button", onclick: () => { i++; next(); } }, "Next"));
          c.speak(q.zh); btn.remove();
        };
        inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); done ? (i++, next()) : check(); } });
        const btn = h("button", { class: "btn primary", type: "button", onclick: check }, "Check");
        box.replaceChildren(h("div", { class: "progress" }, h("span", null, t("Question {a} of {b}", { a: i + 1, b: qs.length })), h("span", null, t("{n} right", { n: right }))),
          h("div", { class: "note" }, "Say it in Chinese: type it."), h("div", { style: "font-size:1.2rem;font-weight:600", "data-noi18n": "" }, q.ans), inp, btn, out);
        setTimeout(() => inp.focus(), 50);
        return;
      }
      const opts = [q.ans].concat(pool.filter(x => x.ans !== q.ans).sort(() => Math.random() - 0.5).slice(0, 3).map(x => x.ans)).sort(() => Math.random() - 0.5);
      const grid = h("div", { class: "stack", style: "gap:6px" });
      opts.forEach(o => grid.append(h("button", { class: "btn", type: "button", style: "text-align:left", "data-noi18n": "", onclick: ev => {
        if (grid.dataset.done) return; grid.dataset.done = 1; const ok = o === q.ans; if (ok) right++;
        [...grid.children].forEach(b => { if (b.textContent === q.ans) b.style.borderColor = "var(--good)"; });
        if (!ok) ev.currentTarget.style.borderColor = "var(--bad)";
        setTimeout(() => { i++; next(); }, ok ? 600 : 1400);
      } }, o)));
      box.replaceChildren(h("div", { class: "progress" }, h("span", null, t("Question {a} of {b}", { a: i + 1, b: qs.length })), h("span", null, t("{n} right", { n: right }))),
        h("div", { class: "row", style: "align-items:center" }, h("span", { class: "zh", style: "font-size:1.5rem", "data-noi18n": "" }, q.zh), h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => c.speak(q.zh) }, "▶")),
        h("div", { class: "note" }, q.hear ? "Someone says this to you. What does it mean?" : "What does it mean?"), grid);
      if (q.hear) c.speak(q.zh);
    };
    next();
  }

  function home(el, c) {
    ctx = c; if (!loaded) { load().then(() => c.refreshHome && S.some(s => s.status !== "done") && c.refreshHome()); return false; }
    const s = S.find(x => x.status !== "done"); if (!s) return false; const h = c.h;
    el.append(h("a", { class: "card scrow", href: "#scene?q=" + s.id, style: "text-decoration:none;color:inherit" },
      h("div", { style: "min-width:0;flex:1" }, h("div", { class: "lbl" }, "Your scene"), h("b", { "data-noi18n": "" }, s.title), " ", h("span", { class: "zh muted", "data-noi18n": "" }, s.zh),
        h("div", { class: "note" }, t("{a} of {b} steps", { a: stepsDone(s), b: STEPS.length }))), dots(c, s), h("span", { class: "muted" }, "›")));
  }

  /* ---------- teacher tools ---------- */
  if (Mandapp.teacherTools) {
    Mandapp.teacherTools.register({ name: "get_scenes", status: "Looking at your scenes…", description: "The learner's scenes (small intensive courses for one real-life situation, e.g. a restaurant or a game of mahjong): title, status (active or done), which of the 4 steps are done, quiz score, whether they tried it for real, and the scene's words. Use it to suggest the next scene, ideally one that overlaps with finished ones. Link a scene as #scene?q=<id>.", input_schema: { type: "object", properties: {}, additionalProperties: false },
      run: async (i, c) => { ctx = ctx || c; await load(); return { scenes: S.map(s => ({ id: s.id, title: s.title, zh: s.zh, situation: s.situation, status: s.status, markedKnownWithoutSteps: s.knownMarked || null, created: s.created, done: s.doneDate || null, stepsDone: STEPS.filter(([k]) => s.steps[k]).map(([k]) => k), quizBest: s.quizBest, triedForReal: s.triedForReal || null, words: s.words.map(w => w.hanzi), link: "#scene?q=" + s.id })), ideasNotStarted: ideas().filter(x => !S.some(s => s.situation === x || s.situation === t(x))).slice(0, 12), learnerInterests: Mandapp.interests ? Mandapp.interests.summary() : "" }; } });
    Mandapp.teacherTools.register({ name: "create_scene", write: true, description: "Create a new scene for a real-life situation the learner wants to handle (builds a short course with words, phrases, customs and a dialogue; takes up to a minute). Requires approval.", input_schema: { type: "object", properties: { situation: { type: "string", description: "the situation in a short sentence, in English" } }, required: ["situation"], additionalProperties: false },
      describe: i => t("Create a new scene: {s}", { s: str(i.situation, 120) }),
      async apply(i, c) { ctx = ctx || c; const s = await create(str(i.situation, 200)); c.refreshHome && c.refreshHome(); return { result: { created: s.title, link: "#scene?q=" + s.id }, undo: { id: s.id } }; },
      async revert(u) { await load(); S = S.filter(s => s.id !== (u && u.id)); await save(); } });
  }

  Mandapp.modules.register({
    id: "scenes",
    tab: { label: "Scenes", icon: "场", order: 20 },
    views: [{ id: "scenes", title: "Scenes", render: listView }, { id: "scene", title: "Scene", tab: "scenes", render: sceneView }],
    home: { order: 1.5, render: home },
    activities: [{ type: "scene", label: "Scene steps", unit: "steps", href: "#scenes", perDay: () => 1, focus: ["speaking", "vocabulary"] },
      { type: "talk", label: "Talk in a scene", unit: "messages", href: "#scenes", perMin: 1, weight: 0.8, focus: ["speaking"] }],
    init(c) { ctx = c; load(); }
  });
  Mandapp.scenes = { list: async () => { await load(); return S; }, create, ideas, steps: STEPS.length, stepsDone };

  const css = document.createElement("style");
  css.textContent = ".scrow{display:flex;align-items:center;gap:10px;text-decoration:none;color:inherit}.scdots{display:inline-flex;gap:4px;flex:none}.scdots i{width:9px;height:9px;border-radius:50%;background:var(--sunk);border:1px solid var(--line)}.scdots i.d{background:var(--good);border-color:var(--good)}"
    + ".scstep summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px}.scstep summary::-webkit-details-marker{display:none}.scn{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--accent-soft);color:var(--accent);font:600 .8rem var(--mono);flex:none}.scn.d{background:var(--good);color:#fff}";
  document.head.append(css);

  I18N.add("zh", {
    "Marked as known": "已标为会了", "Not known (undo)": "还不会（撤销）", "No longer marked as known": "已取消“会了”标记", "Marked as known: {s}": "已标为会了：{s}", "I already handle this (mark as known)": "我已经能应付（标为会了）",
    "You marked this situation as one you already handle, without doing the steps. The words were not added to your word bank.": "你没有做这些步骤，直接把这个场景标为已经能应付。词语没有加入词库。",
    "Scenes": "场景", "Scene": "场景", "Your scene": "你的场景", "Scene steps": "场景步骤", "steps": "步",
    "Learn the words and phrases": "学词语和句子", "Know the customs": "了解习俗", "Listen and speak": "听和说", "Who you will meet": "你会遇到的人", "Check yourself": "自测",
    "Watch a football match with fans": "和球迷一起看球赛", "Talk about a game with colleagues": "和同事聊比赛", "Meet a new client": "见新客户", "Negotiate a price with a supplier": "和供应商谈价格",
    "Fix your phone at a repair shop": "去维修店修手机", "Set up WeChat Pay": "开通微信支付", "Go to a concert": "去听演唱会", "Buy tickets at the cinema": "在电影院买票", "Find a book in a bookshop": "在书店找书",
    "Rent an apartment": "租房子", "Join a gym": "办健身卡", "Go hiking with friends": "和朋友去爬山", "Take your pet to the vet": "带宠物去看兽医", "Visit a tea house": "去茶馆喝茶",
    "Celebrate Spring Festival with a family": "和一家人过春节", "Open a bank account": "开银行账户", "Ask a classmate for help with homework": "请同学帮忙做作业", "Chat at a party": "在聚会上聊天",
    "Order food in a restaurant": "在饭馆点菜", "Take a taxi": "打车", "Play a game of mahjong": "打一局麻将", "Shop at a market and bargain": "在市场买东西、讲价", "Check in at a hotel": "在酒店办入住", "Introduce yourself at a dinner": "在饭局上自我介绍", "See a doctor": "看医生", "Buy a train ticket": "买火车票", "Sing at KTV": "去KTV唱歌", "Ask for directions": "问路",
    "e.g. order food in a Sichuan restaurant with friends": "例如：和朋友在川菜馆点菜", "Write a situation first.": "请先写一个场景。", "Generating the scene… (up to a minute)": "正在生成场景…（最多一分钟）", "Build the scene": "生成场景",
    "Learn Chinese one real situation at a time. Each scene is a short, intensive course; when you finish it, go and try it for real. Scenes soon start to overlap.": "一次学会一个真实场景。每个场景都是一个短而密集的小课程；学完就去现实里试一试。场景之间很快就会有重叠。",
    "New scene: which situation do you want to handle?": "新场景：你想应付哪个场景？", "In progress": "进行中", "Situations you can handle ({n})": "你能应付的场景（{n}）", "Tried for real": "已实际试过", "Shares words:": "共同词语：", "{n} with {s}": "与{s}共 {n} 个", "{n} words": "{n} 个词",
    "Use your Chinese": "用你的中文", "Write and rewrite": "写作和重写", "Write, compare with a model, rewrite": "写、和范文比较、重写", "4/3/2 talk and retelling": "4/3/2 说话和复述", "Quick topic: words, a dialogue or a text for anything": "快速主题：任何话题的词语、对话或短文", "This scene was not found.": "找不到这个场景。", "You can handle this situation.": "你能应付这个场景了。",
    "Words ({n})": "词语（{n}）", "Phrases ({n})": "句子（{n}）", "You hear": "你会听到", "You say": "你说", "Add all to Review and Shadow": "全部加入复习和跟读", "Add any new ones again": "再加入新的", "Tap a word to hear it. The words become cards in Review; phrases and dialogue lines go to the shadow library.": "点词语可以听发音。词语会成为复习卡片；句子和对话会加入跟读素材库。",
    "Added {a} words to Review and {b} phrases to the shadow library": "已把 {a} 个词加入复习，{b} 个句子加入跟读素材库", "Got it": "明白了", "The other person": "对方", "Use local dialect": "使用当地方言", "This dialect is not Mandarin: good for the ear, not as a model to copy. Your own lines stay in standard Mandarin.": "这种方言不是普通话：适合练耳朵，不适合模仿。你自己的台词仍然是标准普通话。", "You": "你", "Say it, then check": "先说，再看", "▶ Play the dialogue": "▶ 播放对话", "Role-play: hide my lines": "角色扮演：隐藏我的台词",
    "In role-play your lines are hidden and the player pauses so you can say them.": "角色扮演时你的台词会被隐藏，播放会暂停让你说出来。", "Shadow {n} sentences with these words": "跟读 {n} 个含这些词的句子", "I practised the dialogue": "我练过这段对话了",
    "Ten quick questions on the words and phrases. 8 right completes the step.": "关于词语和句子的十道小题。答对 8 道即完成这一步。", "Best so far: {n}/10": "最好成绩：{n}/10", "Try again": "再试一次", "Start": "开始",
    "Now try it for real": "现在去现实里试试", "I tried it for real": "我已经实际试过了", "Tried for real on {d}": "{d} 已实际试过", "Finish the scene": "完成场景", "All steps are done. Can you handle this situation now?": "所有步骤都完成了。你现在能应付这个场景吗？", "Do the steps above first ({a} of {b} done).": "请先完成上面的步骤（已完成 {a}/{b}）。", "I can handle this": "我能应付了", "Scene done: {s}": "完成场景：{s}",
    "Read a text about it": "读一篇相关短文", "Delete": "删除", "Tap again to delete": "再点一次删除", "Not enough material for a quiz.": "内容不够出题。", "{a} of {b} right": "{b} 题答对 {a} 题", "Step done!": "这一步完成了！", "Review the words and try again.": "复习一下词语再试。",
    "Question {a} of {b}": "第 {a}/{b} 题", "{n} right": "答对 {n}", "Someone says this to you. What does it mean?": "有人对你这么说。是什么意思？", "What does it mean?": "是什么意思？", "{a} of {b} steps": "{a}/{b} 步",
    "Looking at your scenes…": "正在查看你的场景…",
    "Talk with someone from the scene": "和场景里的人聊天", "Characters or pinyin (tone numbers are fine)": "汉字或拼音（可以用数字标声调）", "Right!": "对了！", "Right sound; the usual characters are shown below.": "读音对了；下面是常用的写法。", "Right syllables. Add tones next time.": "音节对了。下次加上声调。", "Right syllables, but a tone is wrong.": "音节对了，但声调错了。", "Not quite.": "不太对。", "Say it in Chinese: type it.": "用中文说：打出来。", "Next": "下一题", "{n} done": "已完成 {n} 次", "Talk with {p}": "和{p}聊天", "Start the conversation": "开始对话",
    "Chat in Chinese with someone from this scene. You get a goal; they answer in character, and if your Chinese has a mistake you first get a hint so you can try again. At the end you get your mistakes corrected.": "用中文和这个场景里的人聊天。你会得到一个目标；对方按角色回答。如果你的中文有错误，先给你提示让你再试一次。最后会帮你改正错误。",
    "Translation": "翻译", "Write in Chinese…": "用中文写…", "Thinking…": "思考中…", "Your goal:": "你的目标：", "Goal reached": "目标达成", "Goal not reached yet": "目标还没达成", "Feedback": "反馈",
    "Corrections: {s}": "改正：{s}", "说 Shadow the corrected sentences": "说 跟读改正后的句子", "Finish and get feedback": "结束并获取反馈", "New conversation": "新对话", "Start over": "重新开始",
    "Setting up the conversation…": "正在准备对话…", "Generating the feedback…": "正在生成反馈…", "Send": "发送", "Create a new scene: {s}": "新建场景：{s}", "Read aloud": "朗读"
  });
})();
