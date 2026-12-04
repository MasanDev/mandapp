/* Speak freely (#fluency): fluency practice without pronunciation verdicts.
   4/3/2: tell the same thing three times with less time each round (4, 3, 2 minutes, or 2/1.5/1). Repeating the same
   content under time pressure made speech faster and more fluent, and the gain carried over to new topics
   (Nation 1989; de Jong & Perfetti 2011). Retell: hear a short story at your level, retell it twice in 2 minutes and tick
   the key points you got in.
   Measures come from the microphone level only, no speech recognition: speaking time vs pauses, number of pauses of
   0.4 s or longer, and an estimate of syllables per second from peaks in loudness (roughly 3–5 in native Mandarin; it can
   be off by 20 %, so compare rounds with each other, not with a norm). Results kept in kv "fluency-v1".
   Mandapp.rec: a small recorder with these measures, also used by the voice diary. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "fluency-v1";
  const TOPICS = ["Your weekend", "Your job or studies", "Where you grew up", "A trip you remember", "Your favourite food", "A film or series you like", "Your daily routine"];
  let ctx = null, F = null;
  const load = async () => { if (!F) { try { F = (await ctx.kv.get(KEY)) || []; } catch { F = []; } } return F; };
  const save = () => ctx.kv.set(KEY, F.slice(0, 60)).catch(() => { });

  /* ---------- recorder with level-based measures ---------- */
  function measures(db, hop) {
    const n = db.length; if (n < 10) return { dur: n * hop, speech: 0, ratio: 0, pauses: 0, rate: 0, artic: 0, peaks: 0 };
    const sorted = db.slice().sort((a, b) => a - b); const floor = sorted[Math.floor(n * 0.15)]; const top = sorted[Math.floor(n * 0.95)];
    const thr = Math.max(floor + 10, top - 30, -60);
    const on = db.map(v => v > thr);
    // bridge very short gaps (< 120 ms) inside words
    const g = Math.round(0.12 / hop); for (let i = 0; i < n; i++) if (!on[i]) { let j = i; while (j < n && !on[j]) j++; if (i > 0 && j < n && j - i <= g) for (let k = i; k < j; k++) on[k] = true; i = j; }
    const first = on.indexOf(true), last = on.lastIndexOf(true); if (first < 0) return { dur: n * hop, speech: 0, ratio: 0, pauses: 0, rate: 0, artic: 0, peaks: 0 };
    let speech = 0, pauses = 0; const minP = Math.round(0.4 / hop);
    for (let i = first; i <= last; i++) { if (on[i]) { speech++; continue; } let j = i; while (j <= last && !on[j]) j++; if (j - i >= minP) pauses++; i = j - 1; }
    // syllable nuclei: local maxima of the smoothed level, 4 dB above the dip before them, at least 110 ms apart
    const sm = db.map((v, i) => (db[Math.max(0, i - 1)] + v + db[Math.min(n - 1, i + 1)]) / 3);
    const minD = Math.round(0.11 / hop); let peaks = 0, lastPk = -1e9, dip = Infinity;
    for (let i = 1; i < n - 1; i++) {
      dip = Math.min(dip, sm[i]);
      if (on[i] && sm[i] >= sm[i - 1] && sm[i] > sm[i + 1] && sm[i] - dip >= 4 && i - lastPk >= minD) { peaks++; lastPk = i; dip = sm[i]; }
    }
    const span = (last - first + 1) * hop; const sp = speech * hop;
    return { dur: n * hop, span, speech: sp, ratio: span ? sp / span : 0, pauses, peaks, rate: span ? peaks / span : 0, artic: sp ? peaks / sp : 0 };
  }
  async function startRec(onLevel) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC(); const src = ac.createMediaStreamSource(stream);
    const an = ac.createAnalyser(); an.fftSize = 1024; src.connect(an); const buf = new Float32Array(an.fftSize);
    const hop = 0.02; const db = [];
    const timer = setInterval(() => { an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; const v = 10 * Math.log10(s / buf.length + 1e-10); db.push(v); if (onLevel) onLevel(v); }, hop * 1000);
    const chunks = []; let mr = null; try { mr = new MediaRecorder(stream); mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); }; mr.start(); } catch { }
    const t0 = Date.now();
    return {
      async stop() {
        clearInterval(timer);
        const blob = await new Promise(res => { if (!mr || mr.state === "inactive") return res(null); mr.onstop = () => res(new Blob(chunks, { type: mr.mimeType || "audio/webm" })); mr.stop(); });
        stream.getTracks().forEach(tr => tr.stop()); try { ac.close(); } catch { }
        return { blob, secs: (Date.now() - t0) / 1000, m: measures(db, hop) };
      }
    };
  }
  Mandapp.rec = { start: startRec, measures };

  /* ---------- view ---------- */
  let S = null;   // the running session: { mode, topic, plan: [secs], rounds: [{ m, url, points }], story }
  const fmt = s => Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");
  const n1 = v => (Math.round(v * 10) / 10).toFixed(1);
  async function render(el, qs, c) {
    ctx = c; await load(); const h = c.h; el.classList.add("stack");
    const redraw = () => render(el, qs, c);
    if (!S) {
      let mode = "432"; try { mode = localStorage.getItem("fluency-mode") || "432"; } catch { }
      let short = false; try { short = localStorage.getItem("fluency-short") === "1"; } catch { }
      const sc = Mandapp.scenes ? (await Mandapp.scenes.list()).slice(0, 3) : [];
      const input = h("textarea", { rows: 2, placeholder: t("What will you talk about?"), "data-noi18n": "" });
      const setMode = m => { try { localStorage.setItem("fluency-mode", m); } catch { } redraw(); };
      const hist = F.slice(0, 6);
      el.replaceChildren(...[
        h("div", { class: "note" }, "Speaking fast and without long pauses is its own skill. Here you speak freely, without a model voice and without judgement of your pronunciation; the app measures speaking time, pauses and an estimate of your speed."),
        h("div", { class: "segctl two", role: "group" }, h("button", { type: "button", class: "chip" + (mode === "432" ? " on" : ""), onclick: () => setMode("432") }, "4/3/2 talk"), h("button", { type: "button", class: "chip" + (mode === "retell" ? " on" : ""), onclick: () => setMode("retell") }, "Retell a story")),
        mode === "432" ? h("div", { class: "card stack" },
          h("div", { class: "note" }, "Tell the same thing three times: in 4, then 3, then 2 minutes. Same content, less time: you will find words faster each round."),
          input, h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, sc.map(s => h("button", { class: "chip", type: "button", "data-noi18n": "", onclick: () => { input.value = s.title; } }, s.title)), TOPICS.map(x => h("button", { class: "chip", type: "button", onclick: () => { input.value = t(x); } }, x))),
          h("label", { class: "small", style: "display:flex;gap:8px;align-items:center" }, h("input", { type: "checkbox", checked: short || null, onchange: e => { try { localStorage.setItem("fluency-short", e.target.checked ? "1" : "0"); } catch { } } }), h("span", null, "Shorter rounds: 2, 1.5 and 1 minute")),
          h("button", { class: "btn primary", type: "button", onclick: () => { const v = input.value.trim(); if (!v) { c.toast(t("Choose a topic first")); return; } let sh = false; try { sh = localStorage.getItem("fluency-short") === "1"; } catch { } S = { mode: "432", topic: v.slice(0, 120), plan: sh ? [120, 90, 60] : [240, 180, 120], rounds: [] }; redraw(); } }, "Start"))
        : h("div", { class: "card stack" },
          h("div", { class: "note" }, "Hear a short story at your level, then retell it twice, 2 minutes each. After each try, tick the key points you got in."),
          c.hasClaude() ? null : h("div", { class: "banner" }, c.sampleMsg({ code: "no_key" })),
          input, h("div", { class: "note" }, "Optional: a topic for the story."),
          h("button", { class: "btn primary", type: "button", disabled: !c.hasClaude() || null, onclick: async ev => { const b = ev.currentTarget; b.disabled = true; b.textContent = t("Claude is writing a story…"); try { S = { mode: "retell", topic: input.value.trim().slice(0, 120), plan: [120, 120], rounds: [], story: await story(input.value.trim()) }; redraw(); } catch (e) { c.toast(c.sampleMsg(e)); b.disabled = false; b.textContent = t("Get a story"); } } }, "Get a story")),
        hist.length ? h("div", { class: "lbl" }, "Earlier") : null,
        ...hist.map(x => h("div", { class: "card", style: "padding:10px 12px" }, h("b", { "data-noi18n": "" }, x.topic || t("Retell a story")), h("div", { class: "note" }, x.date + " · " + x.rounds.map(r => n1(r.rate) + " " + t("syl/s")).join(" → ") + " · " + t("pauses") + " " + x.rounds.map(r => r.pauses).join(" → "))))
      ].filter(Boolean));
      return;
    }
    // a session
    const i = S.rounds.length; const total = S.plan.length;
    const head = h("div", { class: "card stack", style: "gap:4px" }, h("div", { class: "lbl" }, S.mode === "432" ? t("4/3/2 talk") : t("Retell a story")), S.topic ? h("b", { "data-noi18n": "" }, S.topic) : null,
      h("div", { class: "row", style: "gap:4px;flex-wrap:wrap;align-items:center" }, S.plan.map((p, k) => h("span", { class: "chip" + (k === i ? " on" : k < i ? " done" : "") }, t("Round {n}", { n: k + 1 }) + " · " + fmt(p)))));
    const storyBox = S.story ? h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "row" }, h("button", { class: "btn", type: "button", onclick: () => c.speak(S.story.zh) }, "▶ Hear the story"), h("button", { class: "chip", type: "button", onclick: ev => { ev.currentTarget.nextSibling && (ev.currentTarget.nextSibling.hidden = !ev.currentTarget.nextSibling.hidden); } }, "Show text"), h("div", { hidden: true, style: "line-height:1.9" }, c.zhText(S.story.zh), h("div", { class: "note", "data-noi18n": "" }, S.story.sv)))) : null;
    if (i >= total) return summary(el, c, head);
    const big = h("div", { class: "fltime" }, fmt(S.plan[i])); const meter = h("div", { class: "bar" }, h("i", { style: "width:0%" }));
    const note = h("div", { class: "note center" }, i === 0 ? (S.mode === "432" ? t("Tap Start and talk until the time runs out. Do not stop to look things up; go around words you do not know.") : t("Listen to the story (as often as you like), then tap Start and retell it.")) : t("Same content again, in less time.") + " " + t("Last round: {r} syl/s, {p} pauses.", { r: n1(S.rounds[i - 1].m.rate), p: S.rounds[i - 1].m.pauses }));
    const btn = h("button", { class: "btn primary block", type: "button" }, "Start");
    let rec = null, tick = null, left = S.plan[i];
    const finish = async () => {
      clearInterval(tick); btn.disabled = true; const r = await rec.stop(); rec = null;
      const round = { m: r.m, url: r.blob ? URL.createObjectURL(r.blob) : null, secs: r.secs, points: [] };
      S.rounds.push(round); Mandapp.activity.record("fluency"); redraw();
    };
    btn.onclick = async () => {
      if (rec) return finish();
      try { rec = await startRec(v => { const p = Math.max(0, Math.min(100, (v + 60) * 2)); meter.firstChild.style.width = p + "%"; }); } catch (e) { c.toast(t("No microphone access")); return; }
      btn.textContent = t("Stop early"); note.textContent = t("Speak…");
      tick = setInterval(() => { left -= 1; big.textContent = fmt(Math.max(0, left)); if (left <= 0) finish(); }, 1000);
    };
    const prev = S.rounds[i - 1];
    el.replaceChildren(...[head, storyBox, h("div", { class: "card stack", style: "align-items:stretch;gap:10px" }, big, meter, btn, note),
      prev && S.story ? pointsBox(c, S.story, prev, redraw) : null,
      h("button", { class: "btn ghost", type: "button", onclick: () => { if (rec) { clearInterval(tick); rec.stop(); } S = null; redraw(); } }, "Cancel")].filter(Boolean));
  }
  function pointsBox(c, st, round, redraw) {
    const h = c.h;
    return h("div", { class: "card stack", style: "gap:4px" }, h("div", { class: "lbl" }, t("Which key points did you get in? ({a} of {b})", { a: round.points.length, b: st.points.length })),
      ...st.points.map((p, k) => h("label", { class: "small", style: "display:flex;gap:8px" }, h("input", { type: "checkbox", checked: round.points.includes(k) || null, onchange: e => { round.points = round.points.filter(x => x !== k); if (e.target.checked) round.points.push(k); } }), h("span", { "data-noi18n": "" }, p))));
  }
  async function summary(el, c, head) {
    const h = c.h; const R = S.rounds;
    const row = (label, f, better) => h("tr", null, h("td", null, t(label)), ...R.map((r, k) => { const v = f(r); const pv = k ? f(R[k - 1]) : null; const up = pv != null && (better > 0 ? v > pv : v < pv); return h("td", { class: up ? "ok" : "" }, typeof v === "number" ? (Number.isInteger(v) ? String(v) : n1(v)) : v); }));
    const table = h("table", { class: "fltab" }, h("thead", null, h("tr", null, h("th", null, ""), ...R.map((r, k) => h("th", null, t("Round {n}", { n: k + 1 }))))),
      h("tbody", null, row("Syllables per second (estimate)", r => r.m.rate, 1), row("Speaking time", r => Math.round(r.m.ratio * 100) + " %", 1), row("Pauses of 0.4 s or longer", r => r.m.pauses, -1), row("Pauses per minute", r => r.m.span ? Math.round(r.m.pauses / r.m.span * 60) : 0, -1)));
    const plays = h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, R.map((r, k) => r.url ? h("button", { class: "chip", type: "button", onclick: () => { const a = new Audio(r.url); a.play().catch(() => { }); } }, "▶ " + t("Round {n}", { n: k + 1 })) : null));
    const last = R[R.length - 1];
    if (!S.saved) { S.saved = true; F.unshift({ date: Mandapp.activity.day(), mode: S.mode, topic: S.topic, rounds: R.map(r => ({ rate: +n1(r.m.rate), ratio: Math.round(r.m.ratio * 100) / 100, pauses: r.m.pauses, points: r.points.length })) }); save(); }
    el.replaceChildren(...[head,
      S.story ? pointsBox(c, S.story, last, () => { }) : null,
      h("div", { class: "card stack" }, h("b", null, "Your rounds"), h("div", { class: "scroll" }, table), h("div", { class: "note" }, "Green = better than the round before. The speed is estimated from loudness peaks, so compare your rounds with each other rather than with a fixed number. Pauses are silences of 0.4 s or more between words."), plays),
      h("div", { class: "row" }, h("button", { class: "btn primary", type: "button", onclick: () => { S = null; render(el, "", c); } }, "Done"))].filter(Boolean));
  }
  async function story(topic) {
    const j = await ctx.claude(`Write a short story in Simplified Chinese for a Mandarin learner to hear and then retell. ${ctx.profileSummary()}.
${Mandapp.difficulty ? Mandapp.difficulty.prompt("listen") : ""} About 100–160 characters, simple and concrete, with a clear sequence of events.${topic ? " Topic: " + topic + "." : ""} Use mostly words at or below the learner's level.
Also list the 5 key points of the story in ${ctx.explainIn()} (short phrases).
Answer only with JSON: {"zh":"...","sv":"English translation","points":["..."]}`, { modelTier: "default" });
    if (!j || !j.zh) throw { code: "invalid_json" };
    return { zh: String(j.zh).slice(0, 400), sv: String(j.sv || "").slice(0, 800), points: (Array.isArray(j.points) ? j.points : []).slice(0, 6).map(x => String(x).slice(0, 120)) };
  }

  Mandapp.modules.register({
    id: "fluency",
    views: [{ id: "fluency", title: "Speak freely", tab: "listen", render }],
    activities: [{ type: "fluency", label: "Speak freely (4/3/2, retell)", unit: "rounds", href: "#fluency", perMin: 0.35, weight: 1, focus: ["speaking"] }],
    init(c) { ctx = c; }
  });
  Mandapp.fluency = { list: async () => { await load(); return F; } };
  const css = document.createElement("style");
  css.textContent = ".segctl.two{grid-template-columns:1fr 1fr}.fltime{font:700 3.2rem var(--mono);text-align:center;letter-spacing:.02em}.fltab td,.fltab th{padding:6px 8px;text-align:right;border-bottom:1px solid var(--line)}.fltab td:first-child,.fltab th:first-child{text-align:left}.chip.done{opacity:.6}";
  document.head.append(css);
  I18N.add("zh", {
    "Speak freely": "自由说", "Speak freely (4/3/2, retell)": "自由说（4/3/2、复述）", "What will you talk about?": "你要说什么？", "4/3/2 talk": "4/3/2 说话", "Retell a story": "复述故事",
    "Speaking fast and without long pauses is its own skill. Here you speak freely, without a model voice and without judgement of your pronunciation; the app measures speaking time, pauses and an estimate of your speed.": "说得快、没有长停顿是一种单独的能力。这里你自由地说，没有示范声音，也不评判发音；应用测量说话时间、停顿和语速估计。",
    "Tell the same thing three times: in 4, then 3, then 2 minutes. Same content, less time: you will find words faster each round.": "把同样的内容说三遍：先 4 分钟，再 3 分钟，再 2 分钟。内容一样，时间更短：每一轮你都会更快找到词。",
    "Your weekend": "你的周末", "Your job or studies": "你的工作或学习", "Where you grew up": "你长大的地方", "A trip you remember": "一次难忘的旅行", "Your favourite food": "你最喜欢的食物", "A film or series you like": "你喜欢的电影或电视剧", "Your daily routine": "你的日常",
    "Shorter rounds: 2, 1.5 and 1 minute": "短一点：2 分钟、1.5 分钟和 1 分钟", "Choose a topic first": "先选一个话题", "Start": "开始",
    "Hear a short story at your level, then retell it twice, 2 minutes each. After each try, tick the key points you got in.": "听一个适合你水平的小故事，然后复述两遍，每遍 2 分钟。每次之后勾出你说到的要点。",
    "Optional: a topic for the story.": "可选：故事的话题。", "Claude is writing a story…": "Claude 正在写故事…", "Get a story": "来一个故事", "Earlier": "以前的", "syl/s": "音节/秒", "pauses": "停顿",
    "Round {n}": "第 {n} 轮", "▶ Hear the story": "▶ 听故事", "Show text": "显示文字",
    "Tap Start and talk until the time runs out. Do not stop to look things up; go around words you do not know.": "点“开始”，一直说到时间结束。不要停下来查词；不会的词就绕过去。",
    "Listen to the story (as often as you like), then tap Start and retell it.": "先听故事（想听几遍都行），然后点“开始”复述。", "Same content again, in less time.": "同样的内容，时间更短。", "Last round: {r} syl/s, {p} pauses.": "上一轮：每秒 {r} 个音节，{p} 次停顿。",
    "No microphone access": "无法使用麦克风", "Stop early": "提前结束", "Speak…": "说吧…", "Cancel": "取消", "Which key points did you get in? ({a} of {b})": "你说到了哪些要点？（{b} 个中的 {a} 个）",
    "Syllables per second (estimate)": "每秒音节（估计）", "Speaking time": "说话时间", "Pauses of 0.4 s or longer": "0.4 秒以上的停顿", "Pauses per minute": "每分钟停顿", "Your rounds": "你的几轮",
    "Green = better than the round before. The speed is estimated from loudness peaks, so compare your rounds with each other rather than with a fixed number. Pauses are silences of 0.4 s or more between words.": "绿色 = 比上一轮好。语速是根据音量峰值估计的，所以要和自己的几轮比较，而不是和固定数字比较。停顿是词与词之间 0.4 秒以上的安静。",
    "Done": "完成"
  });
})();
