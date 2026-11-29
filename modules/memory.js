/* The teacher's memory: short notes about the learner that carry over between conversations (step 5).
   Notes come from the teacher (save_note tool during a chat, and a short summary when you start a new conversation).
   They are stored only in this browser, go into every Claude prompt through profileSummary(), and you can see and
   delete them at #memory. At most 40 notes of 200 characters; the oldest are dropped first. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "mandapp-memory-v1", MAX = 40, LEN = 200;
  let ctx = null;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
  const save = a => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(-MAX))); } catch { } };
  const norm = s => String(s || "").replace(/\s+/g, " ").trim().slice(0, LEN);

  const M = Mandapp.memory = {
    list: load,
    add(text, source) {
      const s = norm(text); if (s.length < 4) return null; const a = load();
      if (a.some(n => n.text.toLowerCase() === s.toLowerCase())) return null;
      const n = { id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: s, date: Mandapp.activity.day(), source: source || "teacher" };
      a.push(n); save(a); return n;
    },
    remove(id) { save(load().filter(n => n.id !== id)); },
    clear() { save([]); },
    summary() { const a = load(); return a.length ? a.map(n => n.text).join(" · ") : ""; },
    // when a conversation ends: ask the fast model what is worth remembering (max 3 new notes)
    async digest(messages) {
      if (!ctx || !ctx.hasClaude()) return [];
      const lines = [];
      for (const m of messages) for (const b of m.content || []) if (b.type === "text" && !b.text.startsWith("[app:")) lines.push((m.role === "user" ? "Learner: " : "Teacher: ") + b.text.slice(0, 600));
      if (lines.length < 2) return [];
      const j = await ctx.claude(`Here is a conversation between a Chinese learner and their teacher in a study app.
Notes the teacher already has: ${M.summary() || "none"}.
Write at most 3 NEW short notes (one sentence each, English) worth remembering for future lessons: lasting preferences, recurring mistakes or confusions, goals, life context that helps pick topics. Skip anything already in the notes, one-off questions and anything sensitive (health, money, relationships, other people's details). If nothing is worth keeping, return an empty list.
Conversation:
${lines.join("\n").slice(-12000)}
Answer only with JSON: {"notes":["..."]}`, { modelTier: "quick" });
      return ((j && j.notes) || []).slice(0, 3).map(s => M.add(s, "summary")).filter(Boolean);
    }
  };

  // tools for the teacher chat
  if (Mandapp.teacherTools) {
    Mandapp.teacherTools.register({ name: "get_notes", status: "Reading my notes…", description: "Read your notes about the learner from earlier conversations (preferences, recurring mistakes, goals, context). Read them at the start of a conversation.", input_schema: { type: "object", properties: {}, additionalProperties: false },
      run: () => ({ notes: load().map(n => ({ text: n.text, date: n.date })) }) });
    Mandapp.teacherTools.register({ name: "save_note", status: "Making a note…", description: `Save one short note about the learner for future conversations (max ${LEN} characters, English): a lasting preference, recurring mistake, goal or useful context. Do not save one-off questions or sensitive details (health, money, relationships, other people). The learner can see and delete notes.`, input_schema: { type: "object", properties: { note: { type: "string" } }, required: ["note"], additionalProperties: false },
      run: ({ note }) => { const n = M.add(note, "teacher"); return n ? { saved: n.text } : { saved: false, reason: "too short or already noted" }; } });
  }

  function view(el, qs, c) {
    ctx = c; const h = c.h; el.classList.add("stack"); const a = load().slice().reverse();
    el.replaceChildren(...[
      h("div", { class: "note" }, t("What your teacher remembers about you between conversations. It is only stored in this browser and is sent to Claude with your questions. Delete anything you do not want it to use.")),
      a.length ? h("div", { class: "hlist" }, a.map(n => h("div", { class: "hrow row", style: "justify-content:space-between;align-items:flex-start;gap:8px" },
        h("div", null, h("div", { "data-noi18n": "" }, n.text), h("small", { class: "note" }, n.date)),
        h("button", { class: "chip", type: "button", "aria-label": t("Delete"), onclick: () => { M.remove(n.id); view(el, qs, c); } }, "×")))) : h("div", { class: "card note" }, t("Nothing yet. Your teacher makes notes as you talk.")),
      a.length ? h("button", { class: "btn ghost", type: "button", style: "align-self:center", onclick: e => { if (e.target.dataset.arm) { M.clear(); view(el, qs, c); } else { e.target.dataset.arm = 1; e.target.textContent = t("Tap again to delete everything"); } } }, "Forget everything") : null,
      h("a", { class: "btn", href: "#teacher", style: "text-decoration:none;text-align:center" }, "‹ " + t("Teacher"))
    ].filter(Boolean));
  }

  Mandapp.modules.register({ id: "memory", views: [{ id: "memory", title: "Teacher's notes", tab: "chat", render: view }], init(c) { ctx = c; } });
  I18N.add("zh", {
    "Teacher's notes": "老师的笔记", "Reading my notes…": "正在看笔记…", "Making a note…": "正在记笔记…",
    "What your teacher remembers about you between conversations. It is only stored in this browser and is sent to Claude with your questions. Delete anything you do not want it to use.": "老师在不同对话之间记住的关于你的信息。只保存在这个浏览器里，并会随你的问题发送给 Claude。不想让老师使用的内容可以删除。",
    "Nothing yet. Your teacher makes notes as you talk.": "还没有。老师会在你们聊天时做笔记。", "Forget everything": "全部忘记", "Tap again to delete everything": "再点一次全部删除",
    "What the teacher remembers ({n})": "老师记住的内容（{n}）", "Saved to the teacher's notes: {n}": "已记入老师的笔记：{n}"
  });
})();
