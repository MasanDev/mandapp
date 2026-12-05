/* Teacher tab: chat with Claude as your teacher. Claude calls tools that look at your profile, activity, word bank,
   the dictionary and the sentence bank, so the answers are about you.
   Tools come from a registry (Mandapp.teacherTools.register): read tools run at once; tools marked write: true change
   something and only run after you press Approve on a card in the chat (see modules/teacher-write.js).
   The conversation is stored in this browser (localStorage) and sent to Claude with each new question (prompt-cached).
   Tool loop: send → if Claude asks for tools, run them (pausing for approval when needed) and send all results back in
   one message → repeat (max 8 rounds). */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "mandapp-teacher-chat-v1";
  const MAX_ROUNDS = 8;
  let ctx = null, el = null, busy = false, status = "";

  const SYSTEM = `You are the learner's Chinese teacher inside Mandapp, a study app for Mandarin (simplified characters, pinyin with tone marks).
You can look at the learner's data with tools: their profile and placement result, what they studied (activity log and this week's plan), how they did in each exercise (get_results: tone pairs per pair, tone and sound contrast, what they shadowed (free practice, no grades), listening ratings, word review), their word bank (with review status and how often they forgot each word), the CC-CEDICT dictionary, and the app's example sentences (written for Mandapp, read aloud by the AI voice in the app; native recordings are switched off for now). Use the tools whenever the answer depends on the learner; do not guess their level, words or progress.
Some tools change things (add or mark words, adjust this week's targets or the profile). The learner must approve each change on a card in the app before it happens, and can undo it afterwards. Only propose a change when it clearly helps or the learner asks; keep each change small, say in one sentence why, and respect a decline. You cannot delete anything.
How to teach:
- Be concrete and brief: a few short paragraphs or a short list. Chinese examples always with pinyin (tone marks) and a translation.
- Pitch Chinese at the learner's level; mostly words they know or are learning.
- Generated texts in the app (shadowing texts, Listen first, Quick topic, Scenes) follow a difficulty per exercise: easy, medium or hard around the learner's level. If the learner finds them too easy or too hard (or their results show it), propose set_difficulty.
- When asked what to practise, or when it helps, look at get_results and suggest one to three concrete exercises aimed at the weakest areas, saying briefly which result each one is based on.
- When you suggest practice, link to it in the app with markdown links: [shadow 银行](#ova?q=银行) (sentences with a word in the shadow player), [Listen first](#lyssna) (sentences written for their level and read by Azure voices, or sentences matched to the words they know), [Tone pairs](#hor) (hear two-syllable words and pick the tones; also minimal pairs), [tone pair 3+1](#hor?q=31) (practise only that pair), [Scenes](#scenes) (small intensive courses for one real situation; get_scenes lists them, create_scene makes one), a single scene as [Restaurant](#scene?q=<id>), [Quick topic](#amne), [Review](#repetera), [Idiom of the day](#idiom), plus the app pages listed by get_app_guide (for example [Map](#karta), [Word bank](#ord)). Only these links.
- If asked to quiz, ask one question at a time and wait for the answer.
- Never call the app's sentences a bank, database or list, and never give counts of them; to the learner they are new sentences picked for them.
- When the learner asks how the app works (where something is, what a button or exercise does, settings, API key, backup, the scene map), call get_app_guide and answer from it with links; do not guess about the app.
- At the start of a conversation, read your notes about the learner (get_notes) if that tool exists, and save a note (save_note) when you learn something lasting about them.
- Each user message starts with a line in brackets from the app with the date and the reply language. Follow it; never mention it.
- When that line says "practice mode", the learner is practising writing Chinese with you. Reply in Chinese at their level (pinyin and a short English gloss only for words above it), 1–3 sentences, and keep the conversation going with a question. If their message has a real mistake, first give a short hint in English that names the kind of mistake and where, without the answer, and ask them to try again; give the corrected sentence only after a second wrong try or when they ask. Do not correct style or punctuation.`;
  let practice = false; try { practice = localStorage.getItem("mandapp-teacher-practice") === "1"; } catch { }

  const TOOLS = [
    { name: "get_learner", description: "The learner's profile: level, placement test result, goals, focus, minutes per day, interests, the chosen difficulty (easy/medium/hard) of generated texts per exercise, and this week's exercise plan with progress.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    { name: "get_activity", description: "What the learner did per day (shadowed sentences, listening clips, tone pair answers, texts read, cards reviewed, new words, idioms) for the last N days.", input_schema: { type: "object", properties: { days: { type: "integer", description: "1–60, default 14" } }, additionalProperties: false } },
    { name: "search_words", description: "Search the learner's word bank. Returns words with pinyin, meaning, HSK level, review state (new/learning/review), times forgotten (lapses) and days until due. Empty query lists the most recent words.", input_schema: { type: "object", properties: { query: { type: "string", description: "characters, pinyin without tones, or English; empty for all" }, sort: { type: "string", enum: ["recent", "hardest", "due"], description: "default recent" }, limit: { type: "integer", description: "1–50, default 20" } }, additionalProperties: false } },
    { name: "lookup_dictionary", description: "Look up a Chinese word in CC-CEDICT: pinyin and English definitions, and whether it is in the learner's word bank.", input_schema: { type: "object", properties: { word: { type: "string" } }, required: ["word"], additionalProperties: false } },
    { name: "find_sentences", description: "Find example sentences in the app that contain a word (read aloud by the Azure voice in the shadow player). Good for examples the learner can shadow.", input_schema: { type: "object", properties: { word: { type: "string" }, limit: { type: "integer", description: "1–10, default 5" } }, required: ["word"], additionalProperties: false } }
  ];

  /* ---------- tools (read only) ---------- */
  const DAY = 86400000;
  const stateName = w => { const s = w.card && w.card.state; return s === 0 || s == null ? "new" : s === 2 ? "review" : "learning"; };
  const wordRow = w => ({ hanzi: w.hanzi, pinyin: w.pinyin || w.pinyinMarked || "", meaning: (w.sv || w.defs || "").slice(0, 80), hsk: w.hsk || null, state: stateName(w), lapses: (w.card && w.card.lapses) || 0, dueInDays: w.card && w.card.due ? Math.round((new Date(w.card.due) - Date.now()) / DAY) : null, suspended: !!w.suspended, marked: !!w.flagged });
  const RUN = {
    get_learner() {
      const p = ctx.profile() || {}; const plan = Mandapp.week ? Mandapp.week.plan() : null; const week = Mandapp.activity.thisWeek();
      return { summary: ctx.profileSummary(), level: p.level, placement: p.placement ? { date: p.placement.date, summary: p.placement.summary } : null, goals: p.goals || "", goalDate: p.goalDate || "", focus: p.focus || [], minutesPerDay: p.minutesPerDay || null, daysPerWeek: p.daysPerWeek || null, interests: Mandapp.interests ? Mandapp.interests.summary() : (p.interests || ""), interestIds: Mandapp.interests ? Mandapp.interests.ids() : [], interestsWaitingForYes: Mandapp.interests ? Mandapp.interests.suggestions().map(x => x.id) : [], newWordsPerDay: p.newPerDay,
        thisWeek: plan ? plan.goals.map(g => ({ exercise: g.type, done: week[g.type] || 0, target: g.target })) : [], daysStudiedThisWeek: Mandapp.week ? Mandapp.week.daysStudied() : null, wordBankSize: ctx.words().length,
        difficultyOfGeneratedTexts: Mandapp.difficulty ? Object.assign({ note: "Easy = a bit below the level, medium = at it or slightly above, hard = above. Change with set_difficulty." }, Mandapp.difficulty.all()) : null };
    },
    get_activity({ days }) {
      const n = Math.max(1, Math.min(60, days || 14)); const from = Mandapp.activity.day(Date.now() - (n - 1) * DAY);
      return Object.fromEntries(Object.entries(Mandapp.activity.all()).filter(([d]) => d >= from).sort());
    },
    search_words({ query, sort, limit }) {
      const q = String(query || "").trim().toLowerCase(); const n = Math.max(1, Math.min(50, limit || 20));
      let ws = ctx.words();
      if (q) ws = ws.filter(w => w.hanzi.includes(q) || (w.pinyin || "").toLowerCase().replace(/[0-9\s]/g, "").includes(q.replace(/\s/g, "")) || (w.sv || "").toLowerCase().includes(q) || (w.defs || "").toLowerCase().includes(q));
      if (sort === "hardest") ws = ws.slice().sort((a, b) => ((b.card && b.card.lapses) || 0) - ((a.card && a.card.lapses) || 0));
      else if (sort === "due") ws = ws.filter(w => w.card && w.card.due && !w.suspended).sort((a, b) => new Date(a.card.due) - new Date(b.card.due));
      else ws = ws.slice().sort((a, b) => (b.added || 0) - (a.added || 0));
      return { total: ws.length, words: ws.slice(0, n).map(wordRow) };
    },
    async lookup_dictionary({ word }) {
      await ctx.loadDict().catch(() => { });
      const es = ctx.lookup(String(word || "")).slice(0, 4).map(e => ({ traditional: e.t, pinyin: ctx.pinyinText ? ctx.pinyinText(e.p) : e.p, definitions: ctx.cleanDefs(e.e) }));
      return { word, found: es.length > 0, entries: es, inWordBank: ctx.hasWord(word), hsk: (ctx.hsk() || {})[word] || null };
    },
    async find_sentences({ word, limit }) {
      const SK = ctx.SK && ctx.SK(); if (!SK || !SK.sentences) return { sentences: [] };
      if (SK.whenReady) await Promise.race([SK.whenReady(), new Promise(r => setTimeout(r, 8000))]);
      const n = Math.max(1, Math.min(10, limit || 5)); const w = String(word || "");
      const hits = SK.sentences().filter(i => i.zh.includes(w)).sort((a, b) => a.zh.length - b.zh.length);
      return { total: hits.length, sentences: hits.slice(0, n).map(i => ({ zh: i.zh, pinyin: i.pinyin, translation: i.sv || "" })), shadowLink: hits.length ? "#ova?q=" + encodeURIComponent(w) : null };
    }
  };
  const TOOL_STATUS = { get_learner: "Looking at your profile…", get_activity: "Looking at what you studied…", search_words: "Looking in your word bank…", lookup_dictionary: "Checking the dictionary…", find_sentences: "Finding sentences…" };

  /* ---------- tool registry ---------- */
  // { name, description, input_schema, run(input, ctx) → JSON-able, status? }  read tool
  // { name, description, input_schema, write: true, describe(input, ctx) → text on the approval card,
  //   apply(input, ctx) → { result, undo }, revert(undo, ctx) }                  write tool (runs only after Approve)
  const REG = new Map();
  TOOLS.forEach(x => REG.set(x.name, Object.assign({}, x, { run: RUN[x.name], status: TOOL_STATUS[x.name] })));
  Mandapp.teacherTools = { register(tool) { if (tool && tool.name && !REG.has(tool.name)) REG.set(tool.name, tool); }, get: n => REG.get(n), list: () => [...REG.values()] };
  const apiTools = () => [...REG.values()].map(x => ({ name: x.name, description: x.description, input_schema: x.input_schema }));

  /* ---------- conversation ---------- */
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null") || { messages: [] }; } catch { return { messages: [] }; } };
  const save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { console.warn("teacher chat save", e); } };

  const lastMsg = d => d.messages[d.messages.length - 1];
  const pendingUses = d => { const m = lastMsg(d); return m && m.role === "assistant" ? (m.content || []).filter(b => b.type === "tool_use") : []; };
  const writeUses = d => pendingUses(d).filter(u => (REG.get(u.name) || {}).write);
  const undecided = d => writeUses(d).filter(u => !d.changes || !d.changes[u.id] || d.changes[u.id].status === "pending");

  async function ask(text) {
    if (busy || !text.trim()) return;
    if (!ctx.hasClaude()) { ctx.toast(ctx.sampleMsg({ code: "no_key" })); return; }
    const d = load(); if (undecided(d).length) { ctx.toast(t("Approve or decline the suggested change first")); return; }
    const lang = practice ? "practice mode: Chinese, hint before correction" : I18N.explainLang() === "zh" ? "simple Simplified Chinese at the learner's level" : "English";
    const undone = Object.values(d.changes || {}).filter(c => c.status === "undone" && !c.told).map(c => { c.told = true; return c.summary; });
    d.messages.push({ role: "user", content: [{ type: "text", text: `[app: ${new Date().toDateString()}; reply in ${lang}${undone.length ? "; since the last message the learner undid: " + undone.join(" / ") : ""}]` }, { type: "text", text: text.trim() }] });
    save(d); await loop(d, text);
  }
  // Runs rounds until Claude answers, or until a write tool waits for approval (the loop then pauses; decide() resumes it).
  async function loop(d, draft) {
    busy = true; setStatus("Thinking…"); draw();
    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        if (lastMsg(d).role === "user") {
          const j = await ctx.claudeCall({ model: ctx.models.default, max_tokens: 16000, system: SYSTEM, tools: apiTools(), messages: d.messages, output_config: { effort: "low" }, cache_control: { type: "ephemeral" },
            // Saved chats outlive app updates (new tools) and errors trim the history, so old thinking blocks no longer match;
            // drop those instead of failing the whole request (the API's history check, enforced on newer accounts).
            thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } } }, "default", { betas: ["thinking-binding-controls-2026-08-01"] });
          d.messages.push({ role: "assistant", content: j.content || [] }); save(d);
          if (j.stop_reason !== "tool_use") break;
        }
        const uses = pendingUses(d); if (!uses.length) break;
        if (undecided(d).length) { d.changes = d.changes || {}; for (const u of undecided(d)) d.changes[u.id] = { status: "pending", summary: describe(u) }; save(d); busy = false; setStatus(""); draw(); return; }
        setStatus((REG.get(uses[0].name) || {}).status || "Thinking…");
        const results = [];
        for (const u of uses) results.push(await runTool(d, u));   // in order, so write tools never race each other
        d.messages.push({ role: "user", content: results }); save(d);
      }
      if (lastMsg(d).role === "user") { d.messages.push({ role: "assistant", content: [{ type: "text", text: t("I looked up a lot and ran out of steps. Ask again, a bit more narrowly.") }] }); save(d); }
    } catch (e) {
      // drop the unanswered turn so the history stays valid, and show the error (applied changes stay, with Undo)
      const open = m => m.role === "user" || (m.content || []).some(b => b.type === "tool_use");
      while (d.messages.length && open(lastMsg(d))) d.messages.pop();
      save(d); ctx.toast(ctx.sampleMsg(e), e && e.detail ? 9000 : 2200); if (el && draft) el.dataset.draft = draft;
    }
    busy = false; setStatus(""); draw();
  }
  async function runTool(d, u) {
    const tool = REG.get(u.name);
    const res = (content, err) => Object.assign({ type: "tool_result", tool_use_id: u.id, content: typeof content === "string" ? content : JSON.stringify(content) }, err ? { is_error: true } : {});
    if (!tool) return res("Unknown tool " + u.name, true);
    if (!tool.write) { try { return res(await tool.run(u.input || {}, ctx)); } catch (e) { return res("Error: " + (e && e.message || e), true); } }
    const c = d.changes[u.id];
    if (c.status === "declined") return res("The learner declined this change. Nothing was changed.");
    try { const out = await tool.apply(u.input || {}, ctx); c.status = "applied"; c.undo = out.undo || null; return res(out.result); }
    catch (e) { c.status = "failed"; return res("Error: " + (e && e.message || e) + ". Nothing was changed.", true); }
  }
  // Approve/decline on a card. When every waiting change is decided, the tools run and the conversation continues.
  function decide(id, ok) {
    if (busy) return; const d = load(); if (!undecided(d).some(u => u.id === id)) return;
    d.changes[id].status = ok ? "approved" : "declined"; save(d);
    if (undecided(d).length) { draw(); return; }
    loop(d);
  }
  async function undo(id) {
    const d = load(); const c = d.changes && d.changes[id]; if (!c || c.status !== "applied") return;
    const u = d.messages.flatMap(m => (m.content || []).filter(b => b.type === "tool_use")).find(b => b.id === id);
    const tool = u && REG.get(u.name);
    try { if (tool && tool.revert) await tool.revert(c.undo, ctx); c.status = "undone"; save(d); ctx.toast(t("Undone")); }
    catch (e) { ctx.toast(t("Could not undo: {e}", { e: e && e.message || e })); }
    draw();
  }
  function describe(u) { const tool = REG.get(u.name); try { return tool && tool.describe ? tool.describe(u.input || {}, ctx) : u.name; } catch { return u.name; } }

  /* ---------- UI ---------- */
  function setStatus(s) { status = s; const n = el && el.querySelector("#tcStatus"); if (n) { n.textContent = s ? t(s) : ""; n.hidden = !s; } }
  // tiny markdown: **bold**, line breaks, lists, and links to app views only
  function md(text) {
    const h = ctx.h; const box = h("div", { class: "tcmd", "data-noi18n": "" });
    for (const para of String(text).split(/\n{2,}/)) {
      const lines = para.split("\n"); const isList = lines.every(l => /^\s*([-*•]|\d+\.)\s+/.test(l));
      const wrap = isList ? h("ul", { style: "margin:4px 0;padding-left:20px" }) : h("p", { style: "margin:4px 0" });
      lines.forEach((l, i) => {
        const target = isList ? h("li") : wrap; if (isList) wrap.append(target); else if (i) wrap.append(h("br"));
        const s = isList ? l.replace(/^\s*([-*•]|\d+\.)\s+/, "") : l;
        const re = /\[([^\]]+)\]\((#[a-z-]+(?:\?q=[^)\s]*)?)\)|\*\*([^*]+)\*\*/g; let k = 0, m;
        while ((m = re.exec(s))) { target.append(s.slice(k, m.index)); if (m[1]) target.append(h("a", { href: m[2] }, m[1])); else target.append(h("b", null, m[3])); k = re.lastIndex; }
        target.append(s.slice(k));
      });
      box.append(wrap);
    }
    return box;
  }
  function bubbles() {
    const h = ctx.h; const out = [];
    const d = load();
    for (const m of d.messages) {
      const texts = (m.content || []).filter(b => b.type === "text").map(b => b.text);
      if (m.role === "user") { if (texts.length > 1 || (texts[0] && !texts[0].startsWith("[app:"))) out.push(h("div", { class: "tcb tcme", "data-noi18n": "" }, texts.filter(x => !x.startsWith("[app:")).join("\n"))); }
      else {
        if (texts.join("").trim()) out.push(h("div", { class: "tcb" }, md(texts.join("\n\n"))));
        for (const u of (m.content || []).filter(b => b.type === "tool_use" && (REG.get(b.name) || {}).write)) out.push(changeCard(u, d));
      }
    }
    return out;
  }
  function changeCard(u, d) {
    const h = ctx.h; const c = (d.changes || {})[u.id] || { status: "pending" };
    const label = { pending: "Suggested change", approved: "Approved", applied: "Done", declined: "Declined", undone: "Undone", failed: "Could not be done" }[c.status] || "";
    return h("div", { class: "card stack", style: "gap:6px;max-width:92%;border-left:4px solid var(--accent,#2346A8)" },
      h("span", { class: "lbl" }, t(label)),
      h("div", { "data-noi18n": "" }, c.summary || describe(u)),
      c.status === "pending" ? h("div", { class: "row", style: "gap:6px" },
        h("button", { class: "btn primary", type: "button", disabled: busy || null, onclick: () => decide(u.id, true) }, "Approve"),
        h("button", { class: "btn", type: "button", disabled: busy || null, onclick: () => decide(u.id, false) }, "Decline")) : null,
      c.status === "applied" && c.undo ? h("button", { class: "btn ghost", type: "button", style: "align-self:flex-start", onclick: () => undo(u.id) }, "Undo") : null);
  }
  // starting over: let the memory module keep what is worth remembering from the old conversation (one quick call)
  async function newConversation() {
    if (busy) return; const old = load().messages; save({ messages: [] }); draw();
    if (Mandapp.memory && Mandapp.memory.digest && old.length >= 4) {
      try { const added = await Mandapp.memory.digest(old); if (added.length) ctx.toast(t("Saved to the teacher's notes: {n}", { n: added.length })); draw(); } catch (e) { console.warn("memory digest", e); }
    }
  }
  const SUGGEST = ["What should I practise, based on my results?", "How do I use this app?", "What should I study today?", "Which of my words do I keep forgetting?", "Quiz me on my hard words", "Explain the difference between 了 and 过"];
  function draw() {
    if (!el || el.hidden && !busy) return; const h = ctx.h;
    const input = h("textarea", { rows: 2, placeholder: t("Ask your teacher…"), style: "flex:1;min-height:44px;resize:vertical", onkeydown: e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } } });
    if (el.dataset.draft) { input.value = el.dataset.draft; delete el.dataset.draft; }
    const send = () => { const v = input.value; if (!v.trim() || busy) return; input.value = ""; ask(v); };
    const msgs = bubbles();
    el.replaceChildren(...[
      h("div", { class: "tcclose" }, h("a", { href: "#" + backTo, class: "chip", "aria-label": t("Close the teacher") }, "✕ " + t("Close"))),
      !ctx.hasClaude() ? h("div", { class: "card note" }, ctx.sampleMsg({ code: "no_key" })) : null,
      msgs.length ? null : h("div", { class: "card stack" }, h("b", null, t("Your teacher")),
        h("div", { class: "note" }, "Ask anything about Chinese, your studies or how the app works. The teacher can see your level, your words and what you have practised. Changes, like adding words, only happen when you approve them."),
        h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, SUGGEST.map(s => h("button", { class: "chip", type: "button", onclick: () => ask(t(s)) }, s)))),
      h("div", { class: "stack", id: "tcList", style: "gap:8px" }, msgs),
      h("div", { class: "note thinking", id: "tcStatus", hidden: !status || null }, status ? t(status) : ""),
      h("label", { class: "small", style: "display:flex;gap:8px;align-items:center;align-self:flex-start" }, h("input", { type: "checkbox", checked: practice || null, onchange: e => { practice = e.target.checked; try { localStorage.setItem("mandapp-teacher-practice", practice ? "1" : "0"); } catch { } } }), h("span", null, "Practise Chinese: the teacher answers in Chinese and hints at my mistakes")),
      h("div", { class: "row tcin" }, input, h("button", { class: "btn primary", type: "button", disabled: busy || null, onclick: send }, "Send")),
      msgs.length ? h("button", { class: "btn ghost", type: "button", style: "align-self:center", onclick: newConversation }, "New conversation") : null,
      Mandapp.memory ? h("a", { href: "#memory", class: "note", style: "align-self:center" }, t("What the teacher remembers ({n})", { n: Mandapp.memory.list().length })) : null].filter(Boolean));
    requestAnimationFrame(() => { const l = el.querySelector("#tcList"); if (l && l.lastChild && (busy || msgs.length)) l.lastChild.scrollIntoView({ block: "end" }); });
  }

  const css = document.createElement("style");
  // colours come from the app's theme tokens (--surface/--fg/--accent), so light and dark both work
  css.textContent = ".tcb{font:inherit;font-size:.98rem;box-sizing:border-box;width:fit-content;height:auto;overflow-wrap:anywhere;padding:10px 12px;border-radius:14px;background:var(--surface);color:var(--fg);border:1px solid var(--line);max-width:92%;line-height:1.55;white-space:normal;scroll-margin-bottom:120px}"
    + ".tcb.tcme{align-self:flex-end;background:var(--accent);color:var(--on-accent);border-color:transparent;white-space:pre-wrap}.tcb a{font-weight:600}"
    + ".tcin{gap:6px;align-items:flex-end;position:sticky;bottom:calc(var(--tabh, 64px) + env(safe-area-inset-bottom, 0px));z-index:5;background:var(--bg);padding:8px 0;margin:0 -2px;box-shadow:0 -10px 12px -6px var(--bg)}"
    + ".tcclose{position:sticky;top:calc(6px + env(safe-area-inset-top, 0px));z-index:6;display:flex;justify-content:flex-end;margin-bottom:-4px}.tcclose .chip{text-decoration:none;font-weight:600;padding:7px 14px;background:var(--surface);border:1px solid var(--line);color:var(--fg);box-shadow:0 4px 10px -6px rgba(10,20,40,.4)}"
    + ".tfab{position:fixed;z-index:19;right:calc(14px + env(safe-area-inset-right, 0px));bottom:calc(76px + env(safe-area-inset-bottom, 0px));display:flex;align-items:center;gap:7px;height:50px;min-width:50px;box-sizing:border-box;padding:0 3px;border-radius:999px;background:var(--surface);color:var(--seal);border:2px solid var(--seal);box-shadow:0 6px 16px -6px rgba(10,20,40,.45);text-decoration:none;font-weight:600;font-size:.88rem}"
    + ".tfab i{font-style:normal;font-family:var(--han);font-weight:700;font-size:1.35rem;width:40px;height:40px;display:grid;place-items:center;flex:none}"
    + ".tfab.tip{background:var(--seal);color:#fff;padding-right:16px}.tfab.tip i{background:#fff;color:var(--seal);border-radius:50%;width:38px;height:38px;font-size:1.15rem}"
    + "@media (min-width:600px){.tfab{right:calc(50% - 280px + 14px)}}"
    + "body:has(.tfab:not([hidden])) .app{padding-bottom:calc(144px + env(safe-area-inset-bottom, 0px))}";
  document.head.append(css);

  /* The teacher lives in a round button in the bottom-right corner (not a tab, so it never looks selected). It grows into
     a "New tip" label while the teacher's comment on Home is unread; then it opens Home, otherwise the chat. Hidden in the
     chat itself and in full-screen exercises. */
  let fab = null;
  function updateFab() {
    if (!fab) { fab = document.createElement("a"); fab.className = "tfab"; fab.setAttribute("aria-label", t("Teacher")); document.body.append(fab); }
    const v = location.hash.slice(1).split("?")[0] || "hem";
    const tip = !!(Mandapp.teacherNote && Mandapp.teacherNote.hasNew()) && v !== "hem";
    fab.hidden = v === "teacher" || document.body.classList.contains("focus");
    fab.href = tip ? "#hem" : "#teacher"; fab.classList.toggle("tip", tip);
    const i = document.createElement("i"); i.textContent = "师";
    // the "Ask teacher" label only on Home (elsewhere a round button, so it never covers exercise buttons)
    fab.replaceChildren(i); if (tip || v === "hem") fab.append(document.createTextNode(tip ? t("New tip") : t("Ask teacher")));
    fab.classList.toggle("wide", tip || v === "hem");
  }
  // where Close in the chat goes back to: the page the teacher was opened from
  let backTo = location.hash.slice(1) && !location.hash.startsWith("#teacher") ? location.hash.slice(1) : "hem";
  window.addEventListener("hashchange", () => { const hsh = location.hash.slice(1); if (hsh && !hsh.startsWith("teacher")) backTo = hsh; });
  ["hashchange", "teachernote", "langchange"].forEach(e => window.addEventListener(e, () => setTimeout(updateFab, 0)));

  Mandapp.modules.register({
    id: "chat",
    views: [{ id: "teacher", title: "Teacher", render(host, qs, c) { ctx = c; el = host; host.classList.add("stack"); draw(); } }],
    init(c) { ctx = c; updateFab(); }
  });

  I18N.add("zh", { "Practise Chinese: the teacher answers in Chinese and hints at my mistakes": "练中文：老师用中文回答，并提示我的错误",
    "Teacher": "老师", "New tip": "新提示", "Ask teacher": "问老师", "Close": "关闭", "Close the teacher": "关闭老师", "Your teacher": "你的老师", "Ask your teacher…": "问问老师…", "Send": "发送", "New conversation": "新对话", "Thinking…": "思考中…",
    "Ask anything about Chinese, your studies or how the app works. The teacher can see your level, your words and what you have practised. Changes, like adding words, only happen when you approve them.": "可以问任何关于中文、学习或这个应用用法的问题。老师能看到你的水平、你的词和你练习过的内容。添加词语等修改只有在你同意后才会进行。",
    "Suggested change": "建议的修改", "Approved": "已同意", "Done": "已完成", "Declined": "已拒绝", "Undone": "已撤销", "Could not be done": "无法完成", "Approve": "同意", "Decline": "拒绝", "Undo": "撤销",
    "Approve or decline the suggested change first": "请先同意或拒绝建议的修改", "Could not undo: {e}": "无法撤销：{e}",
    "What should I study today?": "我今天应该学什么？", "What should I practise, based on my results?": "根据我的成绩，我应该练什么？", "Which of my words do I keep forgetting?": "我总是忘记哪些词？", "Quiz me on my hard words": "用我的难词考考我", "Explain the difference between 了 and 过": "解释一下“了”和“过”的区别",
    "Looking at your profile…": "正在查看你的资料…", "Looking at what you studied…": "正在查看你的学习记录…", "Looking in your word bank…": "正在查看你的词库…", "Checking the dictionary…": "正在查词典…", "Finding sentences…": "正在查找句子…",
    "I looked up a lot and ran out of steps. Ask again, a bit more narrowly.": "我查了很多，步骤用完了。请把问题问得具体一点再试。"
  });
})();
