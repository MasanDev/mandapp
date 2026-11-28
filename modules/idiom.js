/* Idiom of the day (成语). Claude prepares seven idioms for the week in one call (the first time the app opens that week),
   picked for the learner's level and for each day (season, weekday, holidays). Without an API key a built-in list is used.
   The start screen shows today's idiom; #idiom explains it with the story, usage and example sentences. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "mandapp-idioms-v1";
  // fallback without Claude: well-known idioms, English only
  const BUILTIN = [
    ["一举两得", "yì jǔ liǎng dé", "one action, two gains", "to kill two birds with one stone"],
    ["熟能生巧", "shú néng shēng qiǎo", "skill comes from familiarity", "practice makes perfect"],
    ["半途而废", "bàn tú ér fèi", "stop halfway along the road", "to give up halfway"],
    ["入乡随俗", "rù xiāng suí sú", "enter a village, follow its customs", "when in Rome, do as the Romans do"],
    ["画蛇添足", "huà shé tiān zú", "draw a snake and add feet", "to ruin something by adding what is not needed"],
    ["守株待兔", "shǒu zhū dài tù", "guard a tree stump, wait for rabbits", "to wait for luck instead of working"],
    ["对牛弹琴", "duì niú tán qín", "play the lute to a cow", "to talk to the wrong audience"],
    ["井底之蛙", "jǐng dǐ zhī wā", "a frog at the bottom of a well", "someone with a narrow view of the world"],
    ["亡羊补牢", "wáng yáng bǔ láo", "mend the pen after losing a sheep", "better late than never"],
    ["塞翁失马", "sài wēng shī mǎ", "the old man at the border lost his horse", "a loss can turn out to be a blessing"],
    ["千方百计", "qiān fāng bǎi jì", "a thousand ways, a hundred plans", "by every possible means"],
    ["一心一意", "yì xīn yí yì", "one heart, one mind", "wholeheartedly"],
    ["自言自语", "zì yán zì yǔ", "speak to oneself", "to talk to oneself"],
    ["马马虎虎", "mǎ mǎ hū hū", "horse horse tiger tiger", "so-so; careless"]
  ];
  let ctx = null, loading = null;

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null") || { weeks: {}, used: [] }; } catch { return { weeks: {}, used: [] }; } };
  const save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { } };
  const weekKey = () => Mandapp.activity.day(Mandapp.activity.weekStart());
  const dayIndex = () => (new Date().getDay() + 6) % 7;   // Monday = 0

  function builtinWeek(used) {
    const fresh = BUILTIN.filter(b => !used.includes(b[0])); const pool = fresh.length >= 7 ? fresh : BUILTIN;
    const start = Math.floor(Date.now() / (7 * 86400000)) % pool.length;
    return Array.from({ length: 7 }, (_, i) => { const b = pool[(start + i) % pool.length]; return { zh: b[0], pinyin: b[1], literal: b[2], meaning: b[3], builtin: true }; });
  }
  async function prepare() {
    const d = load(); const wk = weekKey(); const lang = I18N.explainLang();
    const cur = d.weeks[wk];
    if (cur && (cur.source === "claude" || !ctx.hasClaude())) return cur;
    if (!ctx.hasClaude()) { d.weeks[wk] = { source: "builtin", items: builtinWeek(d.used) }; save(d); return d.weeks[wk]; }
    if (loading) return loading;
    loading = (async () => {
      const start = new Date(Mandapp.activity.weekStart());
      const days = Array.from({ length: 7 }, (_, i) => { const x = new Date(start); x.setDate(x.getDate() + i); return x.toDateString(); });
      const explain = ctx.explainIn();
      try {
        const j = await ctx.claude(`Choose 7 Chinese idioms (成语), one for each day of this week: ${days.join("; ")}.
${ctx.profileSummary()}.
Pick idioms that are useful and common in modern Chinese and fit the learner's level (common, transparent ones for lower levels). Where it fits naturally, connect an idiom to its day (the season, the weekday, a Chinese or Swedish holiday or solar term that falls on it); otherwise just pick a good idiom. Do not use any of these: ${d.used.slice(-60).join("、") || "none"}.
For each idiom give: "zh", "pinyin" (with tone marks), "literal" (word-by-word meaning, English), "meaning" (short English meaning), "story" (origin or image behind it, 2–3 sentences in ${explain}), "usage" (when and how it is used, register, typical collocations, 1–2 sentences in ${explain}), "why" (why it fits that day, one short sentence in ${explain}, or empty), "examples": two short natural sentences at the learner's level as {"zh","pinyin","tr"} where "tr" is an English translation.
Answer only with JSON: {"idioms":[ ...7 objects in day order... ]}`, { modelTier: "default" });
        const items = (j && Array.isArray(j.idioms) ? j.idioms : []).filter(x => x && x.zh).slice(0, 7);
        if (items.length < 7) throw new Error("too few idioms");
        const dd = load(); dd.weeks[wk] = { source: "claude", lang, items }; dd.used = [...new Set(dd.used.concat(items.map(x => x.zh)))].slice(-300);
        for (const k of Object.keys(dd.weeks)) if (k < Mandapp.activity.day(Date.now() - 60 * 86400000)) delete dd.weeks[k];
        save(dd); return dd.weeks[wk];
      } catch (e) {
        console.warn("idiom", e);
        const dd = load(); if (!dd.weeks[wk]) { dd.weeks[wk] = { source: "builtin", items: builtinWeek(dd.used) }; save(dd); }
        return dd.weeks[wk];
      } finally { loading = null; }
    })();
    return loading;
  }
  const today = W => W && W.items ? W.items[Math.min(dayIndex(), W.items.length - 1)] : null;
  const learnedKey = () => "mandapp-idiom-learned-" + Mandapp.activity.day();
  const isLearned = () => { try { return !!localStorage.getItem(learnedKey()); } catch { return false; } };

  function homeCard(el, c) {
    ctx = c; const h = c.h; const W = load().weeks[weekKey()]; const x = today(W);
    const card = h("a", { class: "card stack", href: "#idiom", style: "text-decoration:none;color:inherit;gap:4px" });
    if (!x) { card.append(h("span", { class: "lbl" }, t("Idiom of the day")), h("div", { class: "note" }, t("Choosing this week's idioms…"))); prepare().then(() => c.refreshHome && c.refreshHome()); }
    else card.append(h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" }, h("span", { class: "lbl" }, t("Idiom of the day")), isLearned() ? h("span", { class: "note" }, "✓") : null),
      h("div", { class: "row", style: "align-items:baseline;gap:10px;flex-wrap:wrap" }, h("span", { class: "zh", lang: "zh-CN", style: "font-size:1.6rem" }, x.zh), h("span", { class: "note mono" }, x.pinyin)),
      h("div", { class: "note", "data-noi18n": "" }, x.meaning || ""));
    el.append(card);
  }

  function view(el, qs, c) {
    ctx = c; const h = c.h; el.classList.add("stack");
    const W = load().weeks[weekKey()]; const x = today(W);
    if (!x) { el.replaceChildren(h("div", { class: "card" }, h("div", { class: "note" }, t("Choosing this week's idioms…")))); prepare().then(() => { if (location.hash.startsWith("#idiom")) view(el, qs, c); }); return; }
    const learnBtn = h("button", { class: "btn primary block", type: "button", disabled: isLearned() || null, onclick: () => {
      if (isLearned()) return; try { localStorage.setItem(learnedKey(), "1"); } catch { }
      Mandapp.activity.record("idiom"); learnBtn.disabled = true; learnBtn.textContent = t("Learned today ✓");
    } }, isLearned() ? "Learned today ✓" : "I have learned it");
    const addBtn = h("button", { class: "btn block", type: "button", onclick: async () => { await c.addWord(x.zh, { sv: x.meaning || "", source: "idiom" }); addBtn.disabled = true; addBtn.textContent = t("In your word bank"); } }, c.hasWord(x.zh) ? "In your word bank" : "Add to word bank");
    if (c.hasWord(x.zh)) addBtn.disabled = true;
    const sec = (label, body) => body ? h("div", { class: "stack", style: "gap:4px" }, h("span", { class: "lbl" }, t(label)), h("div", { "data-noi18n": "" }, body)) : null;
    const rest = (W.items || []).map((y, i) => i < dayIndex() ? h("div", { class: "hrow" }, h("span", { class: "zh", lang: "zh-CN" }, y.zh), " ", h("small", null, y.pinyin + " · "), h("small", { "data-noi18n": "" }, y.meaning || "")) : null).filter(Boolean);
    el.replaceChildren(
      h("div", { class: "card stack", style: "text-align:center;gap:6px" },
        h("span", { class: "lbl" }, t("Idiom of the day")),
        h("div", { class: "zh", lang: "zh-CN", style: "font-size:2.6rem;letter-spacing:.1em" }, x.zh),
        h("div", { class: "mono" }, x.pinyin),
        h("div", { "data-noi18n": "", style: "font-weight:600" }, x.meaning || ""),
        x.literal ? h("div", { class: "note", "data-noi18n": "" }, t("Literally: {l}", { l: x.literal })) : null,
        h("div", { class: "row", style: "justify-content:center" }, c.speakBtn(x.zh))),
      x.why ? h("div", { class: "note", "data-noi18n": "" }, x.why) : null,
      h("div", { class: "card stack" },
        sec("The story", x.story), sec("How it is used", x.usage),
        (x.examples || []).length ? h("div", { class: "stack", style: "gap:8px" }, h("span", { class: "lbl" }, t("Examples")),
          ...x.examples.map(e => h("div", null, h("div", { class: "row", style: "gap:6px;align-items:center" }, h("span", { class: "zh", lang: "zh-CN" }, e.zh), c.speakBtn(e.zh)), h("div", { class: "note mono" }, e.pinyin || ""), h("div", { class: "note", "data-noi18n": "" }, e.tr || "")))) : null,
        x.builtin ? h("div", { class: "note" }, t("Add an API key under Settings and Claude chooses idioms for your level, with the story and example sentences.")) : null),
      learnBtn, addBtn,
      rest.length ? h("div", { class: "hlist" }, h("span", { class: "lbl" }, t("Earlier this week")), ...rest) : null);
  }

  Mandapp.modules.register({
    id: "idiom",
    views: [{ id: "idiom", title: "Idiom of the day", tab: "skugga", render: view }],
    home: { order: 2, render: homeCard },
    activities: [{ type: "idiom", label: "Learn an idiom", unit: "idioms", href: "#idiom", perDay: () => 1 }],
    init(c) { ctx = c; prepare().catch(() => { }); }
  });

  I18N.add("zh", {
    "Idiom of the day": "每日成语", "Learn an idiom": "学一个成语", "Choosing this week's idioms…": "正在挑选本周的成语…",
    "I have learned it": "我学会了", "Learned today ✓": "今天已学 ✓", "Literally: {l}": "字面意思：{l}", "The story": "故事", "How it is used": "用法",
    "Examples": "例句", "Earlier this week": "本周之前的成语",
    "Add an API key under Settings and Claude chooses idioms for your level, with the story and example sentences.": "在设置中添加 API 密钥后，Claude 会按你的水平挑选成语，并附上故事和例句。"
  });
})();
