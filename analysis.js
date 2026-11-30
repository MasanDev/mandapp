/* Mandapp Skuggning – ljudanalys och pinyin. Ren JS, inga beroenden.
   Exponerar window.MA = { pinyin..., analyze, ... } */
(function () {
"use strict";
const SR = 16000;          // analys-samplingsfrekvens
const HOP = 160;           // 10 ms
const WIN = 640;           // 40 ms
const FMIN = 70, FMAX = 500;

/* ---------------- pinyin ---------------- */
const MARKS = { "ā":"a1","á":"a2","ǎ":"a3","à":"a4","ē":"e1","é":"e2","ě":"e3","è":"e4","ī":"i1","í":"i2","ǐ":"i3","ì":"i4","ō":"o1","ó":"o2","ǒ":"o3","ò":"o4","ū":"u1","ú":"u2","ǔ":"u3","ù":"u4","ǖ":"v1","ǘ":"v2","ǚ":"v3","ǜ":"v4","ü":"v0" };
const TM = { a: "āáǎàa", e: "ēéěèe", i: "īíǐìi", o: "ōóǒòo", u: "ūúǔùu", v: "ǖǘǚǜü" };
const INITIALS = ["zh","ch","sh","b","p","m","f","d","t","n","l","g","k","h","j","q","x","r","z","c","s","y","w"];
// Dela upp en pinyinsträng i stavelser med tonnummer. Klarar "yin2 hang2", "yínháng" (med blanksteg eller utan, om tonmärken finns) och "yin2hang2".
function parsePinyin(str) {
  if (!str) return [];
  let s = str.toLowerCase().replace(/u:/g, "v").replace(/[,.!?;:，。！？；：、“”"'()（）…·\-]/g, " ");
  // tonmärkt -> numrerat per ord
  const words = s.split(/\s+/).filter(Boolean);
  const out = [];
  for (let w of words) {
    if (/[1-5]/.test(w)) { const m = w.match(/[a-zv]+[1-5]?/g) || []; m.forEach(x => out.push(norm(x))); continue; }
    // tonmärkt: dela vid gränser med en enkel girig algoritm
    const plain = []; const tones = [];
    for (const ch of w) { if (MARKS[ch]) { const [b, t] = [MARKS[ch][0], +MARKS[ch][1]]; plain.push(b); tones.push(t); } else { plain.push(ch); tones.push(-1); } }
    const p = plain.join("");
    const parts = splitSyllables(p);
    let idx = 0;
    for (const part of parts) {
      let tone = 5; for (let k = idx; k < idx + part.length; k++) if (tones[k] > 0) tone = tones[k];
      idx += part.length; out.push(norm(part + tone));
    }
  }
  return out.filter(Boolean);
  function norm(x) { const m = x.match(/^([a-zv]+)([1-5])?$/); if (!m) return null; return { syl: m[1], tone: m[2] ? +m[2] : 5 }; }
}
const FINALS = ["iang","iong","uang","ueng","ang","eng","ing","ong","ian","iao","uai","uan","van","ai","ei","ao","ou","an","en","in","un","vn","ia","ie","iu","ua","uo","ui","ve","ue","er","a","o","e","i","u","v"];
function splitSyllables(p) {
  // DP: färst antal stavelser där alla delar är giltiga; vid lika föredras längre första del
  const n = p.length, best = new Array(n + 1).fill(null); best[n] = [];
  for (let i = n - 1; i >= 0; i--) {
    for (let len = Math.min(6, n - i); len > 0; len--) {
      const cand = p.slice(i, i + len); const rest = best[i + len];
      if (rest && isSyl(cand) && (!best[i] || rest.length + 1 < best[i].length)) best[i] = [cand, ...rest];
    }
  }
  return best[0] || [p];
}
function isSyl(s) { const { ini, fin } = splitIF(s); return FINALS.includes(fin) && (ini || /^[aoe]/.test(fin)); }
function splitIF(s) {
  for (const ini of INITIALS) if (s.startsWith(ini)) return { ini, fin: s.slice(ini.length) };
  return { ini: "", fin: s };
}
function marked(syl, tone) {
  const lo = syl; if (tone === 5 || !tone) return lo.replace(/v/g, "ü");
  let idx = -1;
  if (lo.includes("a")) idx = lo.indexOf("a"); else if (lo.includes("e")) idx = lo.indexOf("e"); else if (lo.includes("ou")) idx = lo.indexOf("o");
  else for (let i = lo.length - 1; i >= 0; i--) if ("aeiouv".includes(lo[i])) { idx = i; break; }
  if (idx < 0) return lo;
  return (lo.slice(0, idx) + TM[lo[idx]][tone - 1] + lo.slice(idx + 1)).replace(/v/g, "ü");
}
// Description of initial/final + common traps (inspired by Hacking Chinese). Strings are English source text for i18n (window.t).
const T = (s, v) => (window.t ? window.t(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)));
const INI_INFO = {
  b: ["unaspirated", "Like an English p without a puff of air, almost b. No breath."], p: ["aspirated", "Strong puff of air, more than English p."],
  d: ["unaspirated", "Like t without a puff of air."], t: ["aspirated", "Strong puff of air."],
  g: ["unaspirated", "Like k without a puff of air."], k: ["aspirated", "Strong puff of air."],
  z: ["unaspirated affricate", "ts without a puff (as in 'cats')."], c: ["aspirated affricate", "ts + strong puff. Not an English c/s!"],
  zh: ["unaspirated retroflex", "Tongue tip curled back toward the palate, no puff."], ch: ["aspirated retroflex", "Tongue tip curled back + strong puff."],
  sh: ["retroflex fricative", "Tongue tip curled back; darker than English sh in 'shoe'."], r: ["retroflex", "Like sh but voiced, close to the s in 'pleasure'."],
  j: ["unaspirated palatal", "Tongue body against the palate, lips spread, no puff. Not English j!"], q: ["aspirated palatal", "Like j but with a strong puff. Not kw!"],
  x: ["palatal fricative", "A light hissing sound with spread lips, between s and sh."],
  s: ["fricative", "Sharp s."], f: ["fricative", "Like English f."], h: ["fricative", "Harsher than English h, more like German ch in 'Bach'."],
  m: ["nasal", ""], n: ["nasal", ""], l: ["lateral", ""], y: ["semivowel", ""], w: ["semivowel", ""], "": ["no initial", ""]
};
const ASP = { p: 1, t: 1, k: 1, c: 1, ch: 1, q: 1 }, UNASP = { b: 1, d: 1, g: 1, z: 1, zh: 1, j: 1 };
const AFFR = { z: 1, c: 1, zh: 1, ch: 1, j: 1, q: 1 };
function sylInfo(syl, tone) {
  const { ini, fin } = splitIF(syl);
  const traps = [];
  if (ASP[ini]) traps.push(T("Aspirated: breathe out strongly"));
  if (UNASP[ini]) traps.push(T("Unaspirated: no puff of air"));
  if (["j","q","x","y"].includes(ini) && fin.startsWith("u")) traps.push(T("u after {i} is pronounced ü", { i: ini }));
  if (ini === "q") traps.push(T("q is not kw"));
  if (ini === "x") traps.push(T("x is not ks"));
  if (ini === "c") traps.push(T("c is ts + puff"));
  if (["zh","ch","sh","r","z","c","s"].includes(ini) && fin === "i") traps.push(T("i after {i} is a buzzing sound, not i", { i: ini }));
  if (fin === "e") traps.push(T("e is a sound far back in the mouth (ɤ), not English e"));
  if (/ng$/.test(fin)) traps.push(T("-ng: close with the back of the tongue, as in 'long'"));
  else if (/n$/.test(fin)) traps.push(T("-n: close with the tongue tip at the front"));
  if (fin === "ian") traps.push(T("ian sounds almost like 'yen'"));
  if (fin === "ui") traps.push("ui = uei");
  if (fin === "iu") traps.push("iu = iou");
  if (fin === "un" && !["j","q","x","y"].includes(ini)) traps.push("un = uen");
  if (fin === "ong") traps.push(T("ong: o toward u, rounded"));
  if (fin === "eng") traps.push(T("eng: e as in 'the', not as in 'bed'"));
  if (tone === 3) traps.push(T("Third tone: usually just low, not rising"));
  if (tone === 5) traps.push(T("Neutral tone: short and light"));
  const inf = INI_INFO[ini] || ["", ""];
  return { ini, fin, iniKind: inf[0] ? T(inf[0]) : "", iniTip: inf[1] ? T(inf[1]) : "", traps };
}
// Tonsandhi: returnerar uttalade toner
function sandhi(syls, hanzi) {
  const t = syls.map(s => s.tone); const chars = hanzi ? [...hanzi].filter(c => /[\u3400-\u9fff]/.test(c)) : [];
  const notes = [];
  for (let i = 0; i < t.length - 1; i++) {
    const c = chars[i];
    if (c === "不" && syls[i].syl === "bu" && t[i] === 4 && syls[i + 1].tone === 4) { t[i] = 2; notes.push(T("不 before a fourth tone is pronounced bú")); }
    else if (c === "一" && syls[i].syl === "yi" && t[i] === 1) {
      if (syls[i + 1].tone === 4) { t[i] = 2; notes.push(T("一 before a fourth tone is pronounced yí")); }
      else if ([1, 2, 3].includes(syls[i + 1].tone)) { t[i] = 4; notes.push(T("一 before tones 1–3 is pronounced yì")); }
    }
  }
  // 3+3: the left one becomes 2 (simplified, from the right in chains)
  for (let i = t.length - 2; i >= 0; i--) if (syls[i].tone === 3 && t[i + 1] === 3 && syls[i + 1].tone === 3) { t[i] = 2; notes.push(T("Two third tones in a row: the first is pronounced as a second tone")); }
  return { tones: t, notes: [...new Set(notes)] };
}

/* ---------------- DSP ---------------- */
async function toMono16k(arrayBuffer) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC(); let buf;
  try { buf = await ac.decodeAudioData(arrayBuffer.slice(0)); } finally { try { ac.close(); } catch {} }
  return resample(buf);
}
async function resample(buf) {
  const len = Math.ceil(buf.duration * SR);
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const oc = new OAC(1, Math.max(1, len), SR);
  const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start();
  const out = await oc.startRendering();
  return out.getChannelData(0).slice();
}
// YIN på ett fönster; returnerar [f0, aperiodicitet]
function yin(x, off, n, sr, fmin, fmax) {
  const tmin = Math.floor(sr / fmax), tmax = Math.min(Math.floor(sr / fmin), Math.floor(n / 2));
  const W = n - tmax; if (W < 32) return [0, 1];
  const d = new Float32Array(tmax + 1);
  for (let tau = 1; tau <= tmax; tau++) {
    let s = 0; for (let j = 0; j < W; j++) { const v = x[off + j] - x[off + j + tau]; s += v * v; } d[tau] = s;
  }
  let run = 0; const cm = new Float32Array(tmax + 1); cm[0] = 1;
  for (let tau = 1; tau <= tmax; tau++) { run += d[tau]; cm[tau] = run > 0 ? d[tau] * tau / run : 1; }
  let tau = -1;
  for (let t = tmin; t <= tmax; t++) { if (cm[t] < 0.15) { while (t + 1 <= tmax && cm[t + 1] < cm[t]) t++; tau = t; break; } }
  if (tau < 0) { let mi = tmin; for (let t = tmin; t <= tmax; t++) if (cm[t] < cm[mi]) mi = t; if (cm[mi] > 0.35) return [0, cm[mi]]; tau = mi; }
  // parabolisk interpolation
  let bt = tau;
  if (tau > 1 && tau < tmax) { const a = cm[tau - 1], b = cm[tau], c = cm[tau + 1]; const den = a - 2 * b + c; if (den) bt = tau + 0.5 * (a - c) / den; }
  return [sr / bt, cm[tau]];
}
// liten radix-2 FFT (in place), returnerar magnitud^2 för halva spektrumet
function powerSpectrum(frame) {
  const n = frame.length; const re = Float32Array.from(frame), im = new Float32Array(n);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) { const ur = re[i + j], ui = im[i + j]; const vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci; const vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
        re[i + j] = ur + vr; im[i + j] = ui + vi; re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi; const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr; } }
  }
  const p = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i]; return p;
}
const NFFT = 512; const HANN = new Float32Array(NFFT).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (NFFT - 1)));
const MEL = (() => { // 24 triangelfilter 100–7600 Hz
  const nb = 24, mel = f => 2595 * Math.log10(1 + f / 700), inv = m => 700 * (Math.pow(10, m / 2595) - 1);
  const lo = mel(100), hi = mel(7600); const pts = []; for (let i = 0; i < nb + 2; i++) pts.push(Math.floor(inv(lo + (hi - lo) * i / (nb + 1)) / SR * NFFT));
  const f = []; for (let b = 0; b < nb; b++) f.push([pts[b], pts[b + 1], pts[b + 2]]); return f;
})();
function frames(x) {
  const n = Math.max(0, Math.floor((x.length - WIN) / HOP) + 1);
  const F = { n, rms: new Float32Array(n), db: new Float32Array(n), f0: new Float32Array(n), ap: new Float32Array(n), zcr: new Float32Array(n), cent: new Float32Array(n), hf: new Float32Array(n), mel: [] };
  const buf = new Float32Array(NFFT);
  for (let i = 0; i < n; i++) {
    const off = i * HOP; let s = 0, z = 0;
    for (let j = 0; j < WIN; j++) { const v = x[off + j]; s += v * v; if (j && (v >= 0) !== (x[off + j - 1] >= 0)) z++; }
    const rms = Math.sqrt(s / WIN); F.rms[i] = rms; F.db[i] = 20 * Math.log10(rms + 1e-7); F.zcr[i] = z / WIN;
    const [f0, ap] = yin(x, off, WIN, SR, FMIN, FMAX); F.f0[i] = f0; F.ap[i] = ap;
    const c = off + (WIN >> 1) - (NFFT >> 1);
    for (let j = 0; j < NFFT; j++) { const k = c + j; buf[j] = (k >= 0 && k < x.length ? x[k] : 0) * HANN[j]; }
    const p = powerSpectrum(buf); let tot = 0, wsum = 0, hfe = 0;
    for (let k = 1; k < p.length; k++) { const f = k * SR / NFFT; tot += p[k]; wsum += p[k] * f; if (f > 3000) hfe += p[k]; }
    F.cent[i] = tot ? wsum / tot : 0; F.hf[i] = tot ? hfe / tot : 0;
    const m = new Float32Array(MEL.length);
    for (let b = 0; b < MEL.length; b++) { const [a, cc, d] = MEL[b]; let e = 0; for (let k = a; k <= d; k++) { const w = k < cc ? (k - a) / ((cc - a) || 1) : (d - k) / ((d - cc) || 1); if (w > 0) e += w * p[k]; } m[b] = Math.log(e + 1e-9); }
    F.mel.push(m);
  }
  return F;
}
function pct(arr, p) { const a = Array.from(arr).sort((x, y) => x - y); if (!a.length) return 0; return a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))]; }
const st = (f, ref) => 12 * Math.log2(f / ref);

/* ---------------- analys ---------------- */
// x: Float32Array 16 kHz. nSyl: förväntat antal stavelser (kan vara 0 = okänt)
function analyze(x, nSyl) {
  const F = frames(x); const n = F.n;
  if (n < 10) return { ok: false, reason: T("Recording too short.") };
  const floor = pct(F.db, 0.1), peak = pct(F.db, 0.98);
  if (peak - floor < 15) return { ok: false, reason: T("Hardly any speech heard. Speak closer to the microphone.") };
  const actTh = floor + Math.max(10, (peak - floor) * 0.25);
  const active = new Uint8Array(n), voiced = new Uint8Array(n);
  for (let i = 0; i < n; i++) { active[i] = F.db[i] > actTh ? 1 : 0; voiced[i] = active[i] && F.f0[i] > 0 && F.ap[i] < 0.3 ? 1 : 0; }
  // oktavfel: median-filtrera f0 och korrigera hopp
  const vf = []; for (let i = 0; i < n; i++) if (voiced[i]) vf.push(F.f0[i]);
  const med = pct(vf, 0.5) || 150;
  for (let i = 0; i < n; i++) if (voiced[i]) { let f = F.f0[i]; while (f > med * 1.8) f /= 2; while (f < med / 1.8) f *= 2; F.f0[i] = f; }
  const f0s = medianFilter(F.f0, voiced, 5);
  // tonande sektioner
  let runs = [];
  for (let i = 0; i < n;) { if (!voiced[i]) { i++; continue; } let j = i; while (j < n && voiced[j]) j++; runs.push([i, j]); i = j; }
  runs = mergeRuns(runs, 4).filter(r => r[1] - r[0] >= 5);
  if (!runs.length) return { ok: false, reason: T("No voiced speech found. Try again a little louder.") };
  if (nSyl > 0) {
    let guard = 0;
    while (runs.length > nSyl && guard++ < 50) { // slå ihop minsta glipan
      let bi = 0, bg = 1e9; for (let i = 0; i < runs.length - 1; i++) { const g = runs[i + 1][0] - runs[i][1]; if (g < bg) { bg = g; bi = i; } }
      runs.splice(bi, 2, [runs[bi][0], runs[bi + 1][1]]);
    }
    guard = 0;
    while (runs.length < nSyl && guard++ < 50) { // dela längsta vid energiminimum
      let bi = 0; for (let i = 1; i < runs.length; i++) if (runs[i][1] - runs[i][0] > runs[bi][1] - runs[bi][0]) bi = i;
      const [a, b] = runs[bi]; if (b - a < 14) break;
      const lo = a + Math.floor((b - a) * 0.2), hi = b - Math.floor((b - a) * 0.2);
      let mi = lo; const sm = smooth(F.db, 3); for (let i = lo; i < hi; i++) if (sm[i] < sm[mi]) mi = i;
      // pitch-hopp kan också markera gräns
      runs.splice(bi, 1, [a, mi], [mi + 1, b]);
    }
  }
  // tonhöjd i halvtoner relativt talarens median
  const allSt = []; for (const [a, b] of runs) for (let i = a; i < b; i++) if (f0s[i] > 0) allSt.push(st(f0s[i], med));
  const p10 = pct(allSt, 0.1), p90 = pct(allSt, 0.9);
  const range = Math.max(3, p90 - p10);
  const syls = runs.map(([a, b], k) => {
    const cont = []; for (let i = a; i < b; i++) if (f0s[i] > 0) cont.push(st(f0s[i], med));
    // konsonantdel före röststart: aktiva, icke tonande ramar direkt före a
    let c0 = a; const prevEnd = k ? runs[k - 1][1] : 0;
    while (c0 - 1 >= prevEnd && active[c0 - 1] && !voiced[c0 - 1] && a - c0 < 30) c0--;
    const consMs = (a - c0) * 10;
    let cent = 0, hf = 0, zc = 0; if (a > c0) { for (let i = c0; i < a; i++) { cent += F.cent[i]; hf += F.hf[i]; zc += F.zcr[i]; } cent /= (a - c0); hf /= (a - c0); zc /= (a - c0); }
    // energiburst (stopp) – brant ökning precis före konsonantdelen
    return { a, b, c0, durMs: (b - a) * 10, consMs, consCent: cent, consHf: hf, consZcr: zc, contour: resampleArr(cont, 12), raw: cont, mel: F.mel.slice(a, b) };
  });
  // global kurva (för ritning)
  const curve = []; for (let i = 0; i < n; i++) curve.push(f0s[i] > 0 && active[i] ? st(f0s[i], med) : null);
  return { ok: true, n, med, range, p10, p90, syls, curve, db: Array.from(F.db), actTh, durMs: n * 10 };
}
function medianFilter(a, mask, k) { const o = new Float32Array(a.length); const h = k >> 1; for (let i = 0; i < a.length; i++) { if (!mask[i]) continue; const w = []; for (let j = i - h; j <= i + h; j++) if (j >= 0 && j < a.length && mask[j]) w.push(a[j]); w.sort((x, y) => x - y); o[i] = w[w.length >> 1]; } return o; }
function smooth(a, k) { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { let s = 0, c = 0; for (let j = i - k; j <= i + k; j++) if (j >= 0 && j < a.length) { s += a[j]; c++; } o[i] = s / c; } return o; }
function mergeRuns(r, gap) { const o = []; for (const x of r) { if (o.length && x[0] - o[o.length - 1][1] <= gap) o[o.length - 1][1] = x[1]; else o.push(x.slice()); } return o; }
function resampleArr(a, m) { if (!a.length) return new Array(m).fill(0); const o = []; for (let i = 0; i < m; i++) { const t = i * (a.length - 1) / (m - 1 || 1); const lo = Math.floor(t), hi = Math.min(a.length - 1, lo + 1); o.push(a[lo] + (a[hi] - a[lo]) * (t - lo)); } return o; }

/* ---------------- tonbedömning ---------------- */
// Mallar i "normerade halvtoner" där talarens p10..p90 ≈ -4..+4
const TPL = {
  1: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
  2: [-1, -1.2, -1.2, -1, -0.6, 0, 0.6, 1.3, 2, 2.6, 3.1, 3.5],
  3: [-2, -2.6, -3.2, -3.7, -4.1, -4.4, -4.5, -4.5, -4.4, -4.2, -4, -3.8],
  4: [4, 4.2, 4, 3.4, 2.6, 1.7, 0.8, -0.2, -1.2, -2.2, -3, -3.6],
};
function normContour(c, an) { const scale = Math.min(2, Math.max(0.5, 8 / an.range)); const mid = (an.p10 + an.p90) / 2; return c.map(v => (v - mid) * scale); }
function classifyTone(syl, an, posLast) {
  if (!syl.raw.length) return { tone: 0, conf: 0, scores: {} };
  const c = normContour(syl.contour, an);
  const scores = {};
  for (const t of [1, 2, 3, 4]) {
    let tpl = TPL[t];
    if (t === 3 && posLast) tpl = [-2, -2.8, -3.6, -4.2, -4.5, -4.5, -4.2, -3.6, -2.8, -1.8, -0.8, 0]; // full tredje ton i slutet
    const cm = mean(c), tm = mean(tpl);
    let shape = 0, lvl = (cm - tm) ** 2;
    for (let i = 0; i < c.length; i++) shape += ((c[i] - cm) - (tpl[i] - tm)) ** 2;
    scores[t] = shape / c.length + 0.35 * lvl;
    if (t === 3 && posLast) { // tillåt även halv tredje ton i slutet
      const tpl2 = TPL[3]; const tm2 = mean(tpl2); let s2 = 0; for (let i = 0; i < c.length; i++) s2 += ((c[i] - cm) - (tpl2[i] - tm2)) ** 2; scores[t] = Math.min(scores[t], s2 / c.length + 0.35 * (cm - tm2) ** 2);
    }
  }
  const sorted = Object.entries(scores).sort((a, b) => a[1] - b[1]);
  const best = +sorted[0][0]; const conf = Math.max(0, Math.min(1, (sorted[1][1] - sorted[0][1]) / (sorted[1][1] + 1e-6)));
  const start = mean(c.slice(0, 3)), end = mean(c.slice(-3)), lo = Math.min(...c), hi = Math.max(...c);
  return { tone: best, conf, scores, start, end, lo, hi, norm: c };
}
function mean(a) { return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0; }

/* ---------------- jämförelse ---------------- */
function dtw(a, b, distFn) {
  const n = a.length, m = b.length; if (!n || !m) return { cost: Infinity, path: [] };
  const D = new Float32Array((n + 1) * (m + 1)).fill(Infinity); D[0] = 0;
  const w = Math.max(Math.abs(n - m) + 5, Math.floor(Math.max(n, m) * 0.3));
  for (let i = 1; i <= n; i++) {
    const jc = Math.round(i * m / n);
    for (let j = Math.max(1, jc - w); j <= Math.min(m, jc + w); j++) {
      const d = distFn(a[i - 1], b[j - 1]);
      D[i * (m + 1) + j] = d + Math.min(D[(i - 1) * (m + 1) + j], D[i * (m + 1) + j - 1], D[(i - 1) * (m + 1) + j - 1]);
    }
  }
  const path = []; let i = n, j = m;
  while (i > 0 && j > 0) { path.push([i - 1, j - 1]); const a1 = D[(i - 1) * (m + 1) + j - 1], a2 = D[(i - 1) * (m + 1) + j], a3 = D[i * (m + 1) + j - 1]; if (a1 <= a2 && a1 <= a3) { i--; j--; } else if (a2 <= a3) i--; else j--; }
  path.reverse();
  return { cost: D[n * (m + 1) + m] / (n + m), path };
}
function melDist(a, b) { let s = 0; const ma = mean(a), mb = mean(b); for (let i = 0; i < a.length; i++) { const d = (a[i] - ma) - (b[i] - mb); s += d * d; } return Math.sqrt(s / a.length); }
// Jämför användarens analys (u) mot native (m), stavelse för stavelse
function compareToModel(u, m) {
  const out = [];
  const k = Math.min(u.syls.length, m.syls.length);
  for (let i = 0; i < k; i++) {
    const us = u.syls[i], ms = m.syls[i];
    const uc = normContour(us.contour, u), mc = normContour(ms.contour, m);
    let pd = 0; const um = mean(uc), mm = mean(mc); for (let j = 0; j < uc.length; j++) pd += ((uc[j] - um) - (mc[j] - mm)) ** 2;
    pd = Math.sqrt(pd / uc.length);
    const sd = us.mel.length && ms.mel.length ? dtw(us.mel, ms.mel, melDist).cost : null;
    out.push({ pitchDist: pd, specDist: sd, durRatio: us.durMs / (ms.durMs || 1), consRatio: ms.consMs ? us.consMs / ms.consMs : null, centDiff: us.consCent - ms.consCent, uMove: uc[uc.length - 1] - uc[0], mMove: mc[mc.length - 1] - mc[0] });
  }
  // global DTW på tonkurvan för ritning
  const ua = interpCurve(u.curve), ma2 = interpCurve(m.curve);
  const g = dtw(ua.v, ma2.v, (x, y) => Math.abs(x - y));
  return { syl: out, global: g, ua, ma: ma2 };
}
function interpCurve(c) { // fyll luckor linjärt inom tal, trimma ändar
  let s = c.findIndex(v => v != null), e = c.length - 1; while (e >= 0 && c[e] == null) e--;
  if (s < 0) return { v: [], off: 0 };
  const v = c.slice(s, e + 1); let last = null;
  for (let i = 0; i < v.length; i++) { if (v[i] != null) { if (last != null && i - last > 1) for (let k = last + 1; k < i; k++) v[k] = v[last] + (v[i] - v[last]) * (k - last) / (i - last); last = i; } }
  return { v: v.filter((x, i) => i % 2 === 0), off: s }; // 20 ms upplösning
}

/* ---------------- bedömning per stavelse ---------------- */
const TONE_NAME = { 1: "första", 2: "andra", 3: "tredje", 4: "fjärde", 5: "neutral" };
function judge(an, pinyinSyls, spokenTones, cmp) {
  const rows = [];
  const N = Math.min(an.syls.length, pinyinSyls.length);
  for (let i = 0; i < pinyinSyls.length; i++) {
    const py = pinyinSyls[i]; const info = sylInfo(py.syl, py.tone); const exp = spokenTones[i];
    const row = { py, info, exp, heard: null, toneOk: null, tips: [], ini: null, sim: null };
    if (i >= N) { row.tips.push("Hittade inte den här stavelsen i inspelningen."); rows.push(row); continue; }
    const s = an.syls[i]; const cl = classifyTone(s, an, i === pinyinSyls.length - 1);
    row.heard = cl.tone; row.toneConf = cl.conf; row.durMs = s.durMs; row.contour = cl.norm;
    if (exp === 5) { row.toneOk = s.durMs < 260 ? true : null; if (s.durMs >= 260) row.tips.push("Neutral ton: gör stavelsen kortare och lättare."); }
    else {
      row.toneOk = cl.tone === exp;
      const mv = cl.end - cl.start;
      if (!row.toneOk) {
        if (exp === 1) row.tips.push(mv < -2 ? "Första ton ska ligga högt och plant. Du föll " + fmt(-mv) + " halvtoner." : mv > 2 ? "Första ton ska vara plan. Du steg " + fmt(mv) + " halvtoner." : "Lägg första ton högre i ditt register.");
        if (exp === 2) row.tips.push(mv < 1.5 ? "Andra ton ska stiga tydligt (ungefär 5 halvtoner). Du steg bara " + fmt(Math.max(0, mv)) + "." : "Börja andra ton lägre, i mitten av registret.");
        if (exp === 3) row.tips.push(cl.lo > -2 ? "Tredje ton ska gå riktigt lågt, nästan knarrigt. Sänk dig mer." : "Tredje ton: stanna i botten i stället för att stiga.");
        if (exp === 4) row.tips.push(mv > -3 ? "Fjärde ton ska falla från toppen till botten. Du föll bara " + fmt(Math.max(0, -mv)) + " halvtoner." : "Börja fjärde ton högre.");
        if (cl.tone && exp !== cl.tone) row.tips.push("Lät mest som " + TONE_NAME[cl.tone] + " ton.");
      }
      if (exp === 3 && s.durMs < 120) row.tips.push("Tredje ton blev väldigt kort.");
    }
    // initial
    const ini = info.ini;
    if (ASP[ini] || UNASP[ini]) {
      const asp = !!ASP[ini]; const thr = AFFR[ini] ? 80 : 50; const ms = s.consMs;
      const okA = asp ? ms >= thr : ms < thr + (AFFR[ini] ? 10 : 0);
      row.ini = { kind: asp ? "aspirerad" : "oaspirerad", ms, ok: okA };
      if (!okA) row.tips.push(asp ? "Mer luftpuff på " + ini + ": brus före vokalen var " + ms + " ms, sikta på över " + thr + " ms." : "Mindre luftpuff på " + ini + " (" + ms + " ms). Det ska låta nästan tonande.");
    } else if (["s", "sh", "x"].includes(ini) && s.consMs >= 40) {
      const c = Math.round(s.consCent); let heard = c > 5200 ? "s" : c > 3900 ? "x" : "sh";
      row.ini = { kind: "frikativa", cent: c, heard, ok: heard === ini };
      if (heard !== ini) row.tips.push("Ditt " + ini + " lät mer som " + heard + " (tyngdpunkt " + (c / 1000).toFixed(1).replace(".", ",") + " kHz). " + (ini === "sh" ? "Böj tungspetsen bakåt." : ini === "x" ? "Tungryggen mot gommen, spridda läppar." : "Tungspetsen fram mot tänderna."));
    }
    if (cmp && cmp.syl[i]) {
      const c = cmp.syl[i];
      const simP = Math.max(0, 100 - c.pitchDist * 18), simS = c.specDist != null ? Math.max(0, 100 - (c.specDist - 0.6) * 60) : null;
      row.sim = { pitch: Math.round(simP), spec: simS == null ? null : Math.round(Math.min(100, simS)), dur: c.durRatio };
      if (c.durRatio > 1.6) row.tips.push("Stavelsen var mycket längre än native.");
      else if (c.durRatio < 0.55) row.tips.push("Stavelsen var mycket kortare än native.");
      if (c.consRatio != null && (ASP[ini]) && c.consRatio < 0.5) row.tips.push("Native har dubbelt så lång luftpuff som du.");
      if (simS != null && simS < 45) row.tips.push("Ljudet skiljer sig från native. Lyssna på final och vokal (" + info.fin + ").");
    }
    rows.push(row);
  }
  const toneRows = rows.filter(r => r.toneOk !== null && r.exp !== 5);
  const toneScore = toneRows.length ? Math.round(toneRows.filter(r => r.toneOk).length / toneRows.length * 100) : null;
  const iniRows = rows.filter(r => r.ini); const iniScore = iniRows.length ? Math.round(iniRows.filter(r => r.ini.ok).length / iniRows.length * 100) : null;
  const sims = rows.filter(r => r.sim).map(r => r.sim.pitch); const simScore = sims.length ? Math.round(mean(sims)) : null;
  return { rows, toneScore, iniScore, simScore, sylFound: an.syls.length };
}
function fmt(v) { return (Math.round(v * 10) / 10).toString().replace(".", ","); }

// syntetisk tonkurva för ritning när native saknas
function templateCurve(tones, durs) { const pts = []; tones.forEach((t, i) => { const tpl = t === 5 ? [0, 0, -0.5, -1, -1.2, -1.5, -1.5, -1.5, -1.5, -1.5, -1.5, -1.5] : TPL[t]; const n = Math.max(4, Math.round((durs[i] || 250) / 20)); for (let k = 0; k < n; k++) pts.push(tpl[Math.round(k * 11 / (n - 1))]); pts.push(null); }); return pts; }

/* ---------------- tonkurva för skuggning: pYIN + utfyllnad + Chao-skala ---------------- */
// pYIN (Mauch & Dixon 2014): YIN-kandidater med sannolikheter från en beta-fördelning av trösklar,
// sedan Viterbi över tonhöjd × tonande/tonlöst så att kurvan inte hoppar oktaver och tonlöst markeras.
const PY = { FMIN: 50, FMAX: 500, WIN: 800, BINS_PER_ST: 5 };
PY.NB = Math.ceil(12 * Math.log2(PY.FMAX / PY.FMIN) * PY.BINS_PER_ST) + 1;
const BETA = (() => { // beta(2, 18) över trösklar 0.01..1.00
  const a = 2, b = 18, ths = [], w = []; let s = 0;
  for (let i = 1; i <= 100; i++) { const x = i / 100; const v = Math.pow(x, a - 1) * Math.pow(1 - x + 1e-9, b - 1); ths.push(x); w.push(v); s += v; }
  return { ths, w: w.map(v => v / s) };
})();
function cmndf(x, off, n, tmax) {
  const W = n - tmax, d = new Float32Array(tmax + 1), cm = new Float32Array(tmax + 1);
  for (let tau = 1; tau <= tmax; tau++) { let s = 0; for (let j = 0; j < W; j++) { const v = x[off + j] - x[off + j + tau]; s += v * v; } d[tau] = s; }
  let run = 0; cm[0] = 1; for (let tau = 1; tau <= tmax; tau++) { run += d[tau]; cm[tau] = run > 0 ? d[tau] * tau / run : 1; }
  return cm;
}
// kandidater för en ruta: [[f0, p], ...]
function pyinFrame(x, off) {
  const tmin = Math.floor(SR / PY.FMAX), tmax = Math.floor(SR / PY.FMIN);
  const cm = cmndf(x, off, PY.WIN, tmax);
  const mins = []; for (let t = tmin + 1; t < tmax; t++) if (cm[t] < cm[t - 1] && cm[t] <= cm[t + 1]) mins.push(t);
  if (!mins.length) return [];
  let gmin = mins[0]; for (const t of mins) if (cm[t] < cm[gmin]) gmin = t;
  const prob = new Map();
  for (let k = 0; k < BETA.ths.length; k++) {
    const th = BETA.ths[k]; let pick = -1;
    for (const t of mins) if (cm[t] < th) { pick = t; break; }
    if (pick < 0) { prob.set(gmin, (prob.get(gmin) || 0) + BETA.w[k] * 0.01); } else prob.set(pick, (prob.get(pick) || 0) + BETA.w[k]);
  }
  const out = [];
  for (const [t, p] of prob) {
    let bt = t; const a = cm[t - 1], b = cm[t], c = cm[t + 1], den = a - 2 * b + c; if (den) bt = t + 0.5 * (a - c) / den;
    out.push([SR / bt, p]);
  }
  return out;
}
function pyin(x) {
  const n = Math.max(0, Math.floor((x.length - PY.WIN) / HOP) + 1);
  if (n < 5) return null;
  const NB = PY.NB, db = new Float32Array(n), cands = [];
  for (let i = 0; i < n; i++) {
    const off = i * HOP; let s = 0; for (let j = 0; j < PY.WIN; j++) { const v = x[off + j]; s += v * v; }
    db[i] = 10 * Math.log10(s / PY.WIN + 1e-12);
  }
  const peak = pct(db, 0.98);
  for (let i = 0; i < n; i++) cands.push(db[i] > peak - 50 ? pyinFrame(x, i * HOP) : []);
  // Viterbi: tillstånd 0..NB-1 tonande, NB..2NB-1 tonlöst (samma tonhöjdsfack)
  const MAXJ = 3 * PY.BINS_PER_ST, LSW = Math.log(0.01), LST = Math.log(0.99);
  const tw = []; let ts = 0; for (let j = -MAXJ; j <= MAXJ; j++) { const v = MAXJ + 1 - Math.abs(j); tw.push(v); ts += v; }
  const ltw = tw.map(v => Math.log(v / ts));
  const S = 2 * NB, bp = new Int16Array(n * S); let dp = new Float64Array(S).fill(-Math.log(S));
  const obs = new Float64Array(S);
  for (let i = 0; i < n; i++) {
    obs.fill(0); let pv = 0;
    // svaga rutor (långt under toppen) räknas som mer sannolikt tonlösa
    const damp = Math.max(0, Math.min(1, (db[i] - (peak - 45)) / 20));
    for (const [f, p0] of cands[i]) { if (f < PY.FMIN || f > PY.FMAX) continue; const p = p0 * damp; const b = Math.round(12 * Math.log2(f / PY.FMIN) * PY.BINS_PER_ST); if (b >= 0 && b < NB) { obs[b] += p; pv += p; } }
    pv = Math.min(0.99, pv); const uo = (1 - pv) / NB;
    for (let b = 0; b < NB; b++) { obs[b] = Math.log(obs[b] * 0.99 + 1e-6 / NB); obs[NB + b] = Math.log(uo + 1e-6 / NB); }
    if (i === 0) { for (let s = 0; s < S; s++) dp[s] += obs[s]; continue; }
    const nd = new Float64Array(S).fill(-1e30);
    for (let s = 0; s < S; s++) {
      const v = s < NB, b = v ? s : s - NB; let best = -1e30, arg = 0;
      for (let j = -MAXJ; j <= MAXJ; j++) {
        const pb = b + j; if (pb < 0 || pb >= NB) continue; const lt = ltw[j + MAXJ];
        const a1 = dp[pb] + lt + (v ? LST : LSW), a2 = dp[NB + pb] + lt + (v ? LSW : LST);
        if (a1 > best) { best = a1; arg = pb; } if (a2 > best) { best = a2; arg = NB + pb; }
      }
      nd[s] = best + obs[s]; bp[i * S + s] = arg;
    }
    dp = nd;
  }
  let s = 0; for (let k = 1; k < S; k++) if (dp[k] > dp[s]) s = k;
  const f0 = new Float32Array(n), voiced = new Uint8Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const b = s < NB ? s : s - NB; if (s < NB) { voiced[i] = 1; // förfina mot närmaste kandidat i facket
      let fb = PY.FMIN * Math.pow(2, b / PY.BINS_PER_ST / 12), best = fb, bd = 1e9; for (const [f] of cands[i]) { const d = Math.abs(12 * Math.log2(f / fb)); if (d < bd && d < 0.3) { bd = d; best = f; } } f0[i] = best; }
    if (i > 0) s = bp[i * S + s];
  }
  return { f0, voiced, db, peak, n };
}
// Hela kedjan: pYIN → trimma tystnad → halvtoner mot talarens median → medianfilter → fyll tonlösa luckor
// (markeras i fill) → Chao-skala 1–5 från talarens eget register (5:e–95:e percentilen).
function pitchTrack(x) {
  const P = pyin(x); if (!P) return null;
  const { f0, voiced, db, peak, n } = P;
  const floor = pct(db, 0.05); if (peak - floor < 12) return null;
  const th = Math.max(floor + 8, peak - 40);
  let a = 0, b = n - 1; while (a < n && db[a] < th) a++; while (b > a && db[b] < th) b--;
  if (b - a < 5) return null;
  a = Math.max(0, a - 3); b = Math.min(n - 1, b + 3);
  const vf = []; for (let i = a; i <= b; i++) if (voiced[i]) vf.push(f0[i]);
  if (vf.length < 5) return null;
  const med = pct(vf, 0.5);
  const len = b - a + 1, raw = new Array(len).fill(null), en = [];
  for (let i = 0; i < len; i++) { const k = a + i; if (voiced[k]) raw[i] = 12 * Math.log2(f0[k] / med); en.push(Math.max(0, Math.min(1, (db[k] - floor) / ((peak - floor) || 1)))); }
  // ta bort korta tonande öar (< 30 ms), oftast brus eller knarr
  for (let i = 0; i < len; i++) if (raw[i] != null) { let j = i; while (j < len && raw[j] != null) j++; if (j - i < 3) for (let k = i; k < j; k++) raw[k] = null; i = j; }
  const sm = smoothVoiced(raw);
  const st = sm.slice(), fill = new Uint8Array(len);
  for (let i = 0; i < len; i++) if (st[i] == null) {
    let j = i; while (j < len && st[j] == null) j++;
    if (i > 0 && j < len && j - i <= 35) for (let k = i; k < j; k++) { st[k] = st[i - 1] + (st[j] - st[i - 1]) * (k - i + 1) / (j - i + 1); fill[k] = 1; }
    i = j;
  }
  const vs = sm.filter(v => v != null); let lo = pct(vs, 0.05), hi = pct(vs, 0.95);
  if (hi - lo < 6) { const m = (hi + lo) / 2; lo = m - 3; hi = m + 3; }
  const ch = st.map(v => v == null ? null : 1 + 4 * (v - lo) / (hi - lo));
  return { st, raw: sm, fill, ch, en, lo, hi, startSec: a * HOP / SR, endSec: (b * HOP + PY.WIN) / SR, medHz: med, hop: HOP / SR, off: PY.WIN / 2 / SR };
}
// median (5) + medelvärde (3) inom varje tonande sträcka
function smoothVoiced(a) {
  const n = a.length, m = a.slice();
  for (let i = 0; i < n; i++) if (a[i] != null) { const w = []; for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < n && a[j] != null) w.push(a[j]); w.sort((x, y) => x - y); m[i] = w[w.length >> 1]; }
  const o = m.slice();
  for (let i = 0; i < n; i++) if (m[i] != null) { let s = 0, c = 0; for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < n && m[j] != null) { s += m[j]; c++; } o[i] = s / c; }
  return o;
}
// Halvtoner relativt median → Chao (för livekurvan under inspelning, när registret ännu inte är känt)
const liveChao = v => v == null ? null : 3 + v / 3;

// DTW mellan två kurvor (Chao + energi). Returnerar för varje ruta i a motsvarande ruta i b.
function dtwMap(A, B) {
  const n = A.ch.length, m = B.ch.length; if (!n || !m) return null;
  const fa = i => [A.ch[i] == null ? 3 : A.ch[i], A.en[i] * 4], fb = j => [B.ch[j] == null ? 3 : B.ch[j], B.en[j] * 4];
  const band = Math.max(Math.abs(n - m) + 10, Math.round(Math.max(n, m) * 0.25));
  const INF = 1e18, D = new Float64Array((n + 1) * (m + 1)).fill(INF); D[0] = 0; const W = m + 1;
  const FA = [], FB = []; for (let i = 0; i < n; i++) FA.push(fa(i)); for (let j = 0; j < m; j++) FB.push(fb(j));
  for (let i = 1; i <= n; i++) {
    const c = Math.round(i * m / n), j0 = Math.max(1, c - band), j1 = Math.min(m, c + band);
    for (let j = j0; j <= j1; j++) {
      const x = FA[i - 1], y = FB[j - 1]; const d = Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]);
      D[i * W + j] = d + Math.min(D[(i - 1) * W + j - 1], D[(i - 1) * W + j] + 0.3, D[i * W + j - 1] + 0.3);
    }
  }
  if (D[n * W + m] >= INF) return null;
  const map = new Float32Array(n), cnt = new Uint16Array(n); let i = n, j = m;
  while (i > 0 && j > 0) {
    map[i - 1] += j - 1; cnt[i - 1]++;
    const d = D[(i - 1) * W + j - 1], u = D[(i - 1) * W + j] + 0.3, l = D[i * W + j - 1] + 0.3;
    if (d <= u && d <= l) { i--; j--; } else if (u <= l) i--; else j--;
  }
  for (let k = 0; k < n; k++) map[k] = cnt[k] ? map[k] / cnt[k] : (k ? map[k - 1] : 0);
  return map;
}
// Ungefärliga stavelsegränser utan modell: n segment, snitt i energidalar, nära jämn längd (DP).
function autoBounds(pt, nSyl) {
  const T = pt.en.length; if (nSyl < 1 || T < nSyl * 3) return null;
  const e = pt.en.map((v, i) => (v + (pt.raw[i] == null ? 0 : 0.15)));
  const es = e.map((_, i) => { let s = 0, c = 0; for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < T) { s += e[j]; c++; } return s / c; });
  const L = T / nSyl, lam = 1.2 / (L * L);
  const INF = 1e18, D = []; const bp = [];
  for (let k = 0; k <= nSyl; k++) { D.push(new Float64Array(T + 1).fill(INF)); bp.push(new Int32Array(T + 1)); }
  D[0][0] = 0;
  for (let k = 1; k <= nSyl; k++) for (let t = k * 2; t <= T; t++) {
    const cut = t === T ? 0 : es[t];
    for (let s = Math.max((k - 1) * 2, Math.round(t - 2.5 * L)); s <= t - 2; s++) {
      if (D[k - 1][s] >= INF) continue; const d = t - s - L; const v = D[k - 1][s] + cut + lam * d * d;
      if (v < D[k][t]) { D[k][t] = v; bp[k][t] = s; }
    }
  }
  if (D[nSyl][T] >= INF) return null;
  const cuts = [T]; let t = T; for (let k = nSyl; k > 0; k--) { t = bp[k][t]; cuts.unshift(t); }
  return cuts.map(f => pt.startSec + f * pt.hop + pt.off);
}
// Stiliserad kurva för en stavelse: andragradsanpassning till Chao-värdena i stavelsens rim
// (första 20 % och sista 10 % hoppas över: initial och övergång). Returnerar { pts:[12 värden], conf } eller null.
function stylize(pt, a, e) {
  const xs = [], ys = [], len = pt.ch.length; let tot = 0, voiced = 0;
  for (let i = 0; i < len; i++) {
    const t = pt.startSec + i * pt.hop + pt.off; if (t < a || t >= e) continue; tot++;
    if (pt.raw[i] != null) voiced++;
    const u = (t - a) / (e - a || 1); if (u < 0.2 || u > 0.9) continue;
    if (pt.ch[i] == null) continue; xs.push((u - 0.2) / 0.7); ys.push(pt.ch[i] + (pt.fill[i] ? 0 : 0));
  }
  if (xs.length < 3) return null;
  // vikta riktiga (ej utfyllda) punkter högre
  const fit = polyfit2(xs, ys);
  const pts = []; for (let k = 0; k < 12; k++) { const u = k / 11; pts.push(Math.max(0.6, Math.min(5.4, fit[0] + fit[1] * u + fit[2] * u * u))); }
  return { pts, conf: tot ? voiced / tot : 0 };
}
function polyfit2(x, y) {
  const n = x.length; let S = [0, 0, 0, 0, 0], R = [0, 0, 0];
  for (let i = 0; i < n; i++) { let p = 1; for (let k = 0; k < 5; k++) { S[k] += p; if (k < 3) R[k] += p * y[i]; p *= x[i]; } }
  const M = [[S[0], S[1], S[2], R[0]], [S[1], S[2], S[3], R[1]], [S[2], S[3], S[4], R[2]]];
  for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-9) return [y.reduce((s, v) => s + v, 0) / n, 0, 0]; for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; } }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}
// Förväntad tonform i Chao-siffror, efter tonsandhi och läge i meningen (spöklinjen).
// 1 = 55, 2 = 35, 3 = 214 sist / 211 annars (halv tredje ton), 4 = 51 (53 före fjärde ton), neutral efter föregående ton.
function expectedShape(tones, k) {
  const t = tones[k], last = k === tones.length - 1, next = tones[k + 1];
  if (t === 1) return [5, 5];
  if (t === 2) return [3, 3.4, 5];
  if (t === 3) return last ? [2, 1, 1.2, 4] : [2, 1.2, 1];
  if (t === 4) return next === 4 ? [5, 3] : [5, 1];
  const p = tones[k - 1]; const lv = p === 1 ? 2 : p === 2 ? 3 : p === 3 ? 4 : p === 4 ? 1.5 : 3;
  return [lv, lv - 0.3];
}

window.MA = { pitchTrack, pyin, dtwMap, autoBounds, stylize, expectedShape, liveChao, SR, parsePinyin, splitIF, sylInfo, sandhi, marked, toMono16k, resample, analyze, classifyTone, compareToModel, judge, yin, templateCurve, normContour, TONE_NAME, INI_INFO, ASP, UNASP };
})();
