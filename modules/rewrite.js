/* Write → compare → rewrite (#write). Output-noticing cycle (Hanaoka 2007): the learner writes a few sentences on a task,
   then sees a model text on the same task at their level, picks up to 3 expressions they want to use, rewrites their own
   text without looking at the model, and gets feedback on the rewrite (mistakes corrected, which picked expressions they
   used). Needs an API key. Sessions are kept in kv "write-v1" (latest 30). */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "write-v1";
  const IDEAS = ["What you did yesterday", "Your plans for the weekend", "A message to a Chinese friend about meeting up", "Describe where you live", "A meal you like and how to make it", "Something that annoyed you this week"];
  let ctx = null, W = null, cur = null;
  const load = async () => { if (!W) { try { W = (await ctx.kv.get(KEY)) || []; } catch { W = []; } } return W; };
  const save = () => ctx.kv.set(KEY, W.slice(0, 30)).catch(() => { });
  const lvl = () => Mandapp.difficulty ? Mandapp.difficulty.prompt("topic") : "";
  const str = (x, n) => String(x == null ? "" : x).slice(0, n || 400);

  async function render(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const q = new URLSearchParams(qs || "").get("q");
    if (!cur && q) cur = { task: q, step: "write" };
    const redraw = () => render(el, qs, c);
    if (!c.hasClaude()) { el.replaceChildren(h("div", { class: "card note" }, c.sampleMsg({ code: "no_key" }))); return; }
    if (!cur) {
      const sc = Mandapp.scenes ? (await Mandapp.scenes.list()).filter(s => s.status !== "done").slice(0, 2) : [];
      const input = h("textarea", { rows: 2, placeholder: t("What will you write about?"), "data-noi18n": "" });
      el.replaceChildren(...[
        h("div", { class: "note" }, "Write a few sentences, compare them with a model text, pick expressions to steal, then rewrite your text without looking. Comparing your own attempt with a model makes you notice what you were missing."),
        h("div", { class: "card stack" }, h("label", { class: "lbl" }, "Your task"), input,
          h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, sc.map(s => h("button", { class: "chip", type: "button", "data-noi18n": "", onclick: () => { input.value = t("A message in this situation: {s}", { s: s.title }); } }, s.title)), IDEAS.map(x => h("button", { class: "chip", type: "button", onclick: () => { input.value = t(x); } }, x))),
          h("button", { class: "btn primary", type: "button", onclick: () => { const v = input.value.trim(); if (!v) { c.toast(t("Write a task first")); return; } cur = { task: v.slice(0, 200), step: "write" }; redraw(); } }, "Start writing")),
        W.length ? h("div", { class: "lbl" }, t("Earlier ({n})", { n: W.length })) : null,
        ...W.slice(0, 8).map(x => h("div", { class: "card", style: "padding:10px 12px" }, h("b", { "data-noi18n": "" }, x.task), h("div", { class: "note" }, x.date + " · " + t("{a} of {b} expressions used", { a: (x.used || []).length, b: (x.picked || []).length })), h("div", { class: "zh small", lang: "zh-CN", "data-noi18n": "" }, x.rewrite || x.draft)))
      ].filter(Boolean));
      return;
    }
    const head = h("div", { class: "card stack", style: "gap:4px" }, h("div", { class: "lbl" }, "Your task"), h("b", { "data-noi18n": "" }, cur.task),
      h("div", { class: "row", style: "gap:4px;flex-wrap:wrap;align-items:center" }, ["write", "compare", "rewrite", "done"].map((k, i) => h("span", { class: "chip" + (k === cur.step ? " on" : "") }, (i + 1) + " " + t({ write: "Write", compare: "Compare", rewrite: "Rewrite", done: "Feedback" }[k])))));
    const note = h("div", { class: "note" });
    if (cur.step === "write") {
      const ta = h("textarea", { rows: 6, lang: "zh-CN", placeholder: t("Write 3–6 sentences in Chinese. Guess words you are unsure of."), style: "font-size:1.1rem" }); ta.value = cur.draft || "";
      const go = async ev => {
        const v = ta.value.trim(); if ([...v].filter(ch => /[㐀-鿿]/.test(ch)).length < 8) { note.textContent = t("Write at least a couple of sentences in Chinese."); return; }
        cur.draft = v.slice(0, 1200); const b = ev.currentTarget; b.disabled = true; note.textContent = t("Claude is writing a model text…");
        try {
          const j = await c.claude(`A Mandarin learner wrote a short text for this task: «${cur.task}». ${c.profileSummary()}.
Their text: «${cur.draft}»
1) Write a model text for the same task that a native speaker would write for a learner at this level: about the same length and content as theirs, natural, using a few useful expressions they did not use. ${lvl()}
2) List 5 expressions (words, collocations or sentence patterns) from your model that would most improve their text, each with pinyin (tone marks), English meaning and a one-line reason in ${c.explainIn()}.
3) Corrections of their text: for each sentence with a real mistake, the original and a corrected version (change as little as possible).
Answer only with JSON: {"model":"...","modelSv":"English translation","forms":[{"zh":"...","pinyin":"...","en":"...","why":"..."}],"fixes":[{"orig":"...","fixed":"..."}]}`, { modelTier: "default" });
          if (!j || !j.model) throw { code: "invalid_json" };
          Object.assign(cur, { model: str(j.model, 1500), modelSv: str(j.modelSv, 2000), forms: (Array.isArray(j.forms) ? j.forms : []).filter(f => f && f.zh).slice(0, 6).map(f => ({ zh: str(f.zh, 40), pinyin: str(f.pinyin, 80), en: str(f.en, 120), why: str(f.why, 200) })), fixes: (Array.isArray(j.fixes) ? j.fixes : []).filter(f => f && f.fixed).slice(0, 10).map(f => ({ orig: str(f.orig, 200), fixed: str(f.fixed, 200) })), picked: [], step: "compare" });
          Mandapp.activity.record("write"); redraw();
        } catch (e) { note.textContent = c.sampleMsg(e); b.disabled = false; }
      };
      el.replaceChildren(head, h("div", { class: "card stack" }, ta, h("button", { class: "btn primary", type: "button", onclick: go }, "Compare with a model"), note), h("button", { class: "btn ghost", type: "button", onclick: () => { cur = null; redraw(); } }, "‹ " + t("Back")));
      return;
    }
    if (cur.step === "compare") {
      const pick = (i, on) => { cur.picked = cur.picked.filter(x => x !== i); if (on) cur.picked.push(i); if (cur.picked.length > 3) cur.picked.shift(); redraw(); };
      el.replaceChildren(...[head,
        h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "lbl" }, "Your text"), h("div", { class: "zh", lang: "zh-CN", "data-noi18n": "", style: "white-space:pre-wrap" }, cur.draft)),
        h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "row", style: "justify-content:space-between" }, h("div", { class: "lbl" }, "Model text"), h("button", { class: "chip", type: "button", onclick: () => c.speak(cur.model) }, "▶")), h("div", { style: "font-size:1.1rem;line-height:1.9" }, c.zhText(cur.model)), h("details", null, h("summary", { class: "small" }, "Translation"), h("div", { class: "small", "data-noi18n": "" }, cur.modelSv))),
        h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "lbl" }, t("Pick up to 3 expressions to use in your rewrite ({n} picked)", { n: cur.picked.length })),
          ...cur.forms.map((f, i) => { const on = cur.picked.includes(i); return h("button", { type: "button", class: "item", style: "text-align:left;width:100%" + (on ? ";border-color:var(--accent);background:var(--accent-soft)" : ""), onclick: () => pick(i, !on) },
            h("div", { style: "min-width:0;flex:1" }, h("span", { class: "zh", lang: "zh-CN", "data-noi18n": "" }, f.zh), " ", h("span", { class: "mono note", "data-noi18n": "" }, f.pinyin), h("div", { class: "note", "data-noi18n": "" }, f.en + (f.why ? " · " + f.why : ""))), h("span", { class: "chip" + (on ? " on" : "") }, on ? "✓" : "+")); })),
        cur.fixes.length ? h("details", { class: "card" }, h("summary", null, t("Corrections of your text ({n})", { n: cur.fixes.length })), ...cur.fixes.map(f => h("div", { class: "ctx small" }, h("div", { class: "bad", "data-noi18n": "" }, "✗ " + f.orig), h("div", { class: "ok", "data-noi18n": "" }, "✓ " + f.fixed)))) : null,
        h("button", { class: "btn primary", type: "button", disabled: !cur.picked.length || null, onclick: () => { cur.step = "rewrite"; redraw(); } }, "Rewrite my text (the model is hidden)")].filter(Boolean));
      return;
    }
    if (cur.step === "rewrite") {
      const ta = h("textarea", { rows: 6, lang: "zh-CN", style: "font-size:1.1rem" }); ta.value = cur.rewrite || cur.draft;
      const forms = cur.picked.map(i => cur.forms[i]).filter(Boolean);
      const go = async ev => {
        const v = ta.value.trim(); if (!v) return; cur.rewrite = v.slice(0, 1200); const b = ev.currentTarget; b.disabled = true; note.textContent = t("Claude is reading your rewrite…");
        try {
          const j = await c.claude(`A Mandarin learner rewrote their text for the task «${cur.task}» after studying a model. ${c.profileSummary()}.
First draft: «${cur.draft}»
Rewrite: «${cur.rewrite}»
Expressions they wanted to use: ${forms.map(f => f.zh).join(" / ")}.
Give: which of those expressions they used correctly (exact strings from the list), corrections for any sentence of the rewrite with a real mistake (change as little as possible), and one or two sentences of feedback in ${c.explainIn()} on what improved since the first draft.
Answer only with JSON: {"used":["..."],"fixes":[{"orig":"...","fixed":"...","why":"short reason"}],"feedback":"..."}`, { modelTier: "default" });
          const usedAI = (Array.isArray(j && j.used) ? j.used : []).map(String);
          cur.used = forms.filter(f => usedAI.includes(f.zh) || cur.rewrite.includes(f.zh)).map(f => f.zh);
          cur.fixes2 = (Array.isArray(j && j.fixes) ? j.fixes : []).filter(f => f && f.fixed).slice(0, 10).map(f => ({ orig: str(f.orig, 200), fixed: str(f.fixed, 200), why: str(f.why, 200) }));
          cur.feedback = str(j && j.feedback, 600); cur.step = "done"; cur.date = Mandapp.activity.day();
          W.unshift({ date: cur.date, task: cur.task, draft: cur.draft, rewrite: cur.rewrite, picked: forms.map(f => f.zh), used: cur.used, fixes: cur.fixes2.length }); await save();
          Mandapp.activity.record("write"); redraw();
        } catch (e) { note.textContent = c.sampleMsg(e); b.disabled = false; }
      };
      el.replaceChildren(head, h("div", { class: "card stack" }, h("div", { class: "lbl" }, "Try to use"), h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, forms.map(f => h("span", { class: "chip", lang: "zh-CN", "data-noi18n": "" }, f.zh))),
        h("div", { class: "note" }, "Rewrite your own text from memory: keep what you meant, and work in the expressions above."), ta, h("button", { class: "btn primary", type: "button", onclick: go }, "Check my rewrite"), note));
      return;
    }
    // done
    el.replaceChildren(...[head,
      h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "lbl" }, "Your rewrite"), h("div", { class: "zh", lang: "zh-CN", "data-noi18n": "", style: "white-space:pre-wrap" }, cur.rewrite),
        h("div", { class: cur.used.length ? "ok" : "note" }, t("You used {a} of {b} expressions", { a: cur.used.length, b: cur.picked.length })), cur.feedback ? h("div", { "data-noi18n": "" }, cur.feedback) : null),
      cur.fixes2.length ? h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "lbl" }, "Corrections"), ...cur.fixes2.map(f => h("div", { class: "ctx small" }, h("div", { class: "bad", "data-noi18n": "" }, "✗ " + f.orig), h("div", { class: "ok", "data-noi18n": "" }, "✓ " + f.fixed), f.why ? h("div", { class: "note", "data-noi18n": "" }, f.why) : null))) : h("div", { class: "ok" }, t("No mistakes found in the rewrite.")),
      h("div", { class: "row", style: "flex-wrap:wrap" },
        c.SK && c.SK() && c.SK().shadowTexts ? h("button", { class: "btn", type: "button", onclick: () => c.SK().shadowTexts(Mandapp.shadowTexts.split(cur.model).map(zh => ({ zh })), { title: cur.task.slice(0, 30), source: "gen" }) }, "说 Shadow the model text") : null,
        h("button", { class: "btn primary", type: "button", onclick: () => { cur = null; redraw(); } }, "New task"))].filter(Boolean));
  }

  Mandapp.modules.register({
    id: "write",
    views: [{ id: "write", title: "Write and rewrite", tab: "scenes", render }],
    activities: [{ type: "write", label: "Write and rewrite", unit: "steps", href: "#write", perMin: 0.15, weight: 0.8, focus: ["writing", "grammar"] }],
    init(c) { ctx = c; }
  });
  Mandapp.write = { list: async () => { await load(); return W; } };
  I18N.add("zh", {
    "Write and rewrite": "写作和改写", "What will you write about?": "你要写什么？", "Your task": "你的任务", "Start writing": "开始写", "Write a task first": "先写一个任务", "Earlier ({n})": "以前的（{n}）",
    "Write a few sentences, compare them with a model text, pick expressions to steal, then rewrite your text without looking. Comparing your own attempt with a model makes you notice what you were missing.": "先写几句话，再和范文比较，挑出想借用的表达，然后不看范文改写自己的文字。把自己的尝试和范文比较，能让你注意到自己缺少的东西。",
    "What you did yesterday": "你昨天做了什么", "Your plans for the weekend": "你的周末计划", "A message to a Chinese friend about meeting up": "给中国朋友发消息约见面", "Describe where you live": "描述你住的地方", "A meal you like and how to make it": "你喜欢的一道菜和做法", "Something that annoyed you this week": "这周让你烦的一件事",
    "A message in this situation: {s}": "在这个场景里的一条消息：{s}", "{a} of {b} expressions used": "用了 {b} 个表达中的 {a} 个", "Write": "写", "Compare": "比较", "Rewrite": "改写",
    "Write 3–6 sentences in Chinese. Guess words you are unsure of.": "用中文写 3–6 句话。不确定的词就猜。", "Write at least a couple of sentences in Chinese.": "请至少用中文写两三句话。", "Claude is writing a model text…": "Claude 正在写范文…",
    "Compare with a model": "和范文比较", "Back": "返回", "Your text": "你的文字", "Model text": "范文", "Pick up to 3 expressions to use in your rewrite ({n} picked)": "挑最多 3 个要在改写中用的表达（已选 {n} 个）",
    "Corrections of your text ({n})": "你的文字的改正（{n}）", "Rewrite my text (the model is hidden)": "改写我的文字（范文会隐藏）", "Claude is reading your rewrite…": "Claude 正在看你的改写…", "Try to use": "试着用上",
    "Rewrite your own text from memory: keep what you meant, and work in the expressions above.": "凭记忆改写你自己的文字：保留你想表达的意思，把上面的表达用进去。", "Check my rewrite": "检查我的改写", "Your rewrite": "你的改写",
    "You used {a} of {b} expressions": "你用了 {b} 个表达中的 {a} 个", "Corrections": "改正", "No mistakes found in the rewrite.": "改写里没有发现错误。", "说 Shadow the model text": "说 跟读范文", "New task": "新任务"
  });
})();
