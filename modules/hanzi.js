/* Character parts: tap a word and see what each character is built from.
   Most characters (about 80 %) combine a meaning part (radical) with a sound part. Learners who are taught to see these
   parts remember characters better and can guess the meaning or sound of new ones (Taft & Chung 1999; Shen 2005).
   Data: Make Me a Hanzi (dictionary.txt, LGPL; graphics from Arphic, Arphic Public License), cut down to hanzi-parts.json
   for about 3,000 characters: [decomposition, radical, type (i ideographic / p pictographic or pictophonetic), meaning part,
   sound part, hint, definition, pinyin].
   ✍ Write: Hanzi Writer (MIT, vendor/hanzi-writer-3.7.2.min.js) shows the stroke order and lets you trace the character.
   Its stroke data loads from the jsdelivr CDN when first used. Writing by hand is optional: typing pinyin is the skill
   most adult learners need (Guan et al. 2011 found handwriting helps reading, so it is offered, not required).
   Mandapp.hanzi.block(word) → a <details> element, or null when no character is known. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  let ctx = null, DATA = null, loading = null, hwLoading = null;
  const load = () => loading || (loading = fetch("hanzi-parts.json").then(r => r.ok ? r.json() : {}).catch(() => ({})).then(d => (DATA = d)));
  const loadHW = () => hwLoading || (hwLoading = new Promise((res, rej) => { if (window.HanziWriter) return res(); const s = document.createElement("script"); s.src = "vendor/hanzi-writer-3.7.2.min.js"; s.onload = res; s.onerror = () => { hwLoading = null; rej(); }; document.head.append(s); }));
  const HAN = /[㐀-鿿]/;
  const strip = s => String(s || "").replace(/ /g, " ");
  function gloss(ch) {
    const d = DATA && DATA[ch]; if (d) return d[7] ? d[7] + " " + strip(d[6]).split(/[;,]/)[0] : strip(d[6]).split(/[;,]/)[0];
    const e = ctx.bestEntry && ctx.bestEntry(ch); return e ? ctx.pinyinText(e.p) + " " + ctx.cleanDefs(e.e).split(/[;,/]/)[0] : "";
  }
  function partChip(h, ch, role) {
    if (!ch || !HAN.test(ch)) return null;
    return h("span", { class: "hzpart" + (role ? " " + role : "") }, h("span", { class: "zh", lang: "zh-CN", "data-noi18n": "" }, ch), h("span", { class: "small", "data-noi18n": "" }, gloss(ch)), role ? h("span", { class: "hzrole" }, role === "mean" ? t("meaning") : t("sound")) : null);
  }
  function charRow(h, ch) {
    const d = DATA[ch]; if (!d) return null;
    const [dec, rad, type, sem, pho, hint, def, py] = d;
    const parts = [...String(dec)].filter(x => HAN.test(x) && x !== ch);
    const phon = type === "p" && pho;
    let kind = type === "i" ? t("Picture of an idea: the parts together give the meaning.") : phon ? t("Meaning part + sound part.") : type === "p" ? t("Started as a picture.") : "";
    const chips = phon ? [partChip(h, sem, "mean"), partChip(h, pho, "sound")] : parts.map(x => partChip(h, x, x === rad ? "mean" : ""));
    let soundNote = null;
    if (phon && DATA[pho] && DATA[pho][7] && py) {
      const a = DATA[pho][7].normalize("NFD").replace(/[̀-ͯ]/g, ""), b = py.normalize("NFD").replace(/[̀-ͯ]/g, "");
      soundNote = h("div", { class: "note" }, a === b ? t("The sound part {p} sounds the same (tone aside).", { p: pho + " " + DATA[pho][7] }) : a.slice(-2) === b.slice(-2) ? t("The sound part {p} rhymes.", { p: pho + " " + DATA[pho][7] }) : t("The sound part {p} only hints at the sound; it changed over time.", { p: pho + " " + DATA[pho][7] }));
    }
    const writeBox = h("div", { class: "hzwrite", hidden: true });
    const wbtn = h("button", { class: "chip", type: "button", onclick: () => openWriter(h, ch, writeBox, wbtn) }, "✍ " + t("Write"));
    return h("div", { class: "hzrow stack", style: "gap:4px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:center" },
        h("div", null, h("span", { class: "hw", lang: "zh-CN", "data-noi18n": "" }, ch), " ", h("span", { class: "mono note", "data-noi18n": "" }, py || ""), " ", h("span", { class: "small", "data-noi18n": "" }, strip(def))), wbtn),
      kind ? h("div", { class: "note" }, kind) : null,
      chips.filter(Boolean).length ? h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, chips.filter(Boolean)) : null,
      soundNote,
      hint && (!phon || strip(hint).trim().includes(" ")) ? h("div", { class: "small", "data-noi18n": "" }, "💡 " + strip(hint)) : null,
      writeBox);
  }
  async function openWriter(h, ch, box, btn) {
    if (!box.hidden) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false; box.replaceChildren(h("div", { class: "note" }, t("Loading strokes…")));
    try { await loadHW(); } catch { box.replaceChildren(h("div", { class: "note" }, t("Could not load the writing tool."))); return; }
    const target = h("div", { class: "hzpad" }); const msg = h("div", { class: "note center" }, "");
    const dark = matchMedia("(prefers-color-scheme: dark)").matches && document.documentElement.dataset.theme !== "light" || document.documentElement.dataset.theme === "dark";
    let w = null;
    const make = () => { target.replaceChildren(); w = HanziWriter.create(target, ch, { width: 220, height: 220, padding: 10, showOutline: true, strokeAnimationSpeed: 1.2, delayBetweenStrokes: 250, strokeColor: dark ? "#e8e6e1" : "#222", outlineColor: dark ? "#444" : "#ddd", radicalColor: "#c0392b", drawingColor: dark ? "#6fa8ff" : "#2563eb", onLoadCharDataError: () => { msg.textContent = t("No stroke data for this character."); } }); };
    make();
    box.replaceChildren(target, h("div", { class: "row", style: "justify-content:center;gap:6px" },
      h("button", { class: "chip", type: "button", onclick: () => { make(); w.animateCharacter(); msg.textContent = t("Red = the meaning part."); } }, "▶ " + t("Stroke order")),
      h("button", { class: "chip", type: "button", onclick: () => { make(); msg.textContent = t("Trace each stroke in order. After 3 misses the stroke is shown."); w.quiz({ showHintAfterMisses: 3, onComplete: s => { msg.textContent = t("Done: {n} mistakes.", { n: s.totalMistakes }); Mandapp.activity.record("hanzi"); } }); } }, "✍ " + t("Trace")),
      h("button", { class: "chip", type: "button", onclick: () => { make(); w.hideOutline(); msg.textContent = t("From memory: no outline."); w.quiz({ showHintAfterMisses: 2, onComplete: s => { msg.textContent = t("Done: {n} mistakes.", { n: s.totalMistakes }); Mandapp.activity.record("hanzi"); } }); } }, t("From memory"))), msg);
  }
  /* Write a whole word from memory, character by character (Review › English → Chinese, optional, off by default).
     No outline; a stroke is shown after 3 misses or when you tap Hint. Calls o.onDone({chars, mistakes, hinted}) when the
     last character is written, o.onFail() when the tool or a character's stroke data cannot load (the card falls back to typing). */
  const isDark = () => document.documentElement.dataset.theme === "dark" || (matchMedia("(prefers-color-scheme: dark)").matches && document.documentElement.dataset.theme !== "light");
  async function quizWord(word, host, o = {}) {
    const h = ctx.h; const chars = [...String(word || "")].filter(c => HAN.test(c));
    let cancelled = false; const ctl = { cancel() { cancelled = true; } };
    if (!chars.length) { o.onFail && o.onFail(); return ctl; }
    host.replaceChildren(h("div", { class: "note center" }, t("Loading strokes…")));
    try { await loadHW(); } catch { if (!cancelled) o.onFail && o.onFail(); return ctl; }
    if (cancelled) return ctl;
    const dk = isDark();
    const done = h("div", { class: "hzdone", lang: "zh-CN", "data-noi18n": "" }, chars.map(() => h("span", { class: "hzslot" }, "＿")));
    const pad = h("div", { class: "hzpad" }); const msg = h("div", { class: "note center" });
    let writer = null, stroke = 0, hinted = null;
    const hintBtn = h("button", { class: "chip", type: "button", onclick: () => { if (!writer) return; hinted.add(stroke); writer.highlightStroke(stroke); } }, "💡 " + t("Hint"));
    host.replaceChildren(done, pad, h("div", { class: "row", style: "justify-content:center;gap:6px" }, hintBtn), msg);
    const res = { chars: chars.length, mistakes: 0, hinted: 0 };
    let i = 0;
    const next = () => {
      if (cancelled || !pad.isConnected) return;
      if (i >= chars.length) { Mandapp.activity.record("hanzi", chars.length); o.onDone && o.onDone(res); return; }
      const ch = chars[i]; pad.replaceChildren(); stroke = 0; hinted = new Set();
      [...done.children].forEach((el, k) => el.classList.toggle("now", k === i));
      msg.textContent = chars.length > 1 ? t("Character {i} of {n}", { i: i + 1, n: chars.length }) : t("Write the character from memory.");
      writer = HanziWriter.create(pad, ch, { width: 220, height: 220, padding: 10, showOutline: false, showCharacter: false, strokeColor: dk ? "#e8e6e1" : "#222", outlineColor: dk ? "#444" : "#ddd", highlightColor: "#c0392b", drawingColor: dk ? "#6fa8ff" : "#2563eb",
        onLoadCharDataError: () => { if (!cancelled) { cancelled = true; o.onFail && o.onFail(); } } });
      writer.quiz({ showHintAfterMisses: 3,
        onCorrectStroke: s => { stroke = s.strokeNum + 1; },
        onMistake: s => { if (s.mistakesOnStroke >= 3) hinted.add(s.strokeNum); },
        onComplete: s => { res.mistakes += s.totalMistakes; res.hinted += hinted.size; done.children[i].textContent = ch; done.children[i].classList.remove("now"); i++; setTimeout(next, 500); } });
    };
    next();
    return ctl;
  }
  function block(word) {
    if (!ctx || !word) return null;
    const chars = [...new Set([...String(word)].filter(c => HAN.test(c)))].slice(0, 6); if (!chars.length) return null;
    const h = ctx.h; const body = h("div", { class: "stack", style: "gap:10px" });
    const det = h("details", { class: "ctx hzbox" }, h("summary", null, t("Character parts"), " ", Mandapp.info ? Mandapp.info.button("hanzi") : null), body);
    const fill = () => { body.replaceChildren(...chars.map(c => charRow(h, c) || h("div", { class: "note" }, h("span", { class: "zh", "data-noi18n": "" }, c), " · " + t("no data for this character")))); };
    det.addEventListener("toggle", () => { if (!det.open) return; if (DATA) fill(); else { body.replaceChildren(h("div", { class: "note" }, t("Loading…"))); load().then(fill); } });
    return det;
  }
  // #hanzi (Practice › Read & write): type a word, or pick one you are learning, and open its parts and ✍ Write
  function view(el) {
    const h = ctx.h; el.classList.add("stack");
    const out = h("div", { class: "stack" });
    const show = word => { const b = block(word); out.replaceChildren(b || h("div", { class: "note" }, t("Type Chinese characters."))); if (b) b.open = true; };
    const inp = h("input", { type: "search", id: "hzQ", placeholder: t("Characters, e.g. 银行"), autocomplete: "off", style: "flex:1;min-width:0" });
    inp.addEventListener("keydown", e => { if (e.key === "Enter") show(inp.value.trim()); });
    const ws = ctx.words().filter(w => !w.suspended && w.card && (w.card.state === 1 || w.card.state === 3 || w.card.state === 0) && HAN.test(w.hanzi || "")).slice(0, 24);
    el.replaceChildren(
      h("div", { class: "card stack" }, h("div", { class: "row" }, inp, h("button", { class: "btn primary", type: "button", onclick: () => show(inp.value.trim()) }, t("Show"))),
        ws.length ? h("div", { class: "lbl" }, t("Words you are learning")) : null,
        ws.length ? h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, ws.map(w => h("button", { class: "chip zh", type: "button", "data-noi18n": "", onclick: () => { inp.value = w.hanzi; show(w.hanzi); } }, w.hanzi))) : null),
      out);
  }
  Mandapp.hanzi = { block, load, quizWord, data: () => DATA };
  Mandapp.modules.register({ id: "hanzi", views: [{ id: "hanzi", title: "Characters", tab: "listen", render: view }], activities: [{ type: "hanzi", label: "Character writing", unit: "characters", weight: 0.3, focus: ["reading"] }], init(c) { ctx = c; } });
  const css = document.createElement("style");
  css.textContent = ".hzbox summary{cursor:pointer;font-weight:600}.hzrow{border-top:1px solid var(--line);padding-top:8px}.hzrow:first-child{border-top:0;padding-top:0}.hzpart{display:inline-flex;gap:6px;align-items:baseline;background:var(--sunk);border-radius:8px;padding:3px 8px}.hzpart .zh{font-size:1.2rem}.hzpart.mean{box-shadow:inset 3px 0 0 #c0392b}.hzpart.sound{box-shadow:inset 3px 0 0 #2563eb}.hzrole{font-size:.7rem;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}.hzpad{width:220px;height:220px;margin:6px auto;background:var(--sunk);border-radius:12px;touch-action:none}.hzdone{display:flex;justify-content:center;gap:4px;font-family:var(--han);font-size:1.6rem;min-height:2rem}.hzslot{color:var(--muted);padding:0 2px;border-bottom:2px solid transparent}.hzslot.now{border-bottom-color:var(--accent)}";
  document.head.append(css);
  I18N.add("zh", {
    "Character parts": "汉字部件", "Characters": "汉字", "Characters, e.g. 银行": "汉字，例如 银行", "Show": "显示", "Words you are learning": "正在学的词", "Type Chinese characters.": "请输入汉字。", "meaning": "意", "sound": "音", "Write": "写",
    "Picture of an idea: the parts together give the meaning.": "会意字：几个部件合起来表示意思。", "Meaning part + sound part.": "形声字：形旁 + 声旁。", "Started as a picture.": "象形字：从图画来的。",
    "The sound part {p} sounds the same (tone aside).": "声旁 {p} 读音相同（不算声调）。", "The sound part {p} rhymes.": "声旁 {p} 押韵。", "The sound part {p} only hints at the sound; it changed over time.": "声旁 {p} 只提示读音；读音随时间变了。",
    "Loading strokes…": "正在加载笔画…", "Could not load the writing tool.": "无法加载书写工具。", "No stroke data for this character.": "这个字没有笔画数据。", "Red = the meaning part.": "红色 = 形旁。",
    "Stroke order": "笔顺", "Trace": "描写", "Trace each stroke in order. After 3 misses the stroke is shown.": "按顺序描每一笔。错 3 次会显示这一笔。", "Done: {n} mistakes.": "完成：{n} 处错误。",
    "From memory": "默写", "From memory: no outline.": "默写：没有轮廓。", "no data for this character": "这个字没有数据", "Loading…": "加载中…", "Character writing": "写汉字", "Hint": "提示", "Character {i} of {n}": "第 {i} 个字，共 {n} 个", "Write the character from memory.": "凭记忆写出这个字。"
  });
})();
