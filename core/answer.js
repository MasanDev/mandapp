/* Checks a typed answer against Chinese text: characters or pinyin (tone numbers, tone marks or no tones).
   Used by productive word cards (Review) and dictation (Listen first). Pure code, no API key.

   Answer.isHan(s)                     → true if s contains Chinese characters
   Answer.word(target, input)          → { kind: "ok" | "sound" | "tone" | "toneless" | "wrong" | "empty", typed }
        target = { hanzi, pinyin }      ("sound" = right syllables and tones, other characters; "toneless" = right syllables, no tones typed)
   Answer.sentence(target, input)      → { cells: [{ c, py, tone, cls }], n, ok, sound, tone, miss, extra, toneless, score }
        target = { zh, pinyin }         cls per character: ok, sound (same sound, other character), tone (right syllable, wrong tone),
                                        miss (wrong or missing). score 0–1: ok and sound count 1, tone 0.5.
   Tones: a typed tone counts as right if it matches the written tone or the tone after sandhi (3+3, 一, 不).
   Neutral tone: 5, 0 or no number on that syllable (when other syllables have numbers). */
(function () {
  "use strict";
  const HAN = /[㐀-鿿]/;
  const isHan = s => HAN.test(s || "");
  const hanChars = s => [...(s || "")].filter(c => HAN.test(c));
  const hasToneInfo = s => /[1-5]/.test(s) || /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(s);
  const syls = s => (window.MA ? MA.parsePinyin(s) : []);
  // every reading of a character (or word) in CC-CEDICT, as [{ syl, tone }] lists
  function readings(w) {
    try { if (typeof lookup !== "function") return []; return lookup(w).map(e => syls(e.p)); } catch { return []; }
  }
  // ü may be typed as u after j, q, x, y (ju = jü), as in standard pinyin
  const normSyl = s => (/^[jqxy]/.test(s) ? s.replace(/v/g, "u") : s);
  const sameSyl = (a, b) => !!(a && b) && normSyl(a.syl) === normSyl(b.syl);
  const toneOk = (typed, written, spoken) => { const t = typed === 0 ? 5 : typed; return t === written || t === spoken; };

  function word(target, input) {
    const raw = String(input || "").trim(); if (!raw) return { kind: "empty", typed: "" };
    const tz = target.hanzi || ""; const tp = syls(target.pinyin || "");
    if (isHan(raw)) {
      const typed = hanChars(raw).join("");
      if (typed === hanChars(tz).join("")) return { kind: "ok", typed };
      // same sound with other characters (a homophone or a typo of the IME)
      const rs = readings(typed);
      if (tp.length && rs.some(r => r.length === tp.length && r.every((s, i) => s.syl === tp[i].syl && s.tone === tp[i].tone))) return { kind: "sound", typed };
      return { kind: "wrong", typed };
    }
    const sp = syls(raw); const tones = hasToneInfo(raw);
    const spoken = window.MA && tp.length ? MA.sandhi(tp, tz).tones : tp.map(s => s.tone);
    if (sp.length !== tp.length || !sp.every((s, i) => sameSyl(s, tp[i]))) return { kind: "wrong", typed: raw };
    if (!tones) return { kind: "toneless", typed: raw };
    return { kind: sp.every((s, i) => toneOk(s.tone, tp[i].tone, spoken[i])) ? "ok" : "tone", typed: raw };
  }

  // Align two sequences with edit distance; sub(a, b) is the substitution cost (0 = same). Returns pairs [i|-1, j|-1].
  function align(A, B, sub) {
    const n = A.length, m = B.length; const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = 0; i <= n; i++) D[i][0] = i; for (let j = 0; j <= m; j++) D[0][j] = j;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + sub(A[i - 1], B[j - 1]));
    const out = []; let i = n, j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && Math.abs(D[i][j] - (D[i - 1][j - 1] + sub(A[i - 1], B[j - 1]))) < 1e-9) { out.push([i - 1, j - 1]); i--; j--; }
      else if (i > 0 && Math.abs(D[i][j] - (D[i - 1][j] + 1)) < 1e-9) { out.push([i - 1, -1]); i--; }
      else { out.push([-1, j - 1]); j--; }
    }
    return out.reverse();
  }

  function sentence(target, input) {
    const chars = hanChars(target.zh); const tp = syls(target.pinyin || "");
    const ok = tp.length === chars.length;
    const spoken = ok && window.MA ? MA.sandhi(tp, target.zh).tones : tp.map(s => s.tone);
    const cells = chars.map((c, i) => ({ c, py: tp[i] || null, tone: spoken[i] || (tp[i] && tp[i].tone) || 5, cls: "miss" }));
    const raw = String(input || "").trim(); const res = { cells, n: cells.length, ok: 0, sound: 0, tone: 0, miss: 0, extra: 0, toneless: false, score: 0 };
    if (!raw || !cells.length) { res.miss = cells.length; return res; }
    if (isHan(raw)) {
      const typed = hanChars(raw);
      const rd = new Map(); const rOf = c => { if (!rd.has(c)) rd.set(c, readings(c).filter(r => r.length === 1).map(r => r[0])); return rd.get(c); };
      const kind = (i, c) => {
        if (c === cells[i].c) return "ok"; const t = tp[i]; if (!t) return "miss";
        const rs = rOf(c);
        if (rs.some(r => r.syl === t.syl && (r.tone === t.tone || r.tone === spoken[i]))) return "sound";
        if (rs.some(r => r.syl === t.syl)) return "tone";
        return "miss";
      };
      const cost = { ok: 0, sound: 0.3, tone: 0.6, miss: 1.2 };
      const pairs = align(cells.map((_, i) => i), typed, (i, c) => cost[kind(i, c)]);
      for (const [i, j] of pairs) { if (i < 0) { res.extra++; continue; } if (j >= 0) cells[i].cls = kind(i, typed[j]); }
    } else {
      if (!ok) { res.miss = cells.length; res.bad = true; return res; }
      const sp = syls(raw); res.toneless = !hasToneInfo(raw);
      const pairs = align(cells.map((_, i) => i), sp, (i, s) => sameSyl(s, tp[i]) ? (res.toneless || toneOk(s.tone, tp[i].tone, spoken[i]) ? 0 : 0.4) : 1.2);
      for (const [i, j] of pairs) {
        if (i < 0) { res.extra++; continue; } if (j < 0) continue;
        const s = sp[j]; if (!sameSyl(s, tp[i])) continue;
        cells[i].cls = res.toneless || toneOk(s.tone, tp[i].tone, spoken[i]) ? "ok" : "tone";
      }
    }
    for (const c of cells) res[c.cls]++;
    res.score = cells.length ? (res.ok + res.sound + 0.5 * res.tone) / cells.length : 0;
    return res;
  }

  window.Answer = { isHan, word, sentence, align };
})();
