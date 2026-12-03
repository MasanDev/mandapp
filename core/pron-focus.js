/* Pronunciation measurements per syllable and the focus list for Shadow. Pure functions, no DOM; exposed as window.PF.

   Measurements, not verdicts. With exact syllable boundaries (align.js) for both the model voice and your take, each
   syllable gets: pitch movement in semitones (end minus start), average height on the Chao 1–5 scale of each voice's own
   range, length, and the shape difference = RMS of the two Chao curves sampled at 10 points. On Mattias's 22
   native-checked recordings the shape difference separated real tone errors from correct syllables with AUC 0.74
   (7 of 14 errors at 10 % false alarms). That is not enough to call a single syllable wrong, so a single take only
   ever says where the biggest difference is. Patterns come from counting many takes per tone pair.

   Keys: "t:32" = tone 3 followed by tone 2 (the pair ending at this syllable), "i:zh" = an initial from a group that is
   easy to mix up, "x:zh3-sh2" = that exact initial + tone followed by that initial + tone. */
(function () {
"use strict";
const BIG = 1.1;     // shape difference counted as "large" (median for correct syllables was 0.72, 90th percentile 1.38)
const SHOW = 0.9;    // below this the take has no difference worth pointing at
const CONF = ["zh", "ch", "sh", "r", "z", "c", "s", "j", "q", "x", "b", "p", "d", "t", "g", "k", "h", "f", "l", "n"];

function frameAt(pt, t) { return Math.round((t - pt.startSec - pt.off) / pt.hop); }
// n samples of Chao height and semitones inside [t0, t1]; unvoiced (filled-in) frames count as missing
function sample(pt, t0, t1, n) {
  const ch = [], st = [];
  for (let i = 0; i < n; i++) {
    const k = frameAt(pt, t0 + (t1 - t0) * (i + 0.5) / n);
    const ok = k >= 0 && k < pt.ch.length && pt.ch[k] != null && !(pt.fill && pt.fill[k]);
    ch.push(ok ? pt.ch[k] : null); st.push(ok ? pt.st[k] : null);
  }
  return { ch, st };
}
function movement(st) {
  const v = st.filter(x => x != null); if (v.length < 4) return null;
  const m = Math.max(1, Math.floor(v.length / 3)), a = v.slice(0, m), b = v.slice(-m), avg = x => x.reduce((p, q) => p + q, 0) / x.length;
  return avg(b) - avg(a);
}
const mean = v => { const f = v.filter(x => x != null); return f.length ? f.reduce((p, q) => p + q, 0) / f.length : null; };

// N, U: pitch tracks (analysis.js pitchTrack) of the model voice and the take; nb, ub: boundaries [s0..sn] in seconds
function measure(N, nb, U, ub, tones) {
  const n = tones.length; if (!N || !U || !nb || !ub || nb.length !== n + 1 || ub.length !== n + 1) return null;
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = sample(U, ub[k], ub[k + 1], 10), b = sample(N, nb[k], nb[k + 1], 10);
    const d = []; for (let i = 0; i < 10; i++) if (a.ch[i] != null && b.ch[i] != null) d.push(a.ch[i] - b.ch[i]);
    const ok = d.length >= 4 && tones[k] !== 5;
    out.push({ k, tone: tones[k], ok, rms: ok ? Math.sqrt(d.reduce((p, q) => p + q * q, 0) / d.length) : null,
      moveU: movement(a.st), moveN: movement(b.st), levelU: mean(a.ch), levelN: mean(b.ch),
      durU: Math.round((ub[k + 1] - ub[k]) * 1000), durN: Math.round((nb[k + 1] - nb[k]) * 1000) });
  }
  return out;
}
function biggest(m) {
  if (!m) return null; let best = null;
  for (const s of m) if (s.ok && (!best || s.rms > best.rms)) best = s;
  return best && best.rms >= SHOW ? best : null;
}

function iniOf(syl) { try { return MA.splitIF(syl).ini || ""; } catch { return ""; } }
// the keys a syllable belongs to (syls: [{syl, tone}], tones: spoken tones after sandhi)
function keysFor(syls, tones, k) {
  const out = [], ini = iniOf(syls[k].syl), t = tones[k];
  if (ini && CONF.includes(ini)) out.push("i:" + ini);
  if (k > 0) {
    const pt = tones[k - 1], pi = iniOf(syls[k - 1].syl);
    if (pt >= 1 && pt <= 4 && t >= 1 && t <= 4) {
      out.push("t:" + pt + t);
      if (pi && ini && CONF.includes(pi) && CONF.includes(ini)) out.push("x:" + pi + pt + "-" + ini + t);
    }
  }
  return out;
}
const ORD = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };
function label(key) {
  const T = window.t || ((s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)));
  if (key.startsWith("t:")) return T("{a} tone → {b} tone", { a: T(ORD[key[2]]), b: T(ORD[key[3]]) });
  if (key.startsWith("i:")) return T("The {s} sound", { s: key.slice(2) });
  if (key.startsWith("x:")) { const [a, b] = key.slice(2).split("-"); return a.replace(/(\d)$/, "+$1") + " → " + b.replace(/(\d)$/, "+$1"); }
  return key;
}

/* Focus list. store = { obs: { key: [n, big] }, marks: [{ t, keys, zh, syl }], done: { key: time } }
   tests = native-checked test recordings (kv "tests": { syls, lexTones, expectedTones, said: [{ tone, ini }], t }). */
function nativeErrors(tests, done) {
  const m = {};
  for (const x of tests || []) {
    if (!x.said || !x.syls) continue;
    const syls = x.syls.map((s, i) => ({ syl: s, tone: (x.lexTones || [])[i] || 5 })), tones = x.expectedTones || syls.map(s => s.tone);
    x.said.forEach((s, k) => {
      if (!s) return; const keys = keysFor(syls, tones, k);
      const wrongTone = s.tone != null && s.tone !== tones[k], wrongIni = s.ini != null && s.ini !== iniOf(syls[k].syl);
      for (const key of keys) {
        if ((done[key] || 0) > (x.t || 0)) continue;
        const e = m[key] || (m[key] = { n: 0, err: 0 }); e.n++;
        if ((key[0] === "i" && wrongIni) || (key[0] !== "i" && wrongTone)) e.err++;
      }
    });
  }
  return m;
}
function focusList(store, tests, max) {
  store = store || {}; const obs = store.obs || {}, done = store.done || {}, marks = (store.marks || []);
  const nat = nativeErrors(tests, done), self = {};
  for (const mk of marks) for (const key of mk.keys) if ((done[key] || 0) < mk.t) (self[key] = self[key] || []).push(mk);
  let N = 0, B = 0; for (const [k, v] of Object.entries(obs)) if (k[0] === "t") { N += v[0]; B += v[1]; }
  const base = N ? B / N : 0.25;
  const keys = new Set([...Object.keys(self), ...Object.keys(nat).filter(k => nat[k].err), ...Object.keys(obs).filter(k => k[0] === "t")]);
  const out = [];
  for (const key of keys) {
    const s = (self[key] || []).length, e = nat[key] ? nat[key].err : 0, o = obs[key] || [0, 0];
    const over = o[0] >= 10 ? Math.max(0, o[1] / o[0] - base) : 0;
    // exact combinations only count when you or a native speaker pointed at them; tone pairs also from measurements
    const score = s * 2 + e * 2 + over * 10 - (key[0] === "x" && !s && !e ? 99 : 0);
    if (score <= 0) continue;
    const src = s ? "self" : e ? "native" : "measured";
    out.push({ key, label: label(key), score, self: s, nat: e, natN: nat[key] ? nat[key].n : 0, n: o[0], big: o[1], base, src,
      example: s ? self[key][self[key].length - 1] : null, often: o[0] >= 20 && over >= 0.15 });
  }
  const spec = k => k[0] === "x" ? 3 : k[0] === "t" ? 2 : 1; // on a tie the most specific key first
  return out.sort((a, b) => (b.score - a.score) || (spec(b.key) - spec(a.key))).slice(0, max || 6);
}
// record what one take measured: every syllable with a measurement adds to its tone-pair keys
function observe(store, syls, tones, m) {
  store.obs = store.obs || {};
  for (const s of m || []) { if (!s.ok) continue; for (const key of keysFor(syls, tones, s.k)) if (key[0] === "t") { const o = store.obs[key] || (store.obs[key] = [0, 0]); o[0]++; if (s.rms >= BIG) o[1]++; } }
  return store;
}
// sentences that contain a key: [{ item, ks: [syllable indexes] }], exact combinations first
function findSentences(items, key, fits) {
  const hits = [];
  for (const it of items) {
    let syls; try { syls = MA.parsePinyin(it.pinyin); } catch { continue; }
    if (!syls || !syls.length) continue;
    const tones = MA.sandhi(syls, it.zh).tones, ks = [];
    for (let k = 0; k < syls.length; k++) if (keysFor(syls, tones, k).includes(key)) ks.push(k);
    if (ks.length) hits.push({ item: it, ks, fit: fits ? fits(it.zh) : true });
  }
  for (let i = hits.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [hits[i], hits[j]] = [hits[j], hits[i]]; }
  return hits.sort((a, b) => (b.fit - a.fit) || (b.ks.length - a.ks.length));
}
// a broader key to fall back on when an exact combination has few sentences: x:zh3-sh2 → t:32
function broader(key) { if (key.startsWith("x:")) { const m = key.match(/^x:[a-z]+(\d)-[a-z]+(\d)$/); return m ? "t:" + m[1] + m[2] : null; } return null; }

window.PF = { BIG, SHOW, measure, biggest, keysFor, label, focusList, observe, findSentences, broader, nativeErrors, iniOf };
})();
