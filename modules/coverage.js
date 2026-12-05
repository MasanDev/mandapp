/* Known-word coverage of a Chinese text: the share of its running words the learner already knows.
   Research on reading and listening (Laufer & Ravenhorst-Kalovski 2010; van Zeeland & Schmitt 2013) puts comfortable
   understanding at about 98 % known words for reading and about 95 % for listening. These are thresholds from learners
   of English, so for Mandarin they are rough guides.

   Known = a word in the word bank that has been reviewed at least once (or marked as known), or an HSK word up to the
   learner's level or one below (setting "HSK words that count as known", knownTop()), a single character found in two or more known words, a number,
   a common function character, or a compound made only of known words (你们, 一个).
   Mandapp.coverage.of(zh)              → { pct, total, known, unknown: [word], ready }   (ready = false until the dictionary is loaded)
   Mandapp.coverage.block(zh, target)   → an element: "Known words: 93 % (aim 98 %)" and the unknown words with glosses
   Mandapp.coverage.avoidLine(list)     → a prompt sentence asking Claude to avoid / replace these words

   Listening (Listen first): every sentence the learner gets must have MORE than 90 % known words (FLOOR, Mattias' rule;
   also where Bonk 2000 and van Zeeland & Schmitt 2013 found listening comprehension starts to hold up). On top of that the
   session as a whole aims at a share set by the Listen difficulty: Easy 98 % (Stæhr 2009), Medium 95 % (van Zeeland &
   Schmitt 2013, the default), Hard 90 %.
   Mandapp.coverage.listenTarget()      → 0.98 | 0.95 | 0.90
   Mandapp.coverage.listenOk(zh)        → true if the sentence is above the floor (true while the dictionary is not loaded)
   Mandapp.coverage.pickSession(list, n, target, zhOf) → up to n entries, each above the floor, whose combined share of known
                                           words is at least target; prefers sentences with one new word over fully known ones
                                           as long as the target holds (a little new language, i+1). */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const HAN = /[㐀-鿿]/;
  const FUNC = new Set("的了是在我你他她它们不也都很就和吗呢吧啊着过一个这那有没但".split(""));
  let ctx = null, kCache = null, kAt = 0;
  // Which HSK words count as known without being in the word bank (Mattias' choice, a setting under 我):
  // "level" = all HSK words up to the learner's level (HSK 4 → HSK 1–4), "below" = up to one level below (HSK 1–3,
  // for when you are still training on your level). The level is Mandapp.level.get().band (placement test or profile).
  const HKEY = "mandapp-known-hsk";
  const hskMode = () => { try { return localStorage.getItem(HKEY) === "below" ? "below" : "level"; } catch { return "level"; } };
  const setHskMode = v => { try { localStorage.setItem(HKEY, v === "below" ? "below" : "level"); } catch { } kCache = null; };
  function knownTop() { let band = 4; try { band = Mandapp.level.get().band; } catch { } return Math.max(0, Math.min(7, band - (hskMode() === "below" ? 1 : 0))); }
  const upTo = n => n >= 7 ? "9" : String(n);   // band 7 = HSK 7–9
  // a sentence for Claude prompts
  const promptLine = () => { const n = knownTop(); return n >= 1 ? `Treat every HSK 1${n > 1 ? "–" + upTo(n) : ""} word (new HSK 3.0 lists, 2025 syllabus) as known to the learner, as well as the words in their word bank` : ""; };
  function settings() {
    const h = ctx.h; const n = () => knownTop();
    const sel = h("select", { id: "sKnownHsk" }, h("option", { value: "level" }, t("Up to my level")), h("option", { value: "below" }, t("Up to one level below mine")));
    const note = h("div", { class: "note" });
    const draw = () => { const k = n(); note.textContent = (k >= 1 ? t("Now: HSK 1–{n} words count as known, plus your word bank.", { n: upTo(k) }) : t("Now: only your word bank counts as known.")) + " " + t("Used for known-word coverage, which sentences you hear in Listen first, and what Claude writes for you."); };
    sel.value = hskMode(); sel.onchange = () => { setHskMode(sel.value); draw(); ctx.toast(t("Saved")); }; draw();
    return h("div", { class: "stack", style: "gap:4px" }, h("label", { class: "lbl", for: "sKnownHsk" }, t("HSK words that count as known")), sel, note);
  }
  // cached for a few seconds: measuring a whole sentence bank calls this thousands of times
  function knownSet() {
    if (kCache && Date.now() - kAt < 4000) return kCache;
    const set = new Set();
    for (const w of ctx.words()) if (!w.suspended && (w.known || (w.card && w.card.state && w.card.state !== 0) || (w.card && w.card.reps > 0))) set.add(w.hanzi);
    const top = knownTop();
    // hsk.json lists a few paired connectives as one entry ("因为……所以……"); each half counts as a word of that band
    const H = ctx.hsk(); for (const k in H) if (H[k] <= top) { if (k.includes("…")) k.split(/…+/).forEach(x => x && set.add(x)); else set.add(k); }
    // the HSK list has few single characters (天, 后, 前, 事); one that occurs in at least two known words counts as known
    const seen = new Map();
    for (const w of set) if (w.length > 1) for (const c of new Set(w)) seen.set(c, (seen.get(c) || 0) + 1);
    for (const [c, n] of seen) if (n >= 2 && HAN.test(c)) set.add(c);
    kCache = set; kAt = Date.now();
    return set;
  }
  const NUM = /^[一二三四五六七八九十百千万两零几]+$/;
  // a word is known if it is in the set, a common function character, a number, or made only of known words
  // (你们 = 你 + 们, 一个 = 一 + 个, 不是 = 不 + 是): the segmenter keeps such compounds whole, the HSK list does not have them
  function knownWord(w, K) {
    if (K.has(w) || (w.length === 1 && FUNC.has(w)) || NUM.test(w) || (Mandapp.level && Mandapp.level.isName && Mandapp.level.isName(w))) return true;
    if (w.length < 2 || w.length > 6) return false;
    const ok = [true];
    for (let i = 1; i <= w.length; i++) { ok[i] = false; for (let j = 0; j < i && !ok[i]; j++) if (ok[j] && (i - j < w.length)) { const x = w.slice(j, i); ok[i] = K.has(x) || (x.length === 1 && FUNC.has(x)) || NUM.test(x); } }
    return ok[w.length];
  }
  function of(zh, extra) {
    const res = { pct: 1, total: 0, known: 0, unknown: [], ready: typeof DICT !== "undefined" && DICT.ready };
    if (!ctx || !zh) return res;
    let K = knownSet(); if (extra && extra.length) { K = new Set(K); for (const w of extra) K.add(w); } const unk = new Map();
    for (const p of ctx.segment(String(zh))) {
      if (!p.w || !HAN.test(p.t)) continue;
      res.total++;
      const ok = knownWord(p.t, K);
      if (ok) res.known++; else unk.set(p.t, (unk.get(p.t) || 0) + 1);
    }
    res.pct = res.total ? res.known / res.total : 1; res.unknown = [...unk.keys()];
    return res;
  }
  function block(zh, target, extra) {
    const h = ctx.h; const c = of(zh, extra); const aim = target || 0.98;
    const pct = Math.round(c.pct * 100);
    const cls = c.pct >= aim ? "ok" : c.pct >= aim - 0.05 ? "warn" : "bad";
    const box = h("div", { class: "ctx stack covbox", style: "gap:6px" });
    box.append(h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" },
      h("b", { class: cls }, t("Known words: {p} %", { p: pct })),
      h("span", { class: "note" }, t(aim >= 0.97 ? "aim about {a} % for reading" : "aim about {a} % for listening", { a: Math.round(aim * 100) }))));
    if (c.unknown.length) {
      const list = h("div", { class: "stack", style: "gap:2px" });
      for (const w of c.unknown.slice(0, 20)) {
        const e = ctx.bestEntry ? ctx.bestEntry(w) : null;
        list.append(h("div", { class: "small" }, Ruby.text(w, e ? e.p : ""), " ", h("span", { "data-noi18n": "" }, e ? ctx.cleanDefs(e.e) : t("not in the dictionary"))));
      }
      box.append(h("div", { class: "lbl" }, t("Words you may not know ({n})", { n: c.unknown.length })), list);
    }
    return box;
  }
  const avoidLine = list => list && list.length ? " Replace or avoid these words, which the learner does not know: " + list.slice(0, 30).join("、") + "." : "";

  const FLOOR = 0.9;
  function listenTarget() {
    let d = "medium"; try { d = Mandapp.difficulty.get("listen"); } catch { }
    return d === "easy" ? 0.98 : d === "hard" ? 0.9 : 0.95;
  }
  function listenOk(zh) { const c = of(zh); return !c.ready || !c.total || c.pct > FLOOR; }
  function pickSession(list, n, target, zhOf) {
    zhOf = zhOf || (x => x.zh); target = target || listenTarget();
    const rows = list.map(x => ({ x, c: of(zhOf(x)) })).filter(r => !r.c.ready || !r.c.total || r.c.pct > FLOOR);
    // fill up to n, taking a sentence with new words whenever the combined share stays at or above the target, and a
    // fully known sentence otherwise (both lists keep the given order)
    const A = rows.filter(r => !r.c.unknown.length), B = rows.filter(r => r.c.unknown.length);
    const out = []; let K = 0, T = 0, ia = 0;
    while (out.length < n) {
      const bi = B.findIndex(r => (K + r.c.known) / (T + r.c.total) >= target);
      const r = bi >= 0 ? B.splice(bi, 1)[0] : ia < A.length ? A[ia++] : null;
      if (!r) break;
      out.push(r); K += r.c.known; T += r.c.total;
    }
    out.share = T ? K / T : 1;
    return Object.assign(out.map(r => r.x), { share: out.share });
  }

  Mandapp.coverage = { of, block, avoidLine, FLOOR, knownTop, hskMode, setHskMode, promptLine, settings, listenTarget, listenOk, pickSession, invalidate: () => { kCache = null; } };
  Mandapp.modules.register({ id: "coverage", init(c) { ctx = c; } });
  I18N.add("zh", {
    "Known words: {p} %": "认识的词：{p}%", "aim about {a} % for reading": "阅读目标约 {a}%", "aim about {a} % for listening": "听力目标约 {a}%",
    "Words you may not know ({n})": "你可能不认识的词（{n}）",
    "HSK words that count as known": "算作认识的 HSK 词", "Up to my level": "到我的级别为止", "Up to one level below mine": "到比我低一级为止",
    "Now: HSK 1–{n} words count as known, plus your word bank.": "现在：HSK 1–{n} 的词算作认识，再加上你的词库。", "Now: only your word bank counts as known.": "现在：只有你的词库算作认识。",
    "Used for known-word coverage, which sentences you hear in Listen first, and what Claude writes for you.": "用于认识词比例、先听后读里给你哪些句子，以及 Claude 为你写的内容。", "not in the dictionary": "词典里没有"
  });
})();
