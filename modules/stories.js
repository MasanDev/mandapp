/* Stories (#stories): graded story series for extensive reading and longer listening.
   Extensive reading of easy, interesting texts helps adult learners' reading and vocabulary (Jeon & Day 2016, a
   meta-analysis), and a term of graded readings made learners faster at reading Chinese characters (Sung & Poole).
   The point is volume at about 98 % known words, so each episode is written for the learner's known words and checked
   with Mandapp.coverage; if it comes out below 95 %, it is rewritten once with the unknown words replaced.
   A series keeps the same characters and topic ("narrow reading": the same words come back in every episode).
   Each episode: 1 Listen to the whole episode without text (longer listening, 1–3 minutes), 2 Read with tap-to-look-up,
   3 Done: the characters read are logged (Store log k:"read", shown as "characters read this week"). Next episode on demand.
   kv "stories-v1": [{ id, title, genre, topic, premise, people, summary, band, eps: [{ n, title, zh, sv, cov, read, heard, at }] }] */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "stories-v1";
  const GENRES = ["Everyday life", "Mystery", "Romance", "Workplace", "Science fiction", "History", "Food and travel", "Comedy"];
  let ctx = null, S = null;
  const load = async () => { if (!S) { try { S = (await ctx.kv.get(KEY)) || []; } catch { S = []; } } return S; };
  const save = () => ctx.kv.set(KEY, S).catch(() => { });
  const han = s => [...String(s || "")].filter(c => /[㐀-鿿]/.test(c)).length;
  // names of the series' characters count as known (they are explained in the cast list)
  const names = se => (se.people || []).map(x => (String(x).match(/^[㐀-鿿·]+/) || [""])[0]).flatMap(n => n ? [n, n.slice(1), n.slice(0, 1), "小" + n.slice(-1), "老" + n.slice(0, 1)] : []).filter(Boolean);
  const str = (v, n) => String(v == null ? "" : v).slice(0, n);

  async function readThisWeek() {
    let logs = {}; try { logs = await ctx.Store.allLogs(); } catch { }
    const wk = Date.now() - 7 * 864e5; let n = 0, all = 0;
    for (const d of Object.keys(logs)) for (const e of (logs[d].entries || [])) if (e.k === "read" && e.n) { all += e.n; if (e.t >= wk) n += e.n; }
    return { week: n, all };
  }
  const levelLine = () => { try { const L = Mandapp.level.get(); return "The learner's level is about " + (Mandapp.level.name ? Mandapp.level.name(L.band) : "HSK " + L.band) + " (new HSK 3.0 scale)."; } catch { return ""; } };
  async function writeEpisode(se, extra) {
    const known = typeof knownSample === "function" ? knownSample(200) : [];
    const n = se.eps.length + 1;
    const j = await ctx.claude(`You write a graded story series in Simplified Chinese for one Mandarin learner's extensive reading and listening. ${ctx.profileSummary()}. ${levelLine()}
Series: «${se.title}» (${se.genre}${se.topic ? ", topic: " + se.topic : ""}). Premise: ${se.premise}
Characters: ${(se.people || []).join("; ")}
${se.eps.length ? "Story so far: " + se.summary : "This is episode 1: introduce the main characters and the situation."}
Write episode ${n}: 250–400 characters, a complete scene with something happening and a small hook at the end. Natural written Chinese for a story, with dialogue in spoken Chinese.
The text must be easy: at least 98 % of the words should be words the learner already knows, at or below their level, so they can read it without a dictionary. Reuse the series' words and names; at most 3–5 new words, each made clear by context.${known.length ? " Words the learner knows include: " + known.join("、") + "." : ""}${extra || ""}
Also give an English translation, a title for the episode, and an updated "story so far" summary in English (at most 80 words, covering all episodes).
Answer only with JSON: {"title":"Chinese title","zh":"...","sv":"English translation","summary":"..."}`, { modelTier: "default" });
    if (!j || !j.zh) throw { code: "invalid_json" };
    return { n, title: str(j.title, 40), zh: str(j.zh, 900), sv: str(j.sv, 2400), summary: str(j.summary, 700) };
  }
  async function addEpisode(se, note) {
    if (note) note.textContent = t("Generating episode {n}…", { n: se.eps.length + 1 });
    let ep = await writeEpisode(se);
    let cov = Mandapp.coverage ? Mandapp.coverage.of(ep.zh, names(se)) : null;
    if (cov && cov.ready && cov.pct < 0.95 && cov.unknown.length) {
      if (note) note.textContent = t("Too many new words ({p} % known). Making it easier…", { p: Math.round(cov.pct * 100) });
      try { const e2 = await writeEpisode(se, Mandapp.coverage.avoidLine(cov.unknown)); const c2 = Mandapp.coverage.of(e2.zh, names(se)); if (c2.pct >= cov.pct) { ep = e2; cov = c2; } } catch { }
    }
    se.summary = ep.summary || se.summary;
    se.eps.push({ n: ep.n, title: ep.title, zh: ep.zh, sv: ep.sv, cov: cov && cov.ready ? Math.round(cov.pct * 100) : null, at: Date.now() });
    await save(); return se.eps[se.eps.length - 1];
  }
  async function createSeries(genre, topic, note) {
    note.textContent = t("Generating the series…");
    const j = await ctx.claude(`Plan a graded story series in Simplified Chinese for one Mandarin learner's extensive reading. ${ctx.profileSummary()}. ${levelLine()}
Genre: ${genre}.${topic ? " Every episode stays close to this topic, so the same words come back: " + topic + "." : ""} Make it something an adult would want to keep reading, set in today's China unless the genre says otherwise.
Give a Chinese series title, a premise in English (2–3 sentences) and 2–4 main characters (Chinese name, then a few English words on who they are).
Answer only with JSON: {"title":"...","premise":"...","people":["王丽 – a nurse in Chengdu, 28"]}`, { modelTier: "default" });
    if (!j || !j.title) throw { code: "invalid_json" };
    let band = 4; try { band = Mandapp.level.get().band; } catch { }
    const se = { id: "st" + Date.now().toString(36), title: str(j.title, 40), genre, topic: str(topic, 80), premise: str(j.premise, 500), people: (Array.isArray(j.people) ? j.people : []).slice(0, 4).map(x => str(x, 80)), summary: "", band, eps: [], at: Date.now() };
    S.unshift(se); await save();
    await addEpisode(se, note);
    return se;
  }

  async function render(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    // a new series, episode or page starts at the top (tester feedback #13: a new episode opened at the bottom)
    if (el.dataset.qs !== String(qs || "")) { el.dataset.qs = String(qs || ""); window.scrollTo(0, 0); }
    const p = new URLSearchParams(qs || ""); const id = p.get("q"), epN = +p.get("ep") || 0;
    const se = id && S.find(x => x.id === id);
    if (se && epN) return episodeView(el, c, se, se.eps.find(e => e.n === epN));
    if (se) return seriesView(el, c, se);
    const R = await readThisWeek();
    const note = h("div", { class: "note" });
    const topic = h("input", { type: "text", placeholder: t("Optional: a topic for every episode (e.g. cooking, startups, a hospital)"), "data-noi18n": "" });
    let genre = GENRES[0];
    // the learner's interests as one-tap topics (modules/interests.js)
    const myInt = Mandapp.interests ? Mandapp.interests.ids() : [];
    const intChips = myInt.length ? h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, myInt.map(id => h("button", { type: "button", class: "chip", onclick: () => { topic.value = Mandapp.interests.LIST.find(x => x.id === id).en; } }, Mandapp.interests.label(id)))) : null;
    const chips = h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" });
    const drawChips = () => chips.replaceChildren(...GENRES.map(g => h("button", { type: "button", class: "chip" + (g === genre ? " on" : ""), onclick: () => { genre = g; drawChips(); } }, g)));
    drawChips();
    const go = h("button", { class: "btn primary", type: "button", disabled: !c.hasClaude() || null, onclick: async () => {
      go.disabled = true; await c.loadDict().catch(() => { });
      try { const s2 = await createSeries(genre, topic.value.trim(), note); location.hash = "#stories?q=" + s2.id + "&ep=1"; }
      catch (e) { note.textContent = c.sampleMsg(e); go.disabled = false; }
    } }, "Start a new series");
    el.replaceChildren(...[
      h("div", { class: "subhead" }, h("a", { href: "#listen" }, "‹ " + t("Practice"))),
      h("div", { class: "note" }, "Easy stories in episodes, written for the words you know (about 98 % known), so you can read a lot without a dictionary. Hear each episode first, then read it. Reading a lot of easy text is how vocabulary and reading speed grow."),
      h("div", { class: "tiles2" }, h("div", { class: "tile" }, h("b", null, String(R.week)), t("characters read this week")), h("div", { class: "tile" }, h("b", null, String(R.all)), t("characters read in total"))),
      S.length ? h("div", { class: "lbl" }, "Your series") : null,
      ...S.map(x => { const last = x.eps[x.eps.length - 1]; const unread = x.eps.find(e => !e.read);
        return h("a", { class: "card scrow", href: "#stories?q=" + x.id + (unread ? "&ep=" + unread.n : "") },
          h("div", { style: "min-width:0;flex:1" }, h("b", { class: "zh", "data-noi18n": "" }, x.title), " ", h("span", { class: "note" }, t(x.genre)),
            h("div", { class: "note" }, t("{n} episodes", { n: x.eps.length }) + (unread ? " · " + t("next: episode {n}", { n: unread.n }) : last ? " · " + t("all read") : ""))), h("span", { class: "muted" }, "›")); }),
      h("div", { class: "card stack" }, h("b", null, "New series"), c.hasClaude() ? null : h("div", { class: "banner" }, c.sampleMsg({ code: "no_key" })), h("div", { class: "lbl" }, "Genre"), chips, topic, intChips, go, note)
    ].filter(Boolean));
  }
  function seriesView(el, c, se) {
    const h = c.h; const note = h("div", { class: "note" });
    const more = h("button", { class: "btn primary", type: "button", disabled: !c.hasClaude() || null, onclick: async () => { more.disabled = true; await c.loadDict().catch(() => { }); try { const e = await addEpisode(se, note); location.hash = "#stories?q=" + se.id + "&ep=" + e.n; } catch (e) { note.textContent = c.sampleMsg(e); more.disabled = false; } } }, t("Write episode {n}", { n: se.eps.length + 1 }));
    el.replaceChildren(
      h("div", { class: "subhead" }, h("a", { href: "#stories" }, "‹ " + t("Stories"))),
      h("div", { class: "card stack", style: "gap:4px" }, h("b", { class: "zh", style: "font-size:1.3rem", "data-noi18n": "" }, se.title), h("div", { class: "note", "data-noi18n": "" }, se.premise), se.people.length ? h("div", { class: "small", "data-noi18n": "" }, se.people.join(" · ")) : null, se.topic ? h("div", { class: "note" }, t("Topic: {t}", { t: se.topic })) : null),
      h("div", { class: "card", style: "padding:4px 14px" }, se.eps.map(e => h("a", { class: "scrow hrow", href: "#stories?q=" + se.id + "&ep=" + e.n, style: "padding:10px 0" },
        h("div", { style: "min-width:0;flex:1" }, h("span", null, e.read ? "✓ " : ""), h("b", null, t("Episode {n}", { n: e.n })), " ", h("span", { class: "zh", "data-noi18n": "" }, e.title), h("div", { class: "note" }, han(e.zh) + " " + t("characters") + (e.cov != null ? " · " + t("{p} % known when written", { p: e.cov }) : ""))), h("span", { class: "muted" }, "›")))),
      h("div", { class: "row" }, more), note,
      h("div", { class: "row", style: "justify-content:space-between" }, h("a", { class: "btn ghost", href: "#stories" }, "‹ " + t("Stories")), h("button", { class: "btn ghost", type: "button", onclick: async () => { if (!confirm(t("Delete this series?"))) return; S = S.filter(x => x !== se); await save(); location.hash = "#stories"; } }, "Delete")));
  }
  function episodeView(el, c, se, ep) {
    const h = c.h; if (!ep) { location.hash = "#stories?q=" + se.id; return; }
    let stage = ep.read ? "read" : (localStorage.getItem("story-skip-listen") === "1" ? "read" : "listen");
    // "Play the episode" becomes "Play over" after the first play (tester feedback mandapp-tester#8)
    const skipOn = () => { try { return localStorage.getItem("story-skip-listen") === "1"; } catch { return false; } };
    const draw = () => {
      // the three steps of an episode; Listen and Read can always be opened again (tester feedback #11, #12)
      const stepBtn = (k, i) => {
        const label = (i + 1) + " " + t({ listen: "Listen", read: "Read", done: "Done" }[k]) + (k === "done" && ep.read ? " ✓" : "");
        const can = k !== "done" || ep.read;
        return can && k !== stage ? h("button", { class: "chip", type: "button", onclick: () => { stage = k === "done" ? "read" : k; draw(); window.scrollTo(0, 0); } }, label) : h("span", { class: "chip" + (k === stage ? " on" : ""), style: can ? "" : "opacity:.55" }, label);
      };
      const head = h("div", { class: "card stack", style: "gap:4px" }, h("div", { class: "lbl" }, h("span", { "data-noi18n": "" }, se.title), " · " + t("Episode {n}", { n: ep.n })), h("b", { class: "zh", style: "font-size:1.2rem", "data-noi18n": "" }, ep.title),
        h("div", { class: "row", style: "gap:4px;flex-wrap:wrap;align-items:center" }, h("span", { class: "small muted" }, t("Steps:")), ...["listen", "read", "done"].map(stepBtn)),
        h("div", { class: "note" }, t("First hear the whole episode, then read it, then mark it as read. Tap a step to go back to it.")));
      const topBack = h("div", { class: "subhead" }, h("a", { href: "#stories?q=" + se.id }, "‹ " + t("All episodes")));
      const pauseBtn = () => h("button", { class: "btn", type: "button", onclick: ev => { const V = Mandapp.voice; let ok = false; if (V && V.pauseToggle) ok = V.pauseToggle(); else { try { if (speechSynthesis.speaking) { speechSynthesis.paused ? speechSynthesis.resume() : speechSynthesis.pause(); ok = true; } } catch { } }
        if (ok) { const paused = V && V.isPaused ? V.isPaused() : speechSynthesis.paused; ev.currentTarget.textContent = "\u23EF\uFE0E " + t(paused ? "Resume" : "Pause"); } } }, "\u23EF\uFE0E " + t("Pause"));
      const body = [];
      if (stage === "listen") {
        body.push(h("div", { class: "card stack" },
          h("div", { class: "note" }, t("Listen to the whole episode without the text ({n} characters, about {m} min). Try to follow the story; it is fine to miss words.", { n: han(ep.zh), m: Math.max(1, Math.round(han(ep.zh) / 200)) })),
          h("div", { class: "row" }, h("button", { class: "btn primary", type: "button", onclick: ev => { c.speak(ep.zh); ep.heard = (ep.heard || 0) + 1; save(); ev.currentTarget.textContent = "↺ " + t("Play over"); } }, ep.heard ? "↺ " + t("Play over") : "▶ " + t("Play the episode")), pauseBtn(), h("button", { class: "btn", type: "button", onclick: () => { try { speechSynthesis.cancel(); } catch { } try { Mandapp.voice && Mandapp.voice.stop(); } catch { } } }, "■ " + t("Stop"))),
          h("div", { class: "lbl" }, "How much did you follow?"),
          h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, [[1, "Almost nothing"], [2, "Some of it"], [3, "The main story"], [4, "Nearly all"]].map(([r, l]) => h("button", { class: "chip", type: "button", onclick: () => { ep.follow = r; save(); try { ctx.Store.appendLog({ k: "story", h: se.title + " " + ep.n, r, t: Date.now() }); } catch { } stage = "read"; draw(); } }, l))),
          h("label", { class: "small", style: "display:flex;gap:8px;align-items:center" }, h("input", { type: "checkbox", checked: skipOn() || null, onchange: e => { try { localStorage.setItem("story-skip-listen", e.target.checked ? "1" : "0"); } catch { } } }), h("span", null, "Skip listening and start with the text next time"))));
      } else {
        const tr = h("details", { class: "ctx" }, h("summary", { class: "small" }, "English translation"), h("div", { class: "small", "data-noi18n": "", style: "white-space:pre-wrap" }, ep.sv));
        body.push(h("div", { class: "card stack" },
          !ep.read && skipOn() ? h("div", { class: "note" }, t("Listening first is turned off."), " ", h("button", { class: "chip", type: "button", onclick: () => { try { localStorage.setItem("story-skip-listen", "0"); } catch { } stage = "listen"; draw(); } }, t("Turn it back on"))) : null,
          h("div", { class: "row" }, h("button", { class: "chip", type: "button", onclick: () => c.speak(ep.zh) }, "▶ " + t("Play")), h("button", { class: "chip", type: "button", onclick: () => { const V = Mandapp.voice; if (V && V.pauseToggle) V.pauseToggle(); else { try { speechSynthesis.paused ? speechSynthesis.resume() : speechSynthesis.pause(); } catch { } } } }, "\u23EF\uFE0E " + t("Pause")), c.SK && c.SK() && c.SK().shadowTexts && Mandapp.shadowTexts ? h("button", { class: "chip", type: "button", onclick: () => c.SK().shadowTexts(Mandapp.shadowTexts.split(ep.zh).map(zh => ({ zh })), { title: se.title.slice(0, 20) + " " + ep.n, source: "gen" }) }, "说 " + t("Shadow it")) : null),
          h("div", { class: "note" }, "Tap a word you do not know to look it up. Try to read on without stopping; guess from context."),
          h("div", { class: "storytext", lang: "zh-CN" }, ...String(ep.zh).split(/\n+/).map(par => h("p", null, c.zhText(par)))),
          tr, Mandapp.coverage ? Mandapp.coverage.block(ep.zh, 0.98, names(se)) : null));
        if (!ep.read) body.push(h("button", { class: "btn primary block", type: "button", onclick: async () => {
          ep.read = Date.now(); await save();
          try { ctx.Store.appendLog({ k: "read", h: se.title + " " + ep.n, n: han(ep.zh), t: Date.now() }); } catch { }
          Mandapp.activity.record("story"); stage = "done"; draw();
        } }, "I have read it"));
      }
      if (stage === "done" || ep.read) {
        const next = se.eps.find(e => e.n === ep.n + 1); const note = h("div", { class: "note" });
        body.push(h("div", { class: "card stack" }, stage === "done" ? h("div", { class: "ok" }, t("+{n} characters read.", { n: han(ep.zh) })) : null,
          next ? h("a", { class: "btn primary", href: "#stories?q=" + se.id + "&ep=" + next.n }, t("Episode {n}", { n: next.n }) + " ›")
            : h("button", { class: "btn primary", type: "button", disabled: !c.hasClaude() || null, onclick: async ev => { ev.currentTarget.disabled = true; await c.loadDict().catch(() => { }); try { const e = await addEpisode(se, note); location.hash = "#stories?q=" + se.id + "&ep=" + e.n; } catch (e) { note.textContent = c.sampleMsg(e); ev.currentTarget.disabled = false; } } }, t("Write episode {n}", { n: ep.n + 1 })), note));
      }
      body.push(h("a", { class: "btn ghost", href: "#stories?q=" + se.id }, "‹ " + t("All episodes")));
      el.replaceChildren(topBack, head, ...body);
    };
    draw();
  }

  Mandapp.modules.register({
    id: "stories",
    views: [{ id: "stories", title: "Stories", tab: "listen", render }],
    activities: [{ type: "story", label: "Stories (read an episode)", unit: "episodes", href: "#stories", perMin: 0.12, weight: 1, focus: ["reading", "listening"] }],
    init(c) { ctx = c; }
  });
  Mandapp.stories = { list: async () => { await load(); return S; } };
  const css = document.createElement("style");
  css.textContent = ".storytext{font-size:1.25rem;line-height:2.1}.storytext p{margin:0 0 .6em}";
  document.head.append(css);
  I18N.add("zh", {
    "Steps:": "步骤：", "First hear the whole episode, then read it, then mark it as read. Tap a step to go back to it.": "先听完整集，再阅读，最后标记为已读。点步骤可以回到那一步。",
    "Pause": "暂停", "Resume": "继续", "Listening first is turned off.": "“先听”已关闭。", "Turn it back on": "重新打开",
    "Stories": "故事", "Stories (read an episode)": "故事（读一集）", "Everyday life": "日常生活", "Mystery": "悬疑", "Romance": "爱情", "Workplace": "职场", "Science fiction": "科幻", "History": "历史", "Food and travel": "美食和旅行", "Comedy": "喜剧",
    "Easy stories in episodes, written for the words you know (about 98 % known), so you can read a lot without a dictionary. Hear each episode first, then read it. Reading a lot of easy text is how vocabulary and reading speed grow.": "按你认识的词写的分集简单故事（约 98% 认识），不用词典也能多读。每集先听再读。多读简单的文字，词汇量和阅读速度才会增长。",
    "characters read this week": "本周读的字数", "characters read in total": "总共读的字数", "Your series": "你的系列", "{n} episodes": "{n} 集", "next: episode {n}": "下一集：第 {n} 集", "all read": "都读完了",
    "New series": "新系列", "Genre": "类型", "Optional: a topic for every episode (e.g. cooking, startups, a hospital)": "可选：每集的话题（比如做饭、创业、医院）", "Start a new series": "开始新系列",
    "Generating the series…": "正在生成系列…", "Generating episode {n}…": "正在生成第 {n} 集…", "Too many new words ({p} % known). Making it easier…": "生词太多（认识 {p}%）。正在改简单…",
    "Write episode {n}": "写第 {n} 集", "Topic: {t}": "话题：{t}", "Episode {n}": "第 {n} 集", "characters": "字", "{p} % known when written": "写的时候认识 {p}%", "Delete this series?": "删除这个系列？",
    "Listen": "听", "Read": "读", "Done": "完成", "Listen to the whole episode without the text ({n} characters, about {m} min). Try to follow the story; it is fine to miss words.": "不看文字听完整集（{n} 字，约 {m} 分钟）。尽量跟上故事；漏掉一些词没关系。",
    "Play the episode": "播放这一集", "Stop": "停止", "How much did you follow?": "你听懂了多少？", "Almost nothing": "几乎没懂", "Some of it": "懂了一些", "The main story": "主要情节", "Nearly all": "差不多全懂",
    "Skip listening and start with the text next time": "下次跳过听，直接看文字", "English translation": "英文翻译", "Tap a word you do not know to look it up. Try to read on without stopping; guess from context.": "不认识的词点一下就能查。尽量不停地读下去；根据上下文猜。",
    "Play": "播放", "Shadow it": "跟读", "I have read it": "我读完了", "+{n} characters read.": "+{n} 字已读。", "All episodes": "所有集",
    "Graded stories, heard first, then read": "分级故事，先听后读"
  });
})();
