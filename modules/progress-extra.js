/* Progress trends and the monthly voice diary, shown at the end of the Progress page (#statistik); the diary also has its own view #diary (Practice › Speak).
   Trends: one small chart per skill, per week for the last 12 weeks, from the practice log (Store.allLogs):
   listening (Listen first ratings), dictation score, tone pairs, productive recall (typed answers in Review), retention of
   mature cards, and speaking speed from Speak freely. Seeing slow progress over weeks keeps adult learners going; the
   day-to-day numbers are too noisy to show it.
   Voice diary: once a month, record the same short passage (北风跟太阳, the text phoneticians use) and one free minute.
   Play this month next to your first recording to hear the change. Stored per month in kv "diary-YYYY-MM" (audio Blobs). */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const WEEKS = 12, WK = 7 * 864e5;
  const PASSAGE = "有一回，北风跟太阳在那儿争论谁的本事大。争来争去，就是分不出高低来。这时候路上来了个走道儿的，他身上穿着件厚大衣。他们俩就商量好了，说谁能先叫这个走道儿的脱下他的厚大衣，就算谁的本事大。";
  let ctx = null;
  const SERIES = [
    { key: "listen", label: "Listening: understood", unit: "%", f: e => e.k === "listen" ? (e.r > 1 ? 100 : 0) : null },
    { key: "dict", label: "Dictation score", unit: "%", f: e => e.k === "dict" && e.sc != null ? e.sc : null },
    { key: "tone", label: "Tone pairs heard right", unit: "%", f: e => e.k === "tone" ? (e.ok ? 100 : 0) : null },
    { key: "prev", label: "Words recalled (typed)", unit: "%", f: e => e.k === "prev" ? (e.r > 1 ? 100 : 0) : null },
    { key: "ret", label: "Retention, mature cards", unit: "%", f: e => e.k === "rev" && e.s === 2 ? (e.r > 1 ? 100 : 0) : null }
  ];
  function buckets(logs) {
    const now = Date.now(); const B = {}; SERIES.forEach(s => B[s.key] = Array.from({ length: WEEKS }, () => ({ s: 0, n: 0 })));
    for (const d of Object.keys(logs || {})) for (const e of (logs[d].entries || [])) {
      const w = Math.floor((now - (e.t || 0)) / WK); if (w < 0 || w >= WEEKS) continue;
      for (const s of SERIES) { const v = s.f(e); if (v == null) continue; const b = B[s.key][WEEKS - 1 - w]; b.s += v; b.n++; }
    }
    return B;
  }
  function spark(h, vals, unit) {
    const W = 300, H = 64, P = 6; const pts = vals.map((v, i) => v == null ? null : [P + i * (W - 2 * P) / (WEEKS - 1), v]);
    const ys = pts.filter(Boolean).map(p => p[1]); const max = unit === "/4" ? 4 : unit === "syl" ? Math.max(5, ...ys) : 100, min = unit === "/4" ? 1 : 0;
    const Y = v => H - P - (v - min) / (max - min) * (H - 2 * P);
    const ns = "http://www.w3.org/2000/svg"; const svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "pxspark"); svg.setAttribute("role", "img");
    const base = document.createElementNS(ns, "line"); base.setAttribute("x1", P); base.setAttribute("x2", W - P); base.setAttribute("y1", Y(min)); base.setAttribute("y2", Y(min)); base.setAttribute("class", "pxbase"); svg.append(base);
    let d = "", pen = false; pts.forEach(p => { if (!p) { pen = false; return; } d += (pen ? "L" : "M") + p[0].toFixed(1) + " " + Y(p[1]).toFixed(1) + " "; pen = true; });
    const path = document.createElementNS(ns, "path"); path.setAttribute("d", d); path.setAttribute("class", "pxline"); svg.append(path);
    pts.forEach(p => { if (!p) return; const c = document.createElementNS(ns, "circle"); c.setAttribute("cx", p[0]); c.setAttribute("cy", Y(p[1])); c.setAttribute("r", 2.6); c.setAttribute("class", "pxdot"); svg.append(c); });
    svg.setAttribute("aria-label", ys.map(v => Math.round(v)).join(", "));
    return svg;
  }
  const fmtV = (v, unit) => v == null ? "–" : unit === "/4" ? v.toFixed(1) + " / 4" : unit === "syl" ? v.toFixed(1) + " " + t("syl/s") : Math.round(v) + " %";
  function card(h, label, vals, unit, nTotal) {
    const have = vals.map((v, i) => [v, i]).filter(x => x[0] != null);
    const last = have.length ? have[have.length - 1][0] : null; const first = have.length > 1 ? have[0][0] : null;
    const diff = first != null ? last - first : null;
    return h("div", { class: "ctx stack pxcard", style: "gap:2px" },
      h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" }, h("b", null, t(label)), h("span", null, h("b", null, fmtV(last, unit)), diff != null && Math.abs(diff) >= (unit === "%" ? 1 : 0.1) ? h("span", { class: diff > 0 ? "ok small" : "bad small" }, " " + (diff > 0 ? "▲" : "▼") + (unit === "%" ? Math.round(Math.abs(diff)) : Math.abs(diff).toFixed(1))) : null)),
      spark(h, vals, unit), h("div", { class: "note" }, t("{n} answers in 12 weeks", { n: nTotal })));
  }
  function trends(logs) {
    const h = ctx.h; const B = buckets(logs); const box = h("div", { class: "stack" });
    box.append(h("h2", null, "Trends (12 weeks)"), h("div", { class: "note" }, "One point per week. Weeks with fewer than 5 answers are left out. ▲▼ = change since the first week shown."));
    const grid = h("div", { class: "pxgrid" }); let any = false;
    for (const s of SERIES) {
      const bs = B[s.key]; const n = bs.reduce((a, b) => a + b.n, 0); if (n < 5) continue;
      any = true; grid.append(card(h, s.label, bs.map(b => b.n >= 5 ? b.s / b.n : null), s.unit, n));
    }
    box.append(grid);
    if (Mandapp.fluency) Mandapp.fluency.list().then(F => {
      const now = Date.now(); const wk = Array.from({ length: WEEKS }, () => []);
      for (const x of F) { const w = Math.floor((now - new Date(x.date + "T12:00").getTime()) / WK); if (w >= 0 && w < WEEKS && x.rounds.length) wk[WEEKS - 1 - w].push(x.rounds[x.rounds.length - 1].rate); }
      const vals = wk.map(a => a.length ? a.reduce((p, c) => p + c, 0) / a.length : null); const n = F.filter(x => now - new Date(x.date + "T12:00").getTime() < WEEKS * WK).length;
      if (!n) { if (!any) grid.replaceChildren(h("div", { class: "note" }, "Trends show up after a week or two of practice.")); return; }
      const c = card(h, "Speaking speed, last round", vals, "syl", n);
      grid.append(c);
    }).catch(() => { }); else if (!any) grid.append(h("div", { class: "note" }, "Trends show up after a week or two of practice."));
    return box;
  }

  /* ---------- voice diary ---------- */
  const month = d => { const x = d ? new Date(d) : new Date(); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0"); };
  async function entries() {
    const out = []; const now = new Date();
    for (let i = 0; i < 36; i++) { const d = new Date(now.getFullYear(), now.getMonth() - i, 15); const k = month(d); try { const v = await ctx.kv.get("diary-" + k); if (v) out.push(v); } catch { } }
    return out;   // newest first
  }
  function diary() {
    const h = ctx.h; const box = h("div", { class: "stack" });
    box.append(h("h2", null, "Voice diary"), h("div", { class: "note" }, "Once a month, read the same short passage aloud and talk freely for a minute. Then play this month next to your first month and listen for the change. Recordings stay on this device."));
    const body = h("div", { class: "stack" }); box.append(body);
    const draw = async () => {
      const E = await entries(); const cur = E.find(e => e.month === month()); const first = E[E.length - 1];
      body.replaceChildren();
      const play = (b, label) => b ? h("button", { class: "chip", type: "button", onclick: () => { const a = new Audio(URL.createObjectURL(b)); a.play().catch(() => { }); } }, "▶ " + label) : null;
      if (!cur) body.append(h("div", { class: "banner" }, t("No entry for this month yet.")));
      body.append(h("div", { class: "ctx stack", style: "gap:6px" }, h("div", { class: "lbl" }, "1. Read this aloud"), h("div", { style: "line-height:2" }, ctx.zhText(PASSAGE)), recBtn(h, "passage", cur, draw),
        h("div", { class: "lbl", style: "margin-top:6px" }, "2. Talk freely for one minute"), h("div", { class: "note" }, "What did you do this month? What was hard, what was fun?"), recBtn(h, "free", cur, draw)));
      if (E.length) body.append(h("div", { class: "stack", style: "gap:6px" }, ...E.slice(0, 12).map(e => h("div", { class: "row", style: "flex-wrap:wrap;gap:6px;align-items:center" },
        h("b", { class: "mono", style: "min-width:72px" }, e.month), play(e.passage, t("Passage")), play(e.free, t("Free minute")),
        e.mFree ? h("span", { class: "note" }, (Math.round(e.mFree.rate * 10) / 10).toFixed(1) + " " + t("syl/s") + " · " + t("pauses") + " " + e.mFree.pauses) : null,
        e === first && E.length > 1 ? h("span", { class: "chip" }, t("first")) : null))));
    };
    draw();
    return box;
  }
  function recBtn(h, part, cur, redraw) {
    const has = cur && cur[part]; const max = part === "free" ? 60 : 45;
    const b = h("button", { class: "btn" + (has ? "" : " primary"), type: "button" }, has ? t("Record again") : t("● Record"));
    let rec = null, timer = null, left = max;
    const stop = async () => {
      clearInterval(timer); const r = await rec.stop(); rec = null; if (!r.blob) { ctx.toast(t("Recording is not supported here")); redraw(); return; }
      const k = "diary-" + month(); let e = null; try { e = await ctx.kv.get(k); } catch { }
      e = e || { month: month() }; e[part] = r.blob; e.date = Mandapp.activity.day(); if (part === "free") e.mFree = { rate: r.m.rate, pauses: r.m.pauses, ratio: r.m.ratio }; else e.mPassage = { rate: r.m.rate, pauses: r.m.pauses };
      try { await ctx.kv.set(k, e); ctx.toast(t("Saved")); Mandapp.activity.record("diary"); } catch { ctx.toast(t("Could not save")); }
      redraw();
    };
    b.onclick = async () => {
      if (rec) return stop();
      if (!Mandapp.rec) return;
      try { rec = await Mandapp.rec.start(); } catch { ctx.toast(t("No microphone access")); return; }
      b.classList.add("primary"); b.textContent = t("■ Stop ({s} s)", { s: left });
      timer = setInterval(() => { left--; b.textContent = t("■ Stop ({s} s)", { s: left }); if (left <= 0) stop(); }, 1000);
    };
    return b;
  }

  Mandapp.progress = { trends, diary };
  Mandapp.modules.register({ id: "progress-extra", views: [{ id: "diary", title: "Voice diary", tab: "listen", render: el => { el.replaceChildren(diary()); } }], activities: [{ type: "diary", label: "Voice diary", unit: "entries", weight: 0.2, focus: ["speaking"] }], init(c) { ctx = c; } });
  const css = document.createElement("style");
  css.textContent = ".pxgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px}.pxspark{width:100%;height:64px;display:block}.pxline{fill:none;stroke:var(--accent);stroke-width:2}.pxdot{fill:var(--accent)}.pxbase{stroke:var(--line);stroke-width:1}";
  document.head.append(css);
  I18N.add("zh", {
    "Trends (12 weeks)": "趋势（12 周）", "One point per week. Weeks with fewer than 5 answers are left out. ▲▼ = change since the first week shown.": "每周一个点。少于 5 次回答的周不显示。▲▼ = 和显示的第一周相比的变化。",
    "Listening: understood": "听力：听懂", "Dictation score": "听写分数", "Tone pairs heard right": "声调组合听对", "Words recalled (typed)": "想起的词（打字）", "Retention, mature cards": "熟卡记住率",
    "{n} answers in 12 weeks": "12 周内 {n} 次回答", "Trends show up after a week or two of practice.": "练习一两周后会显示趋势。", "Speaking speed, last round": "语速（最后一轮）",
    "Voice diary": "声音日记", "Once a month, read the same short passage aloud and talk freely for a minute. Then play this month next to your first month and listen for the change. Recordings stay on this device.": "每个月朗读同一段短文，再自由说一分钟。然后把这个月和第一个月放在一起听，听出变化。录音只保存在这台设备上。",
    "No entry for this month yet.": "这个月还没有记录。", "1. Read this aloud": "1. 朗读这段", "2. Talk freely for one minute": "2. 自由说一分钟", "What did you do this month? What was hard, what was fun?": "这个月你做了什么？什么难，什么有意思？",
    "Passage": "短文", "Free minute": "自由一分钟", "first": "第一次", "Record again": "重新录", "● Record": "● 录音", "■ Stop ({s} s)": "■ 停止（{s} 秒）", "Recording is not supported here": "这里不支持录音", "Saved": "已保存", "Could not save": "无法保存"
  });
})();
