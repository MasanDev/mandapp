/* Shadow source: what the learner shadows, chosen at the top of the Shadow start screen (#skugga).
   - Native recordings: today's session and free practice with real recordings (as before).
   - Your own text: paste or write Chinese; it is split into sentences and read by an Azure voice (Settings → voice for texts).
   - Generate a text: Claude writes a short coherent text at the learner's level (Mandapp.difficulty, area "shadow": Easy = a bit
     below, Medium = at the level or slightly above, Hard = above), from words they know and are learning; each line can be
     regenerated (↻). Also read by Azure.
   Own and generated texts are saved in the shadow library (SK.shadowTexts) and listed under "Your texts". The choice is kept
   in localStorage "mandapp-shadow-src"; the generated draft in "mandapp-shadow-gen-v1". */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const SRC = "mandapp-shadow-src", GEN = "mandapp-shadow-gen-v1";
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return null; };
  const src = () => { const v = ls(SRC); return v === "own" || v === "gen" ? v : "native"; };
  const draft = () => { try { const d = JSON.parse(ls(GEN) || "null"); return d && Array.isArray(d.lines) ? d : null; } catch { return null; } };
  const saveDraft = d => ls(GEN, d ? JSON.stringify(d) : null);
  const han = s => [...String(s)].filter(c => /[㐀-鿿]/.test(c)).length;
  const LOADING = new Set();
  let ctx = null, busy = false, ownText = "", genTopic = "", genCount = 10;

  // split a text into sentences that are good to shadow (long sentences are split at commas)
  function split(text) {
    const parts = String(text).replace(/\r/g, "").split(/\n+|(?<=[。！？!?；;…])/).map(s => s.trim()).filter(s => han(s));
    const out = [];
    for (const p of parts) {
      if (han(p) <= 24) { out.push(p); continue; }
      let cur = ""; for (const bit of p.split(/(?<=[，,、：:])/)) { if (cur && han(cur + bit) > 20) { out.push(cur.trim()); cur = ""; } cur += bit; } if (cur.trim()) out.push(cur.trim());
    }
    return out.slice(0, 40);
  }
  const learning = () => ctx.words().filter(w => !w.suspended && w.card && (w.card.state === 1 || w.card.state === 3)).map(w => w.hanzi).slice(0, 12);
  const known = n => { try { return typeof knownSample === "function" ? knownSample(n) : []; } catch { return []; } };
  const cleanLine = x => ({ zh: String(x.zh || "").trim(), pinyin: String(x.pinyin || ""), sv: String(x.sv || x.en || "") });

  async function generate(topic, n) {
    const k = known(200), l = learning();
    const j = await ctx.claude(
`Write a short text for shadowing practice: the learner hears each sentence read aloud by a natural voice and imitates it. ${ctx.profileSummary()}.
${Mandapp.difficulty.prompt("shadow")}
Topic: ${topic || "something from everyday life in China that fits the learner's interests"}.
Write ${n} sentences that together make one coherent piece (a short monologue, a little story, a voice message, or one side of a conversation), each 6–22 characters, with natural spoken rhythm that is good to imitate aloud. ${Mandapp.style.TEXT}${k.length ? " Use mainly words the learner knows, for example: " + k.join("、") + "." : ""}${l.length ? " Weave in some words they are learning: " + l.join("、") + "." : ""}
Answer only with JSON: {"title":"short Chinese title","en":"short English title","lines":[{"zh":"...","pinyin":"pinyin with tone numbers, one syllable per character, e.g. ni3 hao3","sv":"natural English translation"}]}`, { modelTier: "default" });
    const lines = (j && Array.isArray(j.lines) ? j.lines : []).map(cleanLine).filter(x => han(x.zh)).slice(0, 20);
    if (!lines.length) throw { code: "invalid_json" };
    return { topic, title: String(j.title || "").slice(0, 30), en: String(j.en || "").slice(0, 60), lines, level: Mandapp.difficulty.get("shadow") };
  }
  async function regenLine(d, i) {
    const j = await ctx.claude(
`A Mandarin learner is shadowing this text. ${ctx.profileSummary()}. ${Mandapp.difficulty.prompt("shadow")}
${d.lines.map((x, k) => (k + 1) + ". " + x.zh).join("\n")}
Rewrite line ${i + 1} so that it says something different but still fits between the lines before and after, 6–22 characters, natural to say aloud.
Answer only with JSON: {"zh":"...","pinyin":"pinyin with tone numbers, one syllable per character","sv":"natural English translation"}`, { modelTier: "quick" });
    const x = cleanLine(j || {}); if (!han(x.zh)) throw { code: "invalid_json" };
    d.lines[i] = x; saveDraft(d);
  }
  // pinyin and translation for your own text (one quick call); without a key the dictionary gives the pinyin
  async function annotate(lines) {
    if (!ctx.hasClaude()) return lines.map(zh => ({ zh }));
    try {
      const j = await ctx.claude(`Give pinyin and a natural English translation for each Chinese sentence. Pinyin with tone numbers, one syllable per Chinese character (e.g. ni3 hao3), with the tones as they are written (no tone sandhi).
${lines.map((zh, k) => (k + 1) + ". " + zh).join("\n")}
Answer only with JSON: {"lines":[{"pinyin":"...","sv":"..."}]} in the same order.`, { modelTier: "quick" });
      const a = j && Array.isArray(j.lines) ? j.lines : [];
      return lines.map((zh, k) => ({ zh, pinyin: String((a[k] || {}).pinyin || ""), sv: String((a[k] || {}).sv || "") }));
    } catch (e) { console.warn("annotate", e); return lines.map(zh => ({ zh })); }
  }

  function voiceNote(h) {
    const V = Mandapp.voice;
    return h("div", { class: "note" }, V && V.on() ? t("Read by the Azure voice {v} (change it under 我). You compare your pitch curve with it.", { v: V.name(V.narrator()) }) : t("Add an Azure key under 我 for a natural voice and pitch curves. Without it the device voice reads the text."));
  }

  function render() {
    const host = document.getElementById("srcCard"); if (!host || !ctx) return;
    const h = ctx.h; const s = src(); const sec = document.getElementById("v-skugga"); if (sec) sec.dataset.src = s;
    const setSrc = v => { ls(SRC, v); render(); };
    const seg = h("div", { class: "segctl srcseg", role: "group", "aria-label": t("What do you want to shadow?") },
      [["native", "Native recordings"], ["own", "Your own text"], ["gen", "Generate a text"]].map(([k, l]) => h("button", { type: "button", class: "chip" + (s === k ? " on" : ""), "aria-pressed": s === k ? "true" : "false", onclick: () => setSrc(k) }, t(l))));
    const body = h("div", { class: "stack", style: "gap:8px" });
    if (s === "native") body.append(h("div", { class: "note" }, "Real recordings by native speakers. Today's session below is built from them."));
    if (s === "own") {
      const ta = h("textarea", { rows: 5, placeholder: t("Paste or write Chinese, e.g. a paragraph from an article, a song or a message"), "data-noi18n": "" }); ta.value = ownText; ta.oninput = () => { ownText = ta.value; };
      const title = h("input", { type: "text", placeholder: t("Name (optional)") });
      const note = h("div", { class: "note" });
      const go = h("button", { class: "btn primary", type: "button", onclick: async () => {
        const lines = split(ta.value); if (!lines.length) { note.textContent = t("Write or paste some Chinese first."); return; }
        if (busy) return; busy = true; go.disabled = true; note.textContent = t("Preparing {n} sentences…", { n: lines.length });
        try { const rows = await annotate(lines); const items = await ctx.SK().shadowTexts(rows, { title: title.value.trim() || lines[0].slice(0, 12), source: "own" }); if (items.length) { ownText = ""; note.textContent = ""; } }
        catch (e) { note.textContent = ctx.sampleMsg(e); } finally { busy = false; go.disabled = false; }
      } }, "Shadow this text");
      body.append(ta, title, h("div", { class: "row" }, go), note, voiceNote(h));
    }
    if (s === "gen") {
      const d = draft();
      const topic = h("input", { type: "text", placeholder: t("Topic (optional), e.g. ordering coffee, a news item about high-speed trains"), "data-noi18n": "" }); topic.value = genTopic; topic.oninput = () => { genTopic = topic.value; };
      const cnt = h("select", { "aria-label": t("Number of sentences") }, [6, 10, 15].map(n => h("option", { value: n }, t("{n} sentences", { n })))); cnt.value = String(genCount); cnt.onchange = () => { genCount = +cnt.value; };
      const note = h("div", { class: "note" });
      const go = h("button", { class: d ? "btn" : "btn primary", type: "button", onclick: async () => {
        if (!ctx.hasClaude()) { note.textContent = ctx.sampleMsg({ code: "no_key" }); return; }
        if (busy) return; busy = true; go.disabled = true; note.textContent = t("Claude is writing a text for your level…");
        try { LOADING.clear(); saveDraft(await generate(topic.value.trim(), genCount)); render(); } catch (e) { note.textContent = ctx.sampleMsg(e); } finally { busy = false; go.disabled = false; }
      } }, d ? "Generate a new text" : "Generate");
      body.append(topic, Mandapp.difficulty.picker("shadow"), h("div", { class: "row", style: "gap:8px;align-items:center" }, cnt, go), note);
      if (d) {
        const list = h("div", { class: "card", style: "padding:4px 12px" }, d.lines.map((x, i) => LOADING.has(i) ? h("div", { class: "wrow" }, h("div", { class: "shim" }), h("span", { class: "ib" }, "▶"), h("span", { class: "ib" }, "↻")) : h("div", { class: "wrow" },
          h("div", { style: "min-width:0" }, h("div", { class: "zh", "data-noi18n": "" }, x.zh), h("small", { "data-noi18n": "" }, x.sv)),
          h("button", { class: "ib", type: "button", "aria-label": t("Read aloud"), onclick: () => ctx.speak(x.zh) }, "▶"),
          h("button", { class: "ib", type: "button", "aria-label": t("Replace the line"), onclick: async () => {
            if (!ctx.hasClaude()) { ctx.toast(ctx.sampleMsg({ code: "no_key" })); return; }
            if (LOADING.has(i)) return; LOADING.add(i); render();
            try { await regenLine(draft() || d, i); } catch (e) { ctx.toast(ctx.sampleMsg(e)); }
            LOADING.delete(i); render();
          } }, "↻"))));
        body.append(h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" }, h("b", { class: "zh", "data-noi18n": "" }, d.title || d.topic || ""), h("small", { class: "muted", "data-noi18n": "" }, d.en || "")), list,
          h("button", { class: "btn primary block", type: "button", onclick: () => ctx.SK().shadowTexts(d.lines, { title: d.title || d.en || t("Generated text"), source: "gen" }) }, t("Shadow it ({n} sentences)", { n: d.lines.length })),
          voiceNote(h));
      }
    }
    // your latest texts
    const sets = ctx.SK() && ctx.SK().textSets ? ctx.SK().textSets(6) : [];
    const recent = s !== "native" && sets.length ? h("div", { class: "stack", style: "gap:4px;margin-top:6px" }, h("div", { class: "lbl" }, "Your texts"),
      sets.map(g => h("div", { class: "hrow2" },
        h("button", { type: "button", class: "hrowbtn", onclick: () => ctx.SK().startSet(g.set) }, h("span", { class: "zh", "data-noi18n": "" }, g.title), h("small", null, " · " + t(g.source === "gen" ? "generated" : "own") + " · " + t("{n} sentences", { n: g.items.length }))),
        h("button", { class: "ib", type: "button", "aria-label": t("Delete {t}", { t: g.title }), onclick: async ev => { const b = ev.currentTarget; if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = "?"; return; } await ctx.SK().deleteSet(g.set); render(); } }, "✕")))) : null;
    host.replaceChildren(h("div", { class: "card stack srccard" }, h("span", { class: "lbl" }, "What do you want to shadow?"), seg, body, recent));
  }

  Mandapp.shadowTexts = { render, split };
  Mandapp.modules.register({ id: "shadow-texts", init(c) { ctx = c; if ((location.hash.slice(1).split("?")[0] || "") === "skugga") render(); } });
  window.addEventListener("difficulty", () => { if ((location.hash.slice(1).split("?")[0] || "") === "skugga" && src() === "gen") render(); });

  I18N.add("zh", {
    "What do you want to shadow?": "你想跟读什么？", "Native recordings": "真人录音", "Your own text": "自己的文字", "Generate a text": "生成短文",
    "Real recordings by native speakers. Today's session below is built from them.": "母语者的真实录音。下面的今日练习就是用这些录音组成的。",
    "Paste or write Chinese, e.g. a paragraph from an article, a song or a message": "粘贴或输入中文，比如文章的一段、一首歌或一条消息", "Name (optional)": "名称（可选）",
    "Write or paste some Chinese first.": "请先输入或粘贴一些中文。", "Preparing {n} sentences…": "正在准备 {n} 个句子…", "Shadow this text": "跟读这段文字",
    "Topic (optional), e.g. ordering coffee, a news item about high-speed trains": "话题（可选），比如点咖啡、一条关于高铁的新闻", "Number of sentences": "句子数量", "{n} sentences": "{n} 个句子",
    "Claude is writing a text for your level…": "Claude 正在按你的水平写短文…", "Generate a new text": "重新生成", "Generate": "生成", "Replace the line": "换一句", "Read aloud": "朗读",
    "Shadow it ({n} sentences)": "开始跟读（{n} 个句子）", "Generated text": "生成的短文", "Your texts": "你的短文", "generated": "生成", "own": "自己的", "Delete {t}": "删除 {t}",
    "Read by the Azure voice {v} (change it under 我). You compare your pitch curve with it.": "由 Azure 声音 {v} 朗读（可在“我”里更换），你可以把自己的音高曲线和它比较。",
    "Add an Azure key under 我 for a natural voice and pitch curves. Without it the device voice reads the text.": "在“我”里添加 Azure 密钥就能用自然的声音并比较音高曲线。没有密钥时由设备声音朗读。"
  });
})();
