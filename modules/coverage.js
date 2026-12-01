/* Known-word coverage of a Chinese text: the share of its running words the learner already knows.
   Research on reading and listening (Laufer & Ravenhorst-Kalovski 2010; van Zeeland & Schmitt 2013) puts comfortable
   understanding at about 98 % known words for reading and about 95 % for listening. These are thresholds from learners
   of English, so for Mandarin they are rough guides.

   Known = a word in the word bank that has been reviewed at least once (or marked as known), or an HSK word at least
   two bands below the learner's level (assumed known), or a number or a single common function character.
   Mandapp.coverage.of(zh)              → { pct, total, known, unknown: [word], ready }   (ready = false until the dictionary is loaded)
   Mandapp.coverage.block(zh, target)   → an element: "Known words: 93 % (aim 98 %)" and the unknown words with glosses
   Mandapp.coverage.avoidLine(list)     → a prompt sentence asking Claude to avoid / replace these words */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const HAN = /[㐀-鿿]/;
  const FUNC = new Set("的了是在我你他她它们不也都很就和吗呢吧啊着过一个这那有没".split(""));
  let ctx = null;
  function knownSet() {
    const set = new Set();
    for (const w of ctx.words()) if (!w.suspended && (w.known || (w.card && w.card.state && w.card.state !== 0) || (w.card && w.card.reps > 0))) set.add(w.hanzi);
    let band = 4; try { band = Mandapp.level.get().band; } catch { }
    const H = ctx.hsk(); for (const k in H) if (H[k] <= band - 2) set.add(k);
    return set;
  }
  function of(zh, extra) {
    const res = { pct: 1, total: 0, known: 0, unknown: [], ready: typeof DICT !== "undefined" && DICT.ready };
    if (!ctx || !zh) return res;
    const K = knownSet(); for (const w of extra || []) K.add(w); const unk = new Map();
    for (const p of ctx.segment(String(zh))) {
      if (!p.w || !HAN.test(p.t)) continue;
      res.total++;
      const ok = K.has(p.t) || (p.t.length === 1 && FUNC.has(p.t)) || /^[一二三四五六七八九十百千万两零几]+$/.test(p.t);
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
        list.append(h("div", { class: "small" }, h("span", { class: "zh", lang: "zh-CN", "data-noi18n": "" }, w), " ", e ? h("span", { class: "mono note" }, ctx.pinyinText(e.p)) : null, " ", h("span", { "data-noi18n": "" }, e ? ctx.cleanDefs(e.e) : t("not in the dictionary"))));
      }
      box.append(h("div", { class: "lbl" }, t("Words you may not know ({n})", { n: c.unknown.length })), list);
    }
    return box;
  }
  const avoidLine = list => list && list.length ? " Replace or avoid these words, which the learner does not know: " + list.slice(0, 30).join("、") + "." : "";

  Mandapp.coverage = { of, block, avoidLine };
  Mandapp.modules.register({ id: "coverage", init(c) { ctx = c; } });
  I18N.add("zh", {
    "Known words: {p} %": "认识的词：{p}%", "aim about {a} % for reading": "阅读目标约 {a}%", "aim about {a} % for listening": "听力目标约 {a}%",
    "Words you may not know ({n})": "你可能不认识的词（{n}）", "not in the dictionary": "词典里没有"
  });
})();
