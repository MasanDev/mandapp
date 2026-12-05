/* Difficulty: how hard generated Chinese should be. The base is the learner's level (Mandapp.level.get().band from
   modules/level.js when it exists, else profile.placement.level or profile.level such as "HSK 4"); on top of that the learner (or the teacher) picks Easy / Medium / Hard per area.
   - Medium = at the learner's level or slightly above (about 95 % known words, i+1). Easy = a bit below. Hard = clearly above.
   - Areas: shadow (generated shadowing texts), listen (Listen first), topic (Quick topic), scene (Scenes). Stored in
     localStorage "mandapp-difficulty-v1" as { area: "easy" | "medium" | "hard" }.
   - Mandapp.difficulty.prompt(area) is a sentence to put in a Claude prompt; Mandapp.difficulty.picker(area) is the Easy/Medium/Hard control.
   - Teacher tool set_difficulty changes it (with the learner's approval). */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "mandapp-difficulty-v1";
  const LEVELS = ["easy", "medium", "hard"];
  const AREAS = { shadow: "Shadowing texts", listen: "Listen first", topic: "Quick topic", scene: "Scenes" };
  const NAME = { easy: "Easy", medium: "Medium", hard: "Hard" };
  const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { } window.dispatchEvent(new CustomEvent("difficulty")); };
  const get = area => { const v = load()[area]; return LEVELS.includes(v) ? v : "medium"; };
  const set = (area, v) => { if (!LEVELS.includes(v)) return; const o = load(); if (area === "all") Object.keys(AREAS).forEach(a => o[a] = v); else if (AREAS[area]) o[area] = v; save(o); };
  const all = () => Object.fromEntries(Object.keys(AREAS).map(a => [a, get(a)]));

  // the learner's HSK 3.0 level as a number 1–7 (7 = HSK 7–9), from the placement test; default 4
  function base() {
    try { if (Mandapp.level && Mandapp.level.get) { const L = Mandapp.level.get(); if (L && L.band != null) return Math.max(1, Math.min(7, Math.round(L.band) || 1)); } } catch { }
    let p = {}; try { p = (Mandapp.app && Mandapp.app.profile && Mandapp.app.profile()) || {}; } catch { }
    let n = p.placement && +p.placement.level;
    if (!n) { const m = String(p.level || "").match(/(\d)/); n = m ? +m[1] : 0; }
    return Math.max(1, Math.min(7, Math.round(n) || 4));
  }
  const hskName = n => n >= 7 ? "HSK 7–9" : "HSK " + Math.max(1, n);
  // cumulative vocabulary of each HSK 3.0 level (2025 syllabus); models know HSK 2.0 better, so prompts say the size
  const WORDS = [0, 300, 500, 1000, 2000, 3600, 5400, 11000];
  const scale = b => ` (new HSK 3.0 scale; ${hskName(b)} ≈ ${WORDS[Math.max(1, Math.min(7, b))].toLocaleString("en")} words)`;
  const hsk = area => { const b = base(), d = get(area); return Math.max(1, Math.min(7, b + (d === "easy" ? -1 : d === "hard" ? 1 : 0))); };
  function prompt(area) {
    const b = base(), d = get(area), n = hsk(area);
    if (d === "easy") return `Difficulty: easy. The learner is at about ${hskName(b)}; pitch the Chinese a little below that, at about ${hskName(n)}${scale(n)}: short, clear sentences, almost only words they know (about 98 % known), no rare words or idioms.`;
    if (d === "hard") return `Difficulty: hard. The learner is at about ${hskName(b)}; pitch the Chinese clearly above that, at about ${hskName(n)}${scale(n)}: longer and more natural sentences, more new words and some idiomatic language, but still understandable from context.`;
    return `Difficulty: medium. The learner is at about ${hskName(b)}${scale(b)}; pitch the Chinese at that level or slightly above (about 95 % known words, a few new words that the context makes clear).`;
  }
  // the Easy / Medium / Hard control; onChange(level) runs after a change
  function picker(area, onChange) {
    const h = Mandapp.app.h;
    const box = h("div", { class: "lvlpick", role: "group", "aria-label": t("Difficulty") });
    const draw = () => {
      const cur = get(area);
      box.replaceChildren(h("span", { class: "small muted" }, t("Difficulty")),
        h("div", { class: "segctl" }, LEVELS.map(l => h("button", { type: "button", class: "chip" + (cur === l ? " on" : ""), "aria-pressed": cur === l ? "true" : "false", onclick: () => { set(area, l); draw(); if (onChange) onChange(l); } }, t(NAME[l])))),
        h("span", { class: "small muted", "data-noi18n": "" }, "≈ " + hskName(hsk(area))));
    };
    draw(); return box;
  }

  Mandapp.difficulty = { base, hsk, hskName, get, set, all, prompt, picker, LEVELS, AREAS };
  Mandapp.modules.register({ id: "difficulty" });

  if (Mandapp.teacherTools) {
    Mandapp.teacherTools.register({
      name: "set_difficulty", write: true,
      description: "Set how hard the app's auto-generated Chinese is (Easy = a bit below the learner's level, Medium = at the level or slightly above, Hard = clearly above). Area: shadow (generated shadowing texts), listen (Listen first), topic (Quick topic), scene (Scenes), or all. The base level itself comes from the placement test and cannot be changed here. Requires approval.",
      input_schema: { type: "object", properties: { area: { type: "string", enum: ["all", "shadow", "listen", "topic", "scene"] }, level: { type: "string", enum: LEVELS } }, required: ["area", "level"], additionalProperties: false },
      describe(i) { return t("Difficulty of generated texts ({a}): {l}", { a: i.area === "all" ? t("everywhere") : t(AREAS[i.area] || i.area), l: t(NAME[i.level] || i.level) }); },
      async apply(i) {
        if (!LEVELS.includes(i.level) || !(i.area === "all" || AREAS[i.area])) throw new Error("unknown area or level");
        const prev = all(); set(i.area, i.level);
        return { result: { difficulty: all(), baseLevel: hskName(base()) }, undo: { prev } };
      },
      async revert(u) { const o = load(); Object.assign(o, (u && u.prev) || {}); save(o); }
    });
  }

  I18N.add("zh", {
    "Difficulty": "难度", "Easy": "简单", "Medium": "中等", "Hard": "难",
    "Shadowing texts": "跟读短文", "everywhere": "全部", "Difficulty of generated texts ({a}): {l}": "生成内容的难度（{a}）：{l}"
  });
})();
