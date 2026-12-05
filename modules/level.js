/* The learner's level, for every part of the app that picks or generates content.
   Levels follow HSK 3.0 (the 2025 exam syllabus, hsk.json; see tools/hsk/build_hsk.py): bands 1–6, and 7 = HSK 7–9,
   which share one vocabulary band in the syllabus. HSK 4 ≈ 2,000 words, HSK 6 ≈ 5,400, HSK 7–9 ≈ 11,000.
   Mandapp.level.get()          → { band, theta, label }  band 0 = beginner (below HSK 1), 1–7 = HSK band; theta = the
                                   continuous estimate from the placement test (e.g. 4.4), or the band when there is none.
   Mandapp.level.name(band)     → "HSK 4", "HSK 7–9" (label for a band).
   Mandapp.level.sentenceBand(zh) → the HSK band a sentence needs: the band at which at least 90 % of its words are covered
                                   (words outside the list count as 8). null until the dictionary is loaded.
   Mandapp.level.fits(zh, [lo, hi]) → true if the sentence is at the learner's level (default: band − 1 … band + 1;
                                   anything goes from HSK 5). True when the dictionary is not ready, so nothing is blocked.
   Reads only the profile (profile.placement, profile.level); the placement test (modules/placement.js) writes it. */
(function () {
  "use strict";
  let ctx = null, dictReady = false;
  const cache = new Map();
  const isHan = c => /[㐀-鿿]/.test(c);
  const TOP = 7;   // HSK 7–9
  const name = b => b >= TOP ? "HSK 7–9" : "HSK " + Math.max(1, Math.round(b));

  function get() {
    const p = (ctx && ctx.profile()) || {}; const P = p.placement;
    const lbl = P && (P.label || ("HSK " + P.level));
    if (P && P.level != null && p.level === lbl) return { band: P.level, theta: P.theta != null ? P.theta : P.level, label: lbl };
    const m = String(p.level || "").match(/HSK\s*(\d)(?:\s*[–-]\s*(\d))?/i);
    if (m) { const a = Math.min(TOP, +m[1]), b = Math.min(TOP, m[2] ? +m[2] : a); const theta = (a + b) / 2; return { band: Math.floor(theta), theta, label: p.level }; }
    if (/beginner|below hsk 1|零基础/i.test(p.level || "")) return { band: 0, theta: 0.3, label: p.level };
    return { band: 4, theta: 4, label: p.level || "HSK 4" };
  }
  // Place names: the HSK 3.0 lists leave out proper nouns (北京 was HSK 1 in HSK 2.0), but learners meet these from the
  // start, so they count as band 1 (and as known in modules/coverage.js).
  const NAMES = new Set("北京 上海 广州 深圳 成都 西安 杭州 南京 天津 重庆 武汉 香港 台湾 澳门 美国 英国 日本 法国 德国 韩国 瑞典 加拿大 澳大利亚 长城 长江 黄河 天安门".split(" "));
  // the band a word needs: its HSK level; a place name 1; a compound of HSK words (打篮球 = 打 + 篮球, 你们) the highest
  // band of its parts (+1 when built from single characters only); a number 1; anything else 8 (outside the lists)
  function wordBand(w, H) {
    if (H[w] != null) return H[w];
    if (NAMES.has(w) || /^[一二三四五六七八九十百千万两零几]+$/.test(w)) return 1;
    const cs = [...w].filter(isHan); if (!cs.length) return 1;
    const n = w.length, best = [0];   // best[i] = lowest max band to cover w[0..i)
    for (let i = 1; i <= n; i++) { best[i] = Infinity; for (let j = Math.max(0, i - 6); j < i; j++) { if (best[j] === Infinity || (j === 0 && i === n)) continue; const b = H[w.slice(j, i)]; if (b != null) best[i] = Math.min(best[i], Math.max(best[j], b)); } }
    if (best[n] === Infinity) return TOP + 1;
    const allChars = [...w].every(c => H[c] != null) && ![...Array(n - 1).keys()].some(k => H[w.slice(k, k + 2)] != null);
    return Math.min(TOP, best[n] + (allChars && n > 1 ? 1 : 0));
  }
  function sentenceBand(zh) {
    if (!dictReady || !ctx) return null;
    if (cache.has(zh)) return cache.get(zh);
    const H = ctx.hsk(); const bands = [];
    for (const s of ctx.segment(zh)) {
      if (!s.w) continue;
      bands.push(wordBand(s.t, H));
    }
    if (!bands.length) { cache.set(zh, 1); return 1; }
    bands.sort((a, b) => a - b);
    const b = bands[Math.min(bands.length - 1, Math.floor(bands.length * 0.9))];
    cache.set(zh, b); return b;
  }
  function fits(zh, range) {
    const b = sentenceBand(zh); if (b == null) return true;
    const L = get().band; const [lo, hi] = range || [Math.max(1, L - 1), L >= 5 ? TOP + 1 : Math.max(2, L + 1)];
    return b >= lo && b <= hi;
  }

  Mandapp.level = { get, name, TOP, NAMES, isName: w => NAMES.has(w), sentenceBand, fits, ready: () => dictReady };
  Mandapp.modules.register({
    id: "level",
    init(c) { ctx = c; if (c.loadDict) c.loadDict().then(() => { dictReady = true; cache.clear(); }).catch(() => { }); }
  });
})();
