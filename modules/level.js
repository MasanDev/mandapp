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
  function sentenceBand(zh) {
    if (!dictReady || !ctx) return null;
    if (cache.has(zh)) return cache.get(zh);
    const H = ctx.hsk(); const bands = [];
    for (const s of ctx.segment(zh)) {
      if (!s.w) continue;
      if (H[s.t] != null) { bands.push(H[s.t]); continue; }
      // not an HSK word: if every character is a band-n word on its own, it is easy (names, numbers, compounds)
      const cs = [...s.t].filter(isHan).map(c => H[c]);
      bands.push(cs.length && cs.every(x => x != null) ? Math.min(TOP, Math.max(...cs) + (s.t.length > 1 ? 1 : 0)) : TOP + 1);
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

  Mandapp.level = { get, name, TOP, sentenceBand, fits, ready: () => dictReady };
  Mandapp.modules.register({
    id: "level",
    init(c) { ctx = c; if (c.loadDict) c.loadDict().then(() => { dictReady = true; cache.clear(); }).catch(() => { }); }
  });
})();
