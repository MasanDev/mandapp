/* Shadow: shadowing inside Mandapp. Loaded by index.html. Everything lives in its own function so that names do not clash with the main app.
   Texts are English and go through T() (core/i18n.js); the Chinese dictionary is lang/zh.js. */
(function () {
"use strict";
const T = (s, v) => (window.t ? window.t(s, v) : s); T.n = (a, b, n, v) => (window.t ? window.t.n(a, b, n, v) : (n === 1 ? a : b));
// voice labels in the audio packs are stored in Swedish ("Röst 1: man, 21 år, Tianjin"); shown in the UI language
const vLabel = l => !l ? "" : String(l).replace(/^Röst (\d+)/, (m, n) => T("Voice {n}", { n })).replace(/\bkvinna\b/, T("female")).replace(/\bman\b/, T("male"))
  .replace(/(\d+(?:–\d+)?) år/, (m, a) => T("{a} yrs", { a })).replace(/\bnord\b/, T("north")).replace(/\bsyd\b/, T("south"));
const $ = s => document.querySelector(s);
function h(tag, attrs, ...kids) { const e = document.createElement(tag); if (attrs) for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); } for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k)); return e; }
function toast(t) { const e = h("div", { class: "toast", role: "status" }, t); document.body.append(e); setTimeout(() => e.remove(), 2200); }
const uid = () => "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmt1 = v => (Math.round(v * 10) / 10).toString();

/* ---------- IndexedDB ---------- */
const DB = {
  db: null,
  open() { if (this.db) return Promise.resolve(this.db); return new Promise((res, rej) => { const r = indexedDB.open("mandapp-studio", 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("items", { keyPath: "id" }); const a = d.createObjectStore("attempts", { keyPath: "id" }); a.createIndex("item", "itemId"); d.createObjectStore("kv"); }; r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => rej(r.error); }); },
  async tx(store, mode, fn) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out); t.onerror = () => rej(t.error); }); },
  all(store) { return this.tx(store, "readonly", s => s.getAll()); },
  put(store, v, k) { return this.tx(store, "readwrite", s => k === undefined ? s.put(v) : s.put(v, k)); },
  del(store, k) { return this.tx(store, "readwrite", s => s.delete(k)); },
  get(store, k) { return this.tx(store, "readonly", s => s.get(k)); },
  byItem(id) { return this.tx("attempts", "readonly", s => s.index("item").getAll(id)); }
};

/* ---------- data ---------- */
const STARTER = [
  ["你好", "ni3 hao3", "hello"], ["谢谢", "xie4 xie5", "thank you"], ["我不知道", "wo3 bu4 zhi1 dao4", "I don't know"],
  ["请问，银行在哪里？", "qing3 wen4 yin2 hang2 zai4 na3 li3", "excuse me, where is the bank?"],
  ["我想开一个账户", "wo3 xiang3 kai1 yi1 ge4 zhang4 hu4", "I'd like to open an account"],
  ["出租车", "chu1 zu1 che1", "taxi"], ["学习中文", "xue2 xi2 zhong1 wen2", "study Chinese"],
  ["四十四", "si4 shi2 si4", "forty-four"], ["吃饭了吗？", "chi1 fan4 le5 ma5", "have you eaten?"], ["一起去", "yi1 qi3 qu4", "go together"]
];
let ITEMS = [], CUR = null;
// Studio state: focus store (kv "pfocus", core/pron-focus.js), the selected syllable, the syllables a focus drill is about,
// and the optional steps for the current sentence (0 listen, 1 with text, 2 without text, 3 cold take; -1 = not used)
let FOC = { obs: {}, marks: [], done: {} }, SEL_K = null, FOCUS_KS = null, FOCUS_MAP = {};
const STEP = { id: null, cur: -1, done: [] };
async function loadItems() {
  ITEMS = await DB.all("items");
  if (!ITEMS.length && !(await DB.get("kv", "seeded"))) {
    for (const [zh, py, sv] of STARTER) await DB.put("items", { id: uid(), zh, pinyin: py, sv, audio: null, added: Date.now(), source: "start" });
    await DB.put("kv", true, "seeded"); ITEMS = await DB.all("items");
  }
  ITEMS.sort((a, b) => a.added - b.added);
}
function itemSyls(it) { return MA.parsePinyin(it.pinyin); }

/* ---------- TTS ---------- */
let zhVoice = null;
function pickVoice() { try { const v = speechSynthesis.getVoices(); zhVoice = v.find(x => /zh[-_]CN/i.test(x.lang)) || v.find(x => /^zh/i.test(x.lang)) || null; } catch { } }
if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function speak(t, rate) { return new Promise(res => { try { const u = new SpeechSynthesisUtterance(t); u.lang = "zh-CN"; if (zhVoice) u.voice = zhVoice; u.rate = rate || 0.85; u.onend = res; u.onerror = res; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { res(); } }); }

/* ---------- pinyin rendering ---------- */
// characters with the pinyin above each one (core/ruby.js); mode "show" where the pinyin is the answer
const rb = (zh, pinyin, o) => window.Ruby ? Ruby.text(zh, pinyin, o) : h("span", { class: "zh" }, zh);
function pyNode(syls, tones) { const w = h("span"); syls.forEach((s, i) => { if (i) w.append(" "); const t = tones ? tones[i] : s.tone; w.append(h("span", { class: "t" + s.tone }, MA.marked(s.syl, s.tone)), tones && t !== s.tone ? h("sup", { class: "t" + t, title: T("pronounced with tone {n}", { n: t }) }, "→" + t) : ""); }); return w; }

/* ---------- PRACTICE ---------- */
const audioEl = new Audio(); audioEl.preload = "auto"; let audioUrl = null;
const AB = { a: null, b: null, loop: false };
// Voices from AISHELL-3 (audio/aishell.json). VOICE = "sel" (all that fit the filter), "all" or a speaker id.
let VOICES = []; let VOICE = "sel"; try { VOICE = localStorage.getItem("studio-voice") || "sel"; } catch { }
let GEN = "any", ACC = "any"; try { GEN = localStorage.getItem("studio-gen") || "any"; ACC = localStorage.getItem("studio-acc") || "any"; } catch { }
const voiceList = () => VOICES.filter(v => (GEN === "any" || !v.gender || v.gender === GEN) && (ACC === "any" || !v.accent || v.accent === ACC));
// Native = a real recording (sentence bank when a pack has native: true, or one you added). Everything else is read by an Azure voice (tts):
// your own texts, generated texts, Listen first sentences and library phrases without a recording.
const isTts = i => !!i && (i.tts || (!i.audio && !i.audioPath));
const isNative = i => !!i && !i.tts && !!(i.audio || i.audioPath);
function voiceOk(i) {
  if (isTts(i)) return true;
  if (!VOICES.length || VOICE === "all") return true;
  if (!isSentence(i)) return true; // single words have their own reader (sayWord)
  return VOICE === "sel" ? voiceList().some(v => v.speaker === i.speaker) : i.speaker === VOICE;
}
const practiceItems = () => ITEMS.filter(i => (i.audio || i.audioPath || isTts(i)) && voiceOk(i));
const nativeItems = () => practiceItems().filter(isNative);
// The sentence bank: sentences from the packs (SENT_PACKS) plus any sentence with a real recording. With native audio switched
// off the pack sentences are text items read by the Azure voice (or the device voice), so every exercise built on the bank still works.
const bankItems = () => practiceItems().filter(i => isSentence(i) && (SENT_SRC.has(i.source) || isNative(i)));
function voiceLabel() {
  const g = { any: "", male: "Male", female: "Female" }[GEN], a = { any: "", north: "North", south: "South" }[ACC];
  if (VOICE === "all") return T("All voices");
  const v = VOICES.find(x => x.speaker === VOICE); if (v) return vLabel(v.label).split(":")[0];
  return [g, a].filter(Boolean).map(x => T(x)).join(" · ") || T("All voices");
}
function renderVoiceSel() {
  const L = voiceList(); const vb = $("#voiceBtn"); if (vb) vb.hidden = !VOICES.length;   // the voice filter only exists for native packs with voices
  if (VOICES.length && !(VOICE === "all" || VOICE === "sel" || L.some(v => v.speaker === VOICE))) { VOICE = "sel"; try { localStorage.setItem("studio-voice", VOICE); } catch { } }
  document.querySelectorAll(".voiceLbl, #voiceLbl").forEach(e => e.textContent = voiceLabel());
}
const prevAudio = new Audio();
function openVoiceSheet() {
  const box = h("div", { class: "stack" });
  const seg = (opts, cur, set) => h("div", { class: "segctl" }, opts.map(([v, l]) => h("button", { type: "button", class: "chip" + (cur === v ? " on" : ""), onclick: () => { set(v); draw(); } }, l)));
  const draw = () => {
    const L = voiceList(); const tot = L.reduce((a, v) => a + v.n, 0);
    box.replaceChildren(
      h("h2", { style: "margin:0" }, "Voices"),
      seg([["any", "All"], ["male", "Men"], ["female", "Women"]], GEN, v => { GEN = v; try { localStorage.setItem("studio-gen", v); } catch { } }),
      seg([["any", "Both"], ["north", "North"], ["south", "South"]], ACC, v => { ACC = v; try { localStorage.setItem("studio-acc", v); } catch { } }),
      h("div", null,
        vrow("sel", T("All that fit"), T("{v} voices · {s} sentences · changes per sentence", { v: L.length, s: tot })),
        L.map(v => vrow(v.speaker, vLabel(v.label).split(":")[0], (vLabel(v.label).split(":")[1] || "").trim() + " · " + T.n("{n} sentence", "{n} sentences", v.n), v)),
        vrow("all", T("All recordings"), T("mixed voices, also without information on gender and accent"))),
      h("button", { class: "btn primary block", type: "button", onclick: () => { closeSheet(); } }, "Done"));
  };
  const vrow = (id, title, sub, v) => h("div", { class: "vrow" + (VOICE === id ? " sel" : "") },
    v ? h("button", { class: "pl", type: "button", "aria-label": T("Preview {v}", { v: title }), onclick: () => { const it = ITEMS.find(i => i.speaker === v.speaker && i.audioPath); if (it) { prevAudio.src = it.audioPath; prevAudio.play().catch(() => { }); } } }, "▶") : h("span", { class: "pl" }, "∗"),
    h("button", { type: "button", style: "all:unset;cursor:pointer;min-width:0", onclick: () => { setVoice(id); draw(); } }, h("b", null, title), h("small", null, sub)),
    h("span", { class: "chk" }, VOICE === id ? "✓" : ""));
  draw(); openSheet(box);
  const obs = new MutationObserver(() => { if (!box.isConnected) { obs.disconnect(); renderVoiceSel(); setVoice(VOICE); if (typeof window.SK_onVoice === "function") window.SK_onVoice(); } });
  obs.observe(document.body, { childList: true });
}
function setVoice(v) {
  VOICE = v; try { localStorage.setItem("studio-voice", v); } catch { } renderVoiceSel();
  if (CUR && !voiceOk(CUR)) { const P = practiceItems().filter(isSentence); const n = P.find(libVisible) || P[0] || practiceItems()[0]; if (n) { selectItem(n.id); return; } }
  renderItemSel(); showSentHits($("#sentQ").value.trim());
}
function renderItemSel() {
  const P = practiceItems().filter(i => (i.gen !== "listen" && libVisible(i)) || (CUR && CUR.id === i.id)); const list = CUR && !P.includes(CUR) ? [CUR, ...P] : P;
  const isSent = it => [...it.zh].filter(c => /[\u3400-\u9fff]/.test(c)).length > 4 || /[，。！？、,.!?]/.test(it.zh);
  const opt = it => h("option", { value: it.id }, it.zh + (isTts(it) ? " " + T("(Azure voice)") : ""));
  const sent = list.filter(isSent), words = list.filter(it => !isSent(it));
  const sel = $("#itemSel"); sel.replaceChildren(...[sent.length ? h("optgroup", { label: T("Sentences ({n})", { n: sent.length }) }, sent.map(opt)) : null, words.length ? h("optgroup", { label: T("Words ({n})", { n: words.length }) }, words.map(opt)) : null].filter(Boolean));
  if (CUR) sel.value = CUR.id;
  $("#missNote").textContent = "";
}
// Sentence packs: one JSON per source (zh, pinyin, en, and for native packs audio = file name in dir; aishell-style packs also list voices).
// native: true  = the pack's recordings in dir are used (real voices, voice filter, Many voices, Tatoeba search in the library).
// native: false = only the text is used; the sentences are read by the AI voice (Azure/Qwen), or the device voice without a key.
// The sentence bank is Mandapp's own (bank/sentences.json, generated with Claude, checked by a second model and tagged with
// HSK level, words, grammar patterns and topic by tools/bank/bank.py; see bank/README.md). It replaced the ST-CMDS, AISHELL-3 and
// Tatoeba sentences on 2026-12-05 (licences did not allow commercial use). Sentences from those packs that are already in a
// library stay there as the learner's own items but no longer count as the sentence bank.
// To add native audio later: a pack with native: true and recordings in dir (see audio/README.md).
const SENT_PACKS = [
  { name: "bank", native: false, file: "bank/sentences.json", dir: "", credit: () => "",
    extra: x => ({ hsk: x.hsk, bankId: x.id, topics: x.t || [], patterns: x.p || [], focus: x.focus || null, register: x.r || null }) }
];
const SENT_SRC = new Set(SENT_PACKS.map(P => P.name));
// Sentences from the packs live in the library database but stay out of sight until the learner has met them (Mattias
// 2026-12-05: "Only what the user has seen should be visible"). it.seen = time first shown (player, Listen first).
const isPackItem = i => SENT_SRC.has(i.source);
const libVisible = i => !isPackItem(i) || !!i.seen;
function markSeen(it) { if (it && isPackItem(it) && !it.seen) { it.seen = Date.now(); DB.put("items", it).catch(() => { }); srvSeen(it); } }
/* ---------- example sentences from the server (the published app) ----------
   With a backend the app does not download the whole set (bank/sentences.json is left out of that build). It asks the server
   (bank_pick) for a few hundred sentences the learner has not met, at their level and partly on their interests, and keeps
   them out of sight until they are shown. Shown sentences go back with bank_mark_seen, so the server never offers them to
   this learner again, on any device (Mattias 2026-12-05). The personal copy (no backend) still loads the file. */
const SRV_LOW = 150, SRV_GET = 300, SRV_Q = "mandapp-bank-seen-q";
const srvOn = () => { const A = window.Mandapp && Mandapp.account; return !!(A && A.enabled && A.rpc); };
const srvIn = () => srvOn() && Mandapp.account.signedIn();
const unseenBank = () => ITEMS.filter(i => i.source === "bank" && !i.seen);
function srvRange() { const L = window.Mandapp && Mandapp.level ? Mandapp.level.get().band : 4; return [Math.max(1, L - 2), L >= 5 ? 8 : Math.max(2, L + 1)]; }   // HSK 3.0 bands; 7 = HSK 7–9, 8 = outside the lists
// rows from bank_pick → library items (hidden until shown); returns the items, also ones the library already had
async function srvAdd(rows) {
  const byZh = new Map(ITEMS.map(i => [i.zh, i])); const out = []; let n = 0;
  for (const x of rows || []) {
    const old = byZh.get(x.zh); if (old) { out.push(old); continue; }
    const it = { id: uid(), zh: x.zh, pinyin: x.pinyin, sv: x.en || "", audio: null, audioPath: null, tts: true, added: Date.now() + n++, source: "bank", credit: "",
      hsk: x.hsk, bankId: x.id, topics: x.topics || [], patterns: x.patterns || [], focus: x.focus || null, register: x.register || null };
    await DB.put("items", it); ITEMS.push(it); byZh.set(x.zh, it); out.push(it);
  }
  return out;
}
async function srvPick(o) {
  const [lo, hi] = o.range || srvRange();
  const rows = await Mandapp.account.rpc("bank_pick", { p_max_hsk: hi, p_min_hsk: lo, p_topics: o.topics && o.topics.length ? o.topics : null,
    p_word: o.word || null, p_exclude: unseenBank().map(i => i.bankId).filter(Boolean), p_limit: o.limit || SRV_GET });
  return srvAdd(Array.isArray(rows) ? rows : []);
}
// keep a stock of unseen sentences: half on the learner's interests (when chosen), the rest at random so narrow interests do not starve
let srvBusy = null;
function srvTopUp() {
  if (!srvIn() || srvBusy || unseenBank().length >= SRV_LOW) return srvBusy || Promise.resolve(0);
  srvBusy = (async () => {
    let got = 0;
    try {
      const I = window.Mandapp && Mandapp.interests; const ids = I && I.ids ? I.ids() : [];
      if (ids.length) got += (await srvPick({ topics: ids, limit: SRV_GET / 2 })).length;
      got += (await srvPick({ limit: SRV_GET - got })).length;
      if (got < 50) got += (await srvPick({ range: [1, 8], limit: SRV_GET - got })).length;   // the level is nearly used up
    } catch (e) { console.warn("bank_pick", e); }
    srvBusy = null; return got;
  })();
  return srvBusy;
}
// sentences containing a word (the search box, word links): asks the server for unseen ones too
async function srvWord(w) { if (!srvIn() || !w) return []; try { return await srvPick({ word: w, range: [1, 8], limit: 30 }); } catch { return []; } }
function srvSeen(it) {
  if (!srvOn() || !it.bankId) return;
  let q = []; try { q = JSON.parse(localStorage.getItem(SRV_Q) || "[]"); } catch { }
  if (!q.includes(it.bankId)) q.push(it.bankId); try { localStorage.setItem(SRV_Q, JSON.stringify(q.slice(-2000))); } catch { }
  clearTimeout(srvSeen.t); srvSeen.t = setTimeout(srvFlush, 1500);
  if (unseenBank().length < SRV_LOW) srvTopUp();
}
async function srvFlush() {
  if (!srvIn()) return; let q = []; try { q = JSON.parse(localStorage.getItem(SRV_Q) || "[]"); } catch { } if (!q.length) return;
  try { await Mandapp.account.rpc("bank_mark_seen", { p_ids: q }); let now = []; try { now = JSON.parse(localStorage.getItem(SRV_Q) || "[]"); } catch { } localStorage.setItem(SRV_Q, JSON.stringify(now.filter(x => !q.includes(x)))); }
  catch (e) { console.warn("bank_mark_seen", e); }
}
// once per browser: sentences loaded from the old file that were never shown are dropped (the server sends fresh ones);
// the ones the learner has met are reported as seen
async function srvMigrate() {
  if (!srvIn() || await DB.get("kv", "bank-srv-v1")) return;
  const seen = ITEMS.filter(i => i.source === "bank" && i.seen && i.bankId).map(i => i.bankId);
  let q = []; try { q = JSON.parse(localStorage.getItem(SRV_Q) || "[]"); } catch { } try { localStorage.setItem(SRV_Q, JSON.stringify([...new Set(q.concat(seen))])); } catch { }
  const drop = ITEMS.filter(i => i.source === "bank" && !i.seen && !(CUR && CUR.id === i.id));
  for (const it of drop) await DB.del("items", it.id);
  if (drop.length) { const ids = new Set(drop.map(i => i.id)); ITEMS = ITEMS.filter(i => !ids.has(i.id)); }
  await DB.put("kv", true, "bank-srv-v1"); srvFlush();
}
async function srvStart() { if (!srvIn()) return 0; await srvMigrate(); srvFlush(); return srvTopUp(); }
window.addEventListener("mandapp-account", () => { if (srvIn()) srvStart().then(n => { if (n && curView() === "skugga") renderStart(); }); });
const nativeOn = name => SENT_PACKS.some(P => P.native && (!name || P.name === name));
// Put all sentences from the packs in the library. Native audio is fetched when the sentence is opened; text items get the Azure voice.
async function seedSentences() {
  let n = 0; const have = new Set(ITEMS.map(i => i.zh)); const byZh = new Map(ITEMS.map(i => [i.zh, i]));
  // words that once got an audio-cmn recording (removed 2026-12-05, licence) become text items read by the AI voice
  if (!(await DB.get("kv", "words-text"))) { for (const it of ITEMS.filter(i => i.audioSrc === "audio-cmn")) { Object.assign(it, { audio: null, tts: true, audioSrc: null }); await DB.put("items", it); n++; } await DB.put("kv", true, "words-text"); }
  if (srvOn()) { const got = await srvStart(); return n + got; }   // the published app: sentences come from the server
  for (const P of SENT_PACKS) {
    let pack = []; try { const r = await fetch(P.file); if (r.ok) pack = await r.json(); } catch { }
    if (P.voices && P.native && pack && pack.voices) { VOICES = pack.voices; renderVoiceSel(); }
    if (!Array.isArray(pack)) pack = (pack && pack.items) || [];
    // corrected translations in the pack reach sentences that are already in the library
    if (P.name === "tatoeba") for (const x of pack) { const old = byZh.get(x.zh); if (old && old.source === "tatoeba" && x.en && old.sv !== x.en) { old.sv = x.en; await DB.put("items", old); } }
    // level tags moved to HSK 3.0 on 2026-12-05 (bank.py retag-bank): sentences already in the library get the new tag once
    if (P.extra && pack.length && !(await DB.get("kv", "hsk3-tags-" + P.name))) {
      const byZhPack = new Map(pack.map(x => [x.zh, x]));
      for (const it of ITEMS.filter(i => i.source === P.name)) { const x = byZhPack.get(it.zh); if (x && x.hsk != null && it.hsk !== x.hsk) { it.hsk = x.hsk; it.patterns = x.p || it.patterns; await DB.put("items", it); } }
      await DB.put("kv", true, "hsk3-tags-" + P.name);
    }
    const mode = P.native ? "native" : "text", key = "seeded-" + P.name + "-" + pack.length + "-" + mode; if (!pack.length || await DB.get("kv", key)) continue;
    // switch the pack's sentences already in the library between native audio and text (once per change of P.native)
    const packZh = new Map(pack.map(x => [x.zh, x]));
    for (const it of ITEMS.filter(i => i.source === P.name)) {
      const x = packZh.get(it.zh);
      if (P.native) { if (x && x.audio && (!it.audioPath || it.tts)) { Object.assign(it, { audio: null, audioPath: P.dir + x.audio, tts: false, audioSrc: null, ttsVoice: null, speaker: x.speaker || null, voice: x.voice || null }); await DB.put("items", it); n++; } }
      else if (it.audioPath || !it.tts) { Object.assign(it, { audio: null, audioPath: null, tts: true, audioSrc: null, speaker: null, voice: null }); await DB.put("items", it); n++; }
    }
    for (const x of pack) {
      if (P.native && P.voices && have.has(x.zh)) { const old = byZh.get(x.zh); if (old && old.source !== P.name) { Object.assign(old, { audio: null, audioPath: P.dir + x.audio, tts: false, speaker: x.speaker, voice: x.voice, source: P.name, credit: P.credit(x) }); await DB.put("items", old); n++; } continue; }
      if (have.has(x.zh)) continue; have.add(x.zh);
      const it = P.native ? { id: uid(), zh: x.zh, pinyin: x.pinyin, sv: x.en || x.sv || "", audio: null, audioPath: P.dir + x.audio, added: Date.now() + n, source: P.name, credit: P.credit(x), speaker: x.speaker || null, voice: x.voice || null }
        : { id: uid(), zh: x.zh, pinyin: x.pinyin, sv: x.en || x.sv || "", audio: null, audioPath: null, tts: true, added: Date.now() + n, source: P.name, credit: P.credit(x), ...(P.extra ? P.extra(x) : {}) };
      await DB.put("items", it); byZh.set(x.zh, it); n++;
    }
    await DB.put("kv", true, key); await DB.del("kv", "seeded-" + P.name + "-" + pack.length + "-" + (P.native ? "text" : "native"));
  }
  if (n) await loadItems(); return n;
}
async function ensureAudio(it) {
  if (it && !it.audio && isTts(it)) return ttsAudio(it);
  if (!it || it.audio || !it.audioPath) return;
  try { const r = await fetch(it.audioPath); if (r.ok) { it.audio = await r.blob(); await DB.put("items", it); } } catch { }
}
// Azure voice for a text item; stored on the item so it is synthesised once. Without an Azure key nothing happens
// (the player then falls back to the device voice).
async function ttsAudio(it) {
  const V = window.Mandapp && Mandapp.voice; if (!V || !V.on()) return;
  try {
    const o = it.ttsVoice ? { voice: it.ttsVoice, style: it.ttsStyle || "", lang: it.ttsLang || undefined, ins: it.ttsIns || "" } : (it.ttsRole ? { role: it.ttsRole } : { voice: V.narrator() });
    it.audio = await V.blob(it.zh, o); it.tts = true; it.audioSrc = V.label ? V.label().toLowerCase() : "azure"; it.ttsVoice = V.choose(o, it.zh).voice; await DB.put("items", it);
  } catch (e) { console.warn("azure", e); if (!ttsAudio.warned) { ttsAudio.warned = 1; toast(V.msg(e)); } }
}
async function selectItem(id) {
  CUR = ITEMS.find(i => i.id === id) || practiceItems().find(libVisible) || practiceItems()[0] || ITEMS[0] || null;
  markSeen(CUR);
  if (CUR && !CUR.audio && (CUR.audioPath || isTts(CUR))) { $("#recNote").textContent = T(isTts(CUR) ? "Getting the voice…" : "Getting native…"); await ensureAudio(CUR); }
  try { localStorage.setItem("studio-cur", CUR ? CUR.id : ""); } catch { }
  renderItemSel(); renderItem();
}
function renderItem() {
  $("#result").replaceChildren(); TAKES.length = 0; TAKE_SEL = -1; NATIVE = null; renderTakes(); drawMimic(); AB.a = AB.b = null; AB.loop = false; $("#loopBtn").classList.remove("on"); updAB();
  if (!CUR) { $("#oZh").textContent = T("The library is empty"); $("#oPy").textContent = ""; $("#oSv").textContent = ""; $("#breakdown").replaceChildren(); $("#modelRow").replaceChildren(); return; }
  const syls = itemSyls(CUR); const sd = MA.sandhi(syls, CUR.zh);
  $("#oZh").replaceChildren(rb(CUR.zh, CUR.pinyin, { mode: "show", tones: sd.tones })); $("#oZh").dataset.len = [...CUR.zh].filter(c => /[㐀-鿿]/.test(c)).length > 9 ? "long" : "";
  SEL_K = null; FOCUS_KS = PASS.on && PASS.focus && FOCUS_MAP[CUR.id] ? FOCUS_MAP[CUR.id] : null; renderFocusNote(syls, sd.tones); resetSteps(); renderDiff(); $("#oPy").replaceChildren(); $("#oSv").textContent = CUR.sv || ""; $("#oVoice").textContent = isTts(CUR) ? (CUR.audio && CUR.ttsVoice && window.Mandapp && Mandapp.voice ? T("{s} voice: {v}", { s: Mandapp.voice.label(), v: Mandapp.voice.name(CUR.ttsVoice) }) : T("Device voice")) : vLabel(CUR.voice);
  const natLbl = $("#playNative").lastChild; if (natLbl && natLbl.nodeType === 3) natLbl.textContent = isTts(CUR) ? T("Voice") : T("Native");
  $("#playSeq").textContent = isTts(CUR) ? T("Voice → me") : T("Native → me");
  const leg = $("#legModel"); if (leg) leg.textContent = "━ " + (isTts(CUR) ? T("voice") : T("native"));
  // breakdown
  const tb = h("table", null, h("thead", null, h("tr", null, h("th", null, "Syllable"), h("th", null, "Initial"), h("th", null, "Final"), h("th", null, "Tone"))));
  const body = h("tbody"); const chars = [...CUR.zh].filter(c => /[㐀-鿿]/.test(c));
  syls.forEach((s, i) => {
    const info = MA.sylInfo(s.syl, sd.tones[i]);
    body.append(h("tr", null,
      h("td", null, h("span", { class: "zh" }, chars[i] || ""), " ", h("span", { class: "mono t" + s.tone }, MA.marked(s.syl, s.tone))),
      h("td", null, h("b", { class: "mono" }, info.ini || "–"), h("div", { class: "note" }, info.iniKind ? T(info.iniKind) : "")),
      h("td", null, h("b", { class: "mono" }, info.fin.replace(/v/g, "ü"))),
      h("td", null, h("span", { class: "t" + sd.tones[i] }, sd.tones[i] === 5 ? T("neutral") : sd.tones[i]), sd.tones[i] !== s.tone ? h("div", { class: "note" }, T("(written {n})", { n: s.tone })) : null)));
    if (info.traps.length || info.iniTip) body.append(h("tr", null, h("td", { colspan: 4, style: "border-bottom:1px solid var(--line);padding-top:0" }, info.iniTip ? h("div", { class: "note" }, info.ini + ": " + T(info.iniTip)) : null, info.traps.map(x => h("span", { class: "tag warn" }, T(x))))));
  });
  tb.append(body);
  const box = $("#breakdown"); box.replaceChildren(tb);
  if (sd.notes.length) box.append(h("div", { class: "note", style: "margin-top:6px" }, T("Tone sandhi:") + " " + sd.notes.map(x => T(x)).join(". ") + "."));
  if (syls.length !== chars.length && chars.length) box.append(h("div", { class: "banner", style: "margin-top:6px" }, T("The number of syllables in the pinyin ({a}) does not match the number of characters ({b}). Fix the pinyin in the library.", { a: syls.length, b: chars.length })));
  // model
  const mr = $("#modelRow"); mr.replaceChildren();
  if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = null; }
  if (CUR.audio) {
    audioUrl = URL.createObjectURL(CUR.audio); audioEl.src = audioUrl;
    mr.append(h("button", { class: "btn primary", onclick: playModel }, isTts(CUR) ? T("▶ Voice") : T("▶ Native")), h("button", { class: "btn", onclick: () => { audioEl.pause(); } }, "■"));
    $("#modelNote").textContent = isTts(CUR) ? T("Azure voice (text-to-speech), not a native recording. The pitch curve is compared with it.") : T("Real recording. The pitch curve is compared with it.");
    nativeTrack(CUR);
  } else if (isTts(CUR)) {
    audioEl.removeAttribute("src");
    $("#modelNote").textContent = T("Add an Azure key under 我 to hear this text in a natural voice and compare pitch curves. Until then ▶ uses the device voice.");
  } else {
    audioEl.removeAttribute("src");
    $("#modelNote").textContent = T("This phrase has no native recording. Choose an audio file or let a Chinese speaker record it.");
    const fi = h("input", { type: "file", accept: "audio/*,video/*", hidden: true }); fi.onchange = async () => { const f = fi.files[0]; if (!f) return; CUR.audio = f; await DB.put("items", CUR); await loadItems(); toast(T("Native saved")); renderItemSel(); renderItem(); };
    mr.append(h("label", { class: "btn primary" }, "Choose a native audio file", fi));
    $("#modelBox").open = true;
  }
  mr.append(h("button", { class: "btn", onclick: () => recordModel() }, "● Record native"));
  const devOnly = !CUR.audio && isTts(CUR);
  $("#recBtn").disabled = false; $("#playNative").disabled = !CUR.audio && !devOnly; $("#contBtn").disabled = !CUR.audio && !devOnly;
  if (!CONT.on && !REC.on) setMain("idle");
  $("#recNote").textContent = T(CUR.audio || devOnly ? "Tap once: the voice plays, then a beep. Speak, and it stops by itself when you go quiet." : "This phrase has no voice yet. Tap to record yourself, tap again to stop. Add a voice under ⋯.");
  TXT_PEEK = false; applyText();
  renderHistory(); renderRelated();
}
function playModel() {
  if (!CUR || !CUR.audio) return;
  audioEl.playbackRate = +$("#speed").value; try { audioEl.preservesPitch = true; audioEl.webkitPreservesPitch = true; } catch { }
  if (AB.a != null) audioEl.currentTime = AB.a; else audioEl.currentTime = 0;
  audioEl.play().catch(() => toast(T("Could not play")));
}
audioEl.addEventListener("timeupdate", () => { if (AB.loop && AB.b != null && audioEl.currentTime >= AB.b) { audioEl.currentTime = AB.a || 0; } });
audioEl.addEventListener("ended", () => { if (AB.loop) { audioEl.currentTime = AB.a || 0; audioEl.play(); } });
$("#setA").onclick = () => { AB.a = audioEl.currentTime || 0; updAB(); };
$("#setB").onclick = () => { AB.b = audioEl.currentTime || null; updAB(); };
$("#loopBtn").onclick = () => { AB.loop = !AB.loop; $("#loopBtn").classList.toggle("on", AB.loop); if (AB.loop) playModel(); else audioEl.pause(); };
function updAB() { $("#abInfo").textContent = (AB.a != null ? "A " + fmt1(AB.a) + " s " : "") + (AB.b != null ? "B " + fmt1(AB.b) + " s" : ""); }
$("#speed").onchange = () => setSpeed($("#speed").value);

/* ---------- recording ---------- */
const REC = { on: false, stream: null, mr: null, chunks: [], ac: null, an: null, raf: 0, live: [], t0: 0, target: "user" };
async function getStream() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("nomic");
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
}
async function startRec(target) {
  if (REC.on) return;
  try { REC.stream = await getStream(); } catch (e) { $("#recNote").textContent = T("Could not access the microphone. Allow the microphone for this page in the browser settings."); return; }
  REC.target = target; REC.chunks = []; REC.live = []; REC.on = true; REC.t0 = performance.now();
  const types = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"]; const mt = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
  REC.mr = new MediaRecorder(REC.stream, mt ? { mimeType: mt } : undefined);
  REC.mr.ondataavailable = e => { if (e.data && e.data.size) REC.chunks.push(e.data); };
  REC.mr.onstop = onRecStop;
  await beep("start");
  REC.mr.start();
  const AC = window.AudioContext || window.webkitAudioContext; REC.ac = new AC();
  const src = REC.ac.createMediaStreamSource(REC.stream); REC.an = REC.ac.createAnalyser(); REC.an.fftSize = 2048; src.connect(REC.an);
  const buf = new Float32Array(2048); let frame = 0;
  const loop = () => {
    if (!REC.on) return; REC.raf = requestAnimationFrame(loop);
    if (frame++ % 2) return;
    REC.an.getFloatTimeDomainData(buf);
    let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; const db = 10 * Math.log10(s / buf.length + 1e-12);
    const [f0, ap] = db > -55 ? MA.yin(buf, 0, 2048, REC.ac.sampleRate, 70, 500) : [0, 1];
    REC.live.push({ t: (performance.now() - REC.t0) / 1000, f0: f0 && ap < 0.3 ? f0 : 0, db });
    drawLive();
    if (performance.now() - REC.t0 > 30000) stopRec();
  };
  loop();
  setMain("rec");
  $("#recNote").textContent = T(target === "model" ? "Recording native… let a Chinese speaker say the phrase clearly." : "Recording… say the phrase.");
  if (target === "user" && $("#withModel").checked && CUR.audio) playModel();
}
function stopRec() {
  if (!REC.on) return; REC.on = false; cancelAnimationFrame(REC.raf);
  try { REC.mr.stop(); } catch { }
  setTimeout(() => beep("stop"), 60);
  REC.stream.getTracks().forEach(t => t.stop()); try { REC.ac.close(); } catch { }
  setMain("idle");
}
// The one big button: one tap runs a whole try (voice → beep → you speak → it stops when you go quiet → voice and you are
// played back). With Hands-free on the loop repeats until you tap again. A sentence without any voice is recorded by hand.
$("#recBtn").onclick = () => {
  if (CONT.on) { if (CONT.state === "speech") { CONT.once = true; contFinish(); return; } contStop(T("Stopped. Tap to try again.")); return; }
  if (REC.on) { stopRec(); return; }
  if (!CUR) return; audioEl.pause(); meEl.pause();
  if (!CUR.audio && !isTts(CUR)) { startRec("user"); return; }
  beep("init"); contStart(!HANDS);
};
const MAIN_LBL = { idle: "Listen, then speak", listen: "Listening… tap to stop", wait: "Speak now… tap to stop", rec: "Recording… tap to stop", play: "Playing back… tap to stop" };
function setMain(st) { const b = $("#recBtn"); if (!b) return; b.dataset.s = st; b.classList.toggle("live", st === "rec"); b.setAttribute("aria-label", T(MAIN_LBL[st] || MAIN_LBL.idle)); }
let HANDS = false; try { HANDS = localStorage.getItem("shadow-hands") === "1"; } catch { }
function setHands(on) { HANDS = !!on; try { localStorage.setItem("shadow-hands", HANDS ? "1" : "0"); } catch { } const b = $("#handsBtn"); b.classList.toggle("on", HANDS); b.setAttribute("aria-pressed", HANDS ? "true" : "false"); if (CONT.on) CONT.once = !HANDS; }
$("#handsBtn").onclick = () => setHands(!HANDS); { const b = $("#handsBtn"); b.classList.toggle("on", HANDS); b.setAttribute("aria-pressed", HANDS ? "true" : "false"); }
// the loop's settings are kept between visits
try { const pre = localStorage.getItem("shadow-pre"), aft = localStorage.getItem("shadow-after"); if (pre != null) $("#contNative").checked = pre === "1"; if (aft) $("#contPlay").value = aft; } catch { }
$("#contNative").onchange = e => { try { localStorage.setItem("shadow-pre", e.target.checked ? "1" : "0"); } catch { } };
$("#contPlay").onchange = e => { try { localStorage.setItem("shadow-after", e.target.value); } catch { } };
// ⋯ More: everything that is not needed for a quick try
function openMore() { $("#moreSheet").hidden = false; $("#moreBack").hidden = false; }
function closeMore() { $("#moreSheet").hidden = true; $("#moreBack").hidden = true; }
$("#moreBtn").onclick = openMore; $("#moreClose").onclick = closeMore; $("#moreBack").onclick = closeMore;
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#moreSheet").hidden) closeMore(); });
function recordModel() { if (REC.on) return; if (!CUR) return; startRec("model"); }
async function onRecStop() {
  const blob = new Blob(REC.chunks, { type: (REC.mr && REC.mr.mimeType) || "audio/webm" });
  if (blob.size < 1000) { $("#recNote").textContent = T("The recording was empty. Try again."); return; }
  if (REC.target === "model") {
    CUR.audio = blob; await DB.put("items", CUR); toast(T("Native saved")); renderItemSel(); renderItem(); $("#recNote").textContent = T("The native recording is saved. Now record yourself."); return;
  }
  try {
    const x = await MA.toMono16k(await blob.arrayBuffer());
    const take = await addTake(blob, x);
    if (!take) { $("#recNote").textContent = T("Heard almost nothing. Speak closer to the microphone."); return; }
    $("#recNote").textContent = T("Take {n}. Listen, compare and record again.", { n: take.n });
  } catch (e) { console.error(e); $("#recNote").textContent = T("Could not read the audio ({e}).", { e: e.message || e }); }
}
/* ---------- beep ---------- */
let BEEPAC = null;
function beep(kind) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; BEEPAC = BEEPAC || new AC(); if (BEEPAC.state === "suspended") BEEPAC.resume();
    const t0 = BEEPAC.currentTime + 0.01; const fr = kind === "start" ? [660, 990] : kind === "ready" ? [880, 880] : [880, 520];
    fr.forEach((f, i) => { const o = BEEPAC.createOscillator(), g = BEEPAC.createGain(); o.type = "sine"; o.frequency.value = f; const ts = t0 + i * 0.09; g.gain.setValueAtTime(0, ts); g.gain.linearRampToValueAtTime(0.18, ts + 0.01); g.gain.exponentialRampToValueAtTime(0.001, ts + 0.08); o.connect(g); g.connect(BEEPAC.destination); o.start(ts); o.stop(ts + 0.09); });
  } catch { }
  return new Promise(r => setTimeout(r, 200));
}
async function addTake(blob, x) {
  const pt = MA.pitchTrack(x);
  if (!pt) return null;
  const take = { blob, x, pt, itemId: CUR ? CUR.id : null, url: URL.createObjectURL(blob), t: Date.now(), n: (TAKES.length ? TAKES[TAKES.length - 1].n : 0) + 1 };
  TAKES.push(take); if (TAKES.length > 6) { const old = TAKES.shift(); URL.revokeObjectURL(old.url); }
  noteTake(take);
  TAKE_SEL = TAKES.length - 1; $("#result").replaceChildren(); renderTakes(); drawMimic(); applyText();
  if (SYL.on) runSeg(take.pt, x); else renderDiff();
  stepAfterTake();
  const att = { id: uid(), itemId: CUR.id, zh: CUR.zh, t: take.t, audio: blob };
  take.attId = att.id; DB.put("attempts", att).then(() => { pruneAttempts(CUR.id); renderHistory(); });
  return take;
}
function wavBlob(f32, sr) {
  const n = f32.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf); const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); ws(8, "WAVE"); ws(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ws(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, f32[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: "audio/wav" });
}

/* ---------- continuous mode ---------- */
const CONT = { gen: 0, on: false, stream: null, ac: null, proc: null, state: "off", pre: [], cur: [], floor: -60, loud: 0, quiet: 0, live: [], sr: 48000 };
function contStatus(t) { const e = $("#contNote"); e.textContent = t || ""; }
function setModeUi() { if (!CONT.on && !REC.on) setMain("idle"); }
async function contStart(once) {
  if (REC.on) stopRec();
  try { CONT.stream = await getStream(); } catch { contStatus(T("Could not access the microphone.")); return; }
  const AC = window.AudioContext || window.webkitAudioContext; CONT.ac = new AC(); CONT.sr = CONT.ac.sampleRate;
  const src = CONT.ac.createMediaStreamSource(CONT.stream);
  CONT.proc = CONT.ac.createScriptProcessor(2048, 1, 1); const mute = CONT.ac.createGain(); mute.gain.value = 0;
  src.connect(CONT.proc); CONT.proc.connect(mute); mute.connect(CONT.ac.destination);
  CONT.on = true; CONT.once = !!once; CONT.pre = []; CONT.cur = []; CONT.floor = -55; CONT.state = "busy";
  CONT.gen++;
  CONT.proc.onaudioprocess = e => contFrame(e.inputBuffer.getChannelData(0));
  $("#recBtn").disabled = false;
  contCycle();
}
function contStop(msg) {
  CONT.gen++; CONT.on = false; CONT.state = "off";
  audioEl.pause(); meEl.pause();
  try { CONT.proc.disconnect(); } catch { } try { CONT.stream.getTracks().forEach(t => t.stop()); } catch { } try { CONT.ac.close(); } catch { }
  setMain("idle"); contStatus(msg || "");
}
async function contCycle() {
  if (!CONT.on) return;
  const g = CONT.gen, live = () => CONT.on && CONT.gen === g;
  CONT.state = "busy";
  if ($("#contNative").checked && !(STEP.cur === 3 && !STEP.done.includes(3))) { setMain("listen"); contStatus(T("Listen…")); await playNativeP(); await new Promise(r => setTimeout(r, 150)); }
  if (!live()) return;
  await beep("ready");
  if (!live()) return;
  CONT.pre = []; CONT.cur = []; CONT.loud = 0; CONT.quiet = 0; CONT.live = []; CONT.state = "idle"; CONT.idleT0 = performance.now();
  setMain("wait"); contStatus(T("Speak now"));
}
function contFrame(d) {
  if (!CONT.on) return;
  const buf = Float32Array.from(d); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  const db = 10 * Math.log10(s / buf.length + 1e-12);
  if (CONT.state === "busy") return;
  if (CONT.state === "idle") {
    if (performance.now() - CONT.idleT0 > (CONT.once ? 8000 : 20000)) { contStop(T("Heard nothing. Tap to try again.")); return; }
    CONT.floor = Math.min(-25, CONT.floor * 0.97 + Math.min(db, CONT.floor + 3) * 0.03);
    CONT.pre.push(buf); if (CONT.pre.length > 8) CONT.pre.shift();
    if (db > CONT.floor + 14) { if (++CONT.loud >= 2) { CONT.state = "speech"; CONT.cur = CONT.pre.slice(); CONT.quiet = 0; CONT.t0 = performance.now(); setMain("rec"); contStatus(T("Recording… it stops when you go quiet")); } } else CONT.loud = 0;
  } else if (CONT.state === "speech") {
    CONT.cur.push(buf);
    const [f0, ap] = db > CONT.floor + 8 ? MA.yin(buf, 0, buf.length, CONT.sr, 70, 500) : [0, 1];
    CONT.live.push(f0 && ap < 0.3 ? f0 : 0);
    const vf = CONT.live.filter(Boolean).sort((a, b) => a - b); const med = vf.length ? vf[vf.length >> 1] : 150;
    drawMimic(CONT.live.map(f => f ? 12 * Math.log2(f / med) : null));
    if (db < CONT.floor + 9) CONT.quiet++; else CONT.quiet = 0;
    const quietMs = CONT.quiet * 2048 / CONT.sr * 1000, dur = performance.now() - CONT.t0;
    if ((quietMs > 700 && dur > 500) || dur > 15000) contFinish();
  }
}
async function contFinish() {
  const g = CONT.gen, live = () => CONT.on && CONT.gen === g;
  if (CONT.state !== "speech") return;
  CONT.state = "busy"; setMain("play"); await beep("stop");
  const len = CONT.cur.reduce((a, b) => a + b.length, 0); const all = new Float32Array(len); let o = 0; for (const b of CONT.cur) { all.set(b, o); o += b.length; }
  CONT.cur = [];
  try {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const ab = CONT.ac.createBuffer(1, all.length, CONT.sr);
    ab.copyToChannel(all, 0); const x = await MA.resample(ab);
    const take = await addTake(wavBlob(all, CONT.sr), x);
    if (!live()) return;
    if (!take) { contStatus(T("Heard too little. Try again.")); }
    else {
      $("#recNote").textContent = "";
      const m = $("#contPlay").value; contStatus(m === "none" ? "" : T("Compare…"));
      if (m === "me") await playMe(); else if (m === "both") await Promise.all([playNativeP(), playMe()]); else if (m === "seq") { await playNativeP(); await new Promise(r => setTimeout(r, 250)); await playMe(); }
      await new Promise(r => setTimeout(r, 300));
    }
  } catch (e) { console.error(e); if (live()) contStatus(T("Error: {e}", { e: e.message || e })); }
  if (!live()) return;
  if (CONT.once) { const n = TAKES.length ? TAKES[TAKES.length - 1].n : 0; contStop(n ? T("Take {n}. Tap for another try.", { n }) : T("Heard too little. Tap to try again.")); }
  else contCycle();
}
$("#contBtn").onclick = () => { audioEl.pause(); meEl.pause(); beep("init"); CONT.on ? contStop() : contStart(false); };

/* ---------- imitation mode: curves and playback ---------- */
const TAKES = []; let TAKE_SEL = -1; let NATIVE = null;
async function nativeTrack(it) {
  try { const x = await MA.toMono16k(await it.audio.arrayBuffer()); const pt = MA.pitchTrack(x); if (CUR && CUR.id === it.id && pt) { pt.x = x; NATIVE = pt; drawMimic(); if (SYL.on) runSeg(NATIVE); } } catch (e) { console.warn(e); }
}
function renderTakes() {
  renderTestBox();
  const row = $("#takesRow"); row.replaceChildren();
  const has = TAKE_SEL >= 0; ["#playMe", "#playBoth", "#playSeq"].forEach(s => $(s).disabled = !has);
  $("#takeInfo").textContent = TAKES.length ? T.n("{n} take", "{n} takes", TAKES.length) : "";
  if (TAKES.length > 1) { row.append(h("span", { class: "note" }, T("Takes:"))); TAKES.forEach((t, i) => row.append(h("button", { class: "chip" + (i === TAKE_SEL ? " on" : ""), onclick: () => { TAKE_SEL = i; renderTakes(); drawMimic(); updateMeasure(); } }, String(t.n)))); }
}
// Two views of the same analysis (analysis.js: pYIN, gaps filled, Chao scale 1–5 from each speaker's own range):
// "Shape" = one stylised curve per syllable in equal slots (only the model voice and you, no ideal tone shapes);
// "Curve" = the continuous curve, stretched syllable by syllable onto the native timing;
// "Overlay" = native on its own timeline with your curve warped onto it frame by frame (DTW) and the gap shaded. No verdicts.
// Overlay is the default: both curves on one scale and one time axis is what the eye compares most exactly.
let CURVE_VIEW = "overlay";
try { CURVE_VIEW = localStorage.getItem("studio-curve2") || "overlay"; } catch { }
function setCurveView(v) { CURVE_VIEW = v; try { localStorage.setItem("studio-curve2", v); } catch { } $("#cvShape").classList.toggle("on", v === "shape"); $("#cvCurve").classList.toggle("on", v === "curve"); $("#cvOverlay").classList.toggle("on", v === "overlay"); drawMimic(); }
const curT = () => { const syls = CUR ? itemSyls(CUR) : []; return { syls, tones: CUR ? MA.sandhi(syls, CUR.zh).tones : [], chars: CUR ? [...CUR.zh].filter(c => /[㐀-鿿]/.test(c)) : [] }; };
// syllable boundaries in seconds: the model's when Syllables is on, otherwise energy valleys (native) / DTW onto native (you)
function boundsFor(pt, n, ref) {
  if (!pt || !n) return null;
  if (SYL.on && pt.seg && pt.seg.bounds.length === n + 1) return pt.seg.bounds;
  if (ref && ref !== pt) {
    const rb = boundsFor(ref, n, null); if (!rb) return null;
    if (!pt.dmap || pt.dmapRef !== ref) { pt.dmap = MA.dtwMap(ref, pt); pt.dmapRef = ref; }
    if (pt.dmap) {
      const toUser = tb => { const i = Math.max(0, Math.min(ref.ch.length - 1, Math.round((tb - ref.startSec - ref.off) / ref.hop))); return pt.startSec + pt.dmap[i] * pt.hop + pt.off; };
      const b = rb.map(toUser); b[0] = Math.min(b[0], pt.startSec + pt.off); b[n] = Math.max(b[n], pt.startSec + (pt.ch.length - 1) * pt.hop + pt.off + 0.01);
      for (let k = 1; k <= n; k++) if (b[k] <= b[k - 1]) b[k] = b[k - 1] + 0.01;
      return b;
    }
  }
  if (!pt.auto || pt.autoN !== n) { pt.auto = MA.autoBounds(pt, n); pt.autoN = n; }
  return pt.auto;
}
function drawMimic(live) {
  const c = $("#live"); const { g, W, H } = setupCanvas(c); g.clearRect(0, 0, W, H);
  const take = TAKES[TAKE_SEL], { syls, tones, chars } = curT(), n = syls.length;
  const top = n ? 32 : 8, pad = 8, yC = v => H - pad - (Math.max(0.6, Math.min(5.4, v)) - 0.6) / 4.8 * (H - pad - top);
  // Chao grid: 5 = top of your range, 1 = bottom
  g.strokeStyle = css("--line"); g.lineWidth = 1; g.fillStyle = css("--muted"); g.font = "9px " + css("--mono"); g.textBaseline = "middle";
  for (let v = 1; v <= 5; v++) { const y = yC(v); g.globalAlpha = v === 3 ? 0.9 : 0.45; g.beginPath(); g.moveTo(12, y); g.lineTo(W, y); g.stroke(); }
  // high / low of each voice's own range (the Chao 1–5 scale), instead of numbers
  g.globalAlpha = 0.75; g.fillText(T("high"), 2, yC(5) - 7); g.fillText(T("low"), 2, yC(1) + 7);
  g.globalAlpha = 1; g.textBaseline = "alphabetic";
  const P = NATIVE, nb = boundsFor(P, n, null), tb = take ? boundsFor(take.pt, n, P || null) : null;
  // slots: equal width in Shape, native timing in Curve
  let slots = null; const L = 12;
  if (n && (nb || tb)) {
    const ref = nb || tb; const tot = ref[n] - ref[0] || 1; slots = [];
    let x = L; for (let k = 0; k < n; k++) { const w = CURVE_VIEW === "shape" && !live ? (W - L) / n : (ref[k + 1] - ref[k]) / tot * (W - L); slots.push([x, w]); x += w; }
  } else if (n) { slots = []; for (let k = 0; k < n; k++) slots.push([L + k * (W - L) / n, (W - L) / n]); }
  // Overlay: one shared time axis = the native recording's own timeline; syllable labels sit where native says them
  const OV = CURVE_VIEW === "overlay" && !live && P && P.ch.length > 1;
  const xN = OV ? (t => { const a = P.startSec + P.off, e = a + (P.ch.length - 1) * P.hop; return L + Math.max(0, Math.min(1, (t - a) / (e - a || 1))) * (W - L); }) : null;
  if (OV && nb) slots = nb.slice(0, n).map((t, k) => [xN(t), Math.max(1, xN(nb[k + 1]) - xN(t))]);
  // a focus drill shades the syllables it is about
  if (slots && FOCUS_KS && FOCUS_KS.length) { g.save(); g.fillStyle = css("--warn-soft") || "rgba(255,200,0,.15)"; for (const k of FOCUS_KS) for (const j of (PASS.focus && PASS.focus[0] === "i" ? [k] : [k - 1, k])) if (slots[j]) g.fillRect(slots[j][0], top - 4, slots[j][1], H - top + 4); g.restore(); }
  if (slots && SEL_K != null && slots[SEL_K]) { g.save(); g.strokeStyle = css("--accent"); g.globalAlpha = 0.5; g.lineWidth = 1.5; g.strokeRect(slots[SEL_K][0] + 1, top - 3, slots[SEL_K][1] - 2, H - top + 1); g.restore(); }
  if (slots) {
    g.save(); g.setLineDash([3, 4]); g.strokeStyle = css("--line"); for (let k = 1; k < n; k++) { g.beginPath(); g.moveTo(slots[k][0], top - 4); g.lineTo(slots[k][0], H); g.stroke(); } g.restore();
    g.textAlign = "center"; g.textBaseline = "top";
    for (let k = 0; k < n; k++) { const cx = slots[k][0] + slots[k][1] / 2; g.fillStyle = css("--fg"); g.font = "15px system-ui, sans-serif"; g.fillText(chars[k] || "", cx, 1); if (slots[k][1] > 24) { g.fillStyle = css("--t" + tones[k]) || css("--muted"); g.font = "10px " + css("--mono"); g.fillText(MA.marked(syls[k].syl, syls[k].tone), cx, 18); } }
    g.textAlign = "start"; g.textBaseline = "alphabetic";
  }
  const line = (pts, x0, w, color, lw, alpha, dash) => { g.save(); g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = lw; g.lineCap = "round"; g.lineJoin = "round"; if (dash) g.setLineDash(dash); g.beginPath(); pts.forEach((v, i) => { const X = x0 + i / Math.max(1, pts.length - 1) * w, Y = yC(v); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); g.restore(); };
  if (live) { // while recording: your curve so far, full width (register not known yet)
    if (P) curveRaw(g, P, nb, slots, n, yC, W, L, css("--muted"), 4, 0.5);
    const pts = live.map(MA.liveChao); g.strokeStyle = css("--accent"); g.lineWidth = 2.5; g.lineCap = "round"; g.beginPath(); let pen = false;
    pts.forEach((v, i) => { if (v == null) { pen = false; return; } const X = L + i / Math.max(pts.length, P ? P.ch.length : 1, 2) * (W - L); pen ? g.lineTo(X, yC(v)) : g.moveTo(X, yC(v)); pen = true; }); g.stroke();
    return;
  }
  let inv = null;
  if (OV) {
    // your curve warped frame by frame onto the native timeline (DTW), drawn on top, with the gap between them shaded
    curveRaw(g, P, null, null, n, yC, W, L, css("--muted"), 6, 0.6);
    if (take) {
      const U = take.pt;
      // with exact syllables for both, line up syllable by syllable (the same boundaries the measurements use); otherwise DTW
      const segOk = SYL.on && P.seg && U.seg && P.seg.bounds.length === n + 1 && U.seg.bounds.length === n + 1;
      if (segOk && U.mapRef !== "seg") {
        const nbS = P.seg.bounds, ubS = U.seg.bounds, map = new Float32Array(P.ch.length);
        for (let i = 0; i < P.ch.length; i++) { const t = P.startSec + i * P.hop + P.off; let k = 0; while (k < n - 1 && t >= nbS[k + 1]) k++; const u = Math.max(0, Math.min(1, (t - nbS[k]) / (nbS[k + 1] - nbS[k] || 1))); const tu = ubS[k] + u * (ubS[k + 1] - ubS[k]); map[i] = Math.max(0, Math.min(U.ch.length - 1, (tu - U.startSec - U.off) / U.hop)); }
        for (let i = 1; i < map.length; i++) if (map[i] < map[i - 1]) map[i] = map[i - 1];
        U.map = map; U.mapRef = "seg";
      } else if (!segOk && (!U.map || U.mapRef !== P)) { U.map = MA.dtwMap(P, U); U.mapRef = P; }
      if (U.map) {
        const N = P.ch.length, at = (arr, j) => { const lo = Math.floor(j), hi = Math.min(arr.length - 1, lo + 1), f = j - lo; const a = arr[lo], b = arr[hi]; return a == null ? b : b == null ? a : a + (b - a) * f; };
        const w = { ch: [], fill: new Uint8Array(N), en: new Array(N).fill(0), startSec: P.startSec, hop: P.hop, off: P.off };
        for (let i = 0; i < N; i++) { const j = U.map[i]; w.ch.push(at(U.ch, j)); w.fill[i] = U.fill[Math.round(j)] || 0; }
        const xi = i => L + i / (N - 1) * (W - L);
        g.save(); g.fillStyle = css("--accent"); g.globalAlpha = 0.16;
        for (let i = 0; i < N - 1; i++) { const a0 = P.ch[i], a1 = P.ch[i + 1], b0 = w.ch[i], b1 = w.ch[i + 1]; if ([a0, a1, b0, b1].some(v => v == null)) continue; g.beginPath(); g.moveTo(xi(i), yC(a0)); g.lineTo(xi(i + 1), yC(a1)); g.lineTo(xi(i + 1), yC(b1)); g.lineTo(xi(i), yC(b0)); g.closePath(); g.fill(); }
        g.restore();
        curveRaw(g, w, null, null, n, yC, W, L, css("--accent"), 3.5, 1);
        // your audio time → native frame (inverse of the monotone DTW map) → x
        inv = t => { const j = (t - U.startSec - U.off) / U.hop; let lo = 0, hi = N - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (U.map[m] < j) lo = m + 1; else hi = m; } return xi(lo); };
      }
    }
  } else if (CURVE_VIEW === "shape" && slots) {
    const one = (pt, b, color, lw) => { if (!pt || !b) return; for (let k = 0; k < n; k++) { const s = MA.stylize(pt, b[k], b[k + 1]); if (!s) continue; const [x, w] = slots[k], m = w * 0.16; line(s.pts, x + m, w - 2 * m, color, lw, s.conf < 0.35 ? 0.55 : 1, s.conf < 0.35 ? [2, 5] : null); } };
    one(P, nb, css("--muted"), 7);
    if (take) one(take.pt, tb, css("--accent"), 3.5);
  } else {
    if (P) curveRaw(g, P, nb, slots, n, yC, W, L, css("--muted"), 6, 0.85);
    if (take) curveRaw(g, take.pt, tb, slots, n, yC, W, L, css("--accent"), 3, 1);
  }
  g.font = "11px " + css("--mono"); g.fillStyle = css("--muted");
  if (!P && CUR && CUR.audio) g.fillText(T(isTts(CUR) ? "reading the voice…" : "reading native…"), 16, H - 12);
  MIMIC = live ? null : { slots, nb, tb, n, W, H, top, L, P, take, xN, inv };
  if (!live && typeof TRACE !== "undefined" && TRACE && TRACE.pts.length) drawTrace();
  drawPlayhead();
}
/* ---------- playhead: a vertical line that moves over the curve in step with the audio ---------- */
// Time in the audio → x on the canvas. With syllable boundaries the time is placed inside that syllable's slot
// (equal slots in Shape, native timing in Curve), so the line follows the syllables in both views and at any speed.
let MIMIC = null, PH_RAF = 0;
function timeToX(pt, b, t) {
  const M = MIMIC; if (!M || !pt) return null;
  if (M.xN) { if (pt === M.P) return M.xN(t); if (M.inv) return M.inv(t); }
  if (b && M.slots && M.n) {
    if (t <= b[0]) return M.slots[0][0];
    if (t >= b[M.n]) return M.slots[M.n - 1][0] + M.slots[M.n - 1][1];
    let k = 0; while (k < M.n - 1 && t >= b[k + 1]) k++;
    return M.slots[k][0] + (t - b[k]) / (b[k + 1] - b[k] || 1) * M.slots[k][1];
  }
  const a = pt.startSec + pt.off, e = pt.startSec + (pt.ch.length - 1) * pt.hop + pt.off;
  return M.L + Math.max(0, Math.min(1, (t - a) / (e - a || 1))) * (M.W - M.L);
}
function phCanvas() {
  let c = $("#livePh"); const base = $("#live"); if (!base) return null;
  if (!c) { c = document.createElement("canvas"); c.id = "livePh"; c.setAttribute("aria-hidden", "true"); c.style.cssText = "position:absolute;pointer-events:none;background:transparent;border:0;border-radius:0"; base.parentNode.style.position = "relative"; base.after(c); }
  const dpr = window.devicePixelRatio || 1, w = base.clientWidth, h = base.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  c.style.left = (base.offsetLeft + base.clientLeft) + "px"; c.style.top = (base.offsetTop + base.clientTop) + "px"; c.style.width = w + "px"; c.style.height = h + "px";
  const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); return g;
}
function drawPlayhead() {
  try { drawPlayhead_(); } catch { } // the audio elements may not exist yet during start-up
}
function drawPlayhead_() {
  const g = phCanvas(); if (!g) return; const M = MIMIC; if (!M) return;
  const mark = (x, color) => { if (x == null) return; g.save(); g.strokeStyle = color; g.lineWidth = 2; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(x, M.top - 4); g.lineTo(x, M.H - 2); g.stroke(); g.fillStyle = color; g.beginPath(); g.arc(x, M.top - 4, 3.5, 0, Math.PI * 2); g.fill(); g.restore(); };
  if (!audioEl.paused && M.P) mark(timeToX(M.P, M.nb, audioEl.currentTime), css("--fg"));
  if (!meEl.paused && M.take) mark(timeToX(M.take.pt, M.tb, meEl.currentTime), css("--accent"));
}
function phLoop() { cancelAnimationFrame(PH_RAF); const tick = () => { drawPlayhead(); if (MIMIC && (!audioEl.paused || !meEl.paused)) PH_RAF = requestAnimationFrame(tick); else PH_RAF = 0; }; tick(); }
// continuous curve; with boundaries each syllable is stretched into its slot. Filled-in (unvoiced) parts are drawn faint.
function curveRaw(g, pt, b, slots, n, yC, W, L, color, lw, alpha) {
  const N = pt.ch.length; if (!N) return;
  const xOf = i => {
    const t = pt.startSec + i * pt.hop + pt.off;
    if (b && slots) { let k = 0; while (k < n - 1 && t >= b[k + 1]) k++; const u = Math.max(0, Math.min(1, (t - b[k]) / (b[k + 1] - b[k] || 1))); return slots[k][0] + u * slots[k][1]; }
    return L + i / Math.max(1, N - 1) * (W - L);
  };
  g.save(); g.fillStyle = color; g.globalAlpha = 0.1 * alpha; const H0 = yC(0.6);
  for (let i = 0; i < N; i++) { const x = xOf(i), hh = pt.en[i] * 22; g.fillRect(x, H0 - hh, Math.max(1, xOf(i + 1) - x), hh); }
  g.restore();
  for (const faint of [true, false]) {
    g.save(); g.strokeStyle = color; g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = faint ? lw * 0.6 : lw; g.globalAlpha = (faint ? 0.35 : 1) * alpha; g.beginPath(); let pen = false;
    for (let i = 0; i < N; i++) { const v = pt.ch[i]; const ok = v != null && (faint ? true : !pt.fill[i]); if (!ok) { pen = false; continue; } const X = xOf(i), Y = yC(v); pen ? g.lineTo(X, Y) : g.moveTo(X, Y); pen = true; }
    g.stroke(); g.restore();
  }
}
/* ---------- syllable by syllable (model in the browser, align.js) ---------- */
const SYL = { on: false, ready: false };
try { SYL.on = !!window.MAL && localStorage.getItem("studio-syl") === "1"; } catch { }
// the model is only loaded in developer mode (core/dev.js); without it there are no exact syllables and no per-syllable measurements
function sylNote(t) { const e = $("#sylNote"); if (e) { e.textContent = t || ""; e.hidden = !t; } }
async function runSeg(pt, x) {
  const it = CUR; if (!it || !window.MAL) return;
  x = x || pt.x; if (!x) return;
  const syls = itemSyls(it); const tones = MA.sandhi(syls, it.zh).tones;
  try {
    if (!SYL.ready) { const cached = await MAL.isCached(); sylNote(T(cached ? "Starting the syllable model…" : "Downloading the syllable model (116 MB, only the first time)…")); await MAL.load(f => sylNote(T("Downloading the syllable model: {p} %", { p: Math.round(f * 100) }))); SYL.ready = true; sylNote(""); }
    const seg = await MAL.segment(x, syls, tones);
    if (CUR !== it) return;
    if (!seg) { sylNote(T("Could not split into syllables. Showing the whole curve.")); return; }
    seg.base = pt.startSec; pt.seg = seg; drawMimic(); updateMeasure();
  } catch (e) { console.warn(e); sylNote(T("The syllable model could not start ({e}).", { e: e.message || e })); }
}
function setSyl(on) {
  SYL.on = on; try { localStorage.setItem("studio-syl", on ? "1" : "0"); } catch { }
  $("#sylMode").checked = on;
  if (on) { if (NATIVE && !NATIVE.seg) runSeg(NATIVE); TAKES.forEach(t => { if (!t.pt.seg) runSeg(t.pt, t.x); }); } else sylNote("");
  drawMimic(); renderDiff();
}
/* ---------- test recordings: save now, mark later (ideally by a native speaker), upload to GitHub ---------- */
const TEST_INI = ["b","p","m","f","d","t","n","l","g","k","h","j","q","x","zh","ch","sh","r","z","c","s","y","w"];
const testAudio = new Audio(); let TEST_OPEN = null, TEST_DEL = null;
async function getTests() { return (await DB.get("kv", "tests")) || []; }
async function putTests(all) { await DB.put("kv", all, "tests"); }
const testStatus = x => T(x.uploaded ? "uploaded" : x.said ? "marked" : "not marked");
function renderTestBox() { const take = TAKES[TAKE_SEL]; const b = $("#testSave"); if (!b) return; b.disabled = !CUR || !take; b.textContent = take ? T("Save take {n} for testing", { n: take.n }) : T("Record a take first"); }
$("#testSave").onclick = async () => {
  const take = TAKES[TAKE_SEL]; if (!CUR || !take) return;
  const syls = itemSyls(CUR); const tones = MA.sandhi(syls, CUR.zh).tones;
  const all = await getTests();
  all.push({ id: uid(), t: Date.now(), itemId: CUR.id, zh: CUR.zh, pinyin: CUR.pinyin, syls: syls.map(s => s.syl), lexTones: syls.map(s => s.tone), expectedTones: tones, nativeAudio: CUR.audioPath || null, voice: CUR.voice || null, said: null, audio: take.blob });
  await putTests(all); toast(T("Saved. Mark it whenever you like.")); renderTestList();
};
function testForm(x, all) {
  if (!x.syls) { const ps = MA.parsePinyin(x.pinyin); x.syls = ps.map(s => s.syl); x.lexTones = ps.map(s => s.tone); }
  const chars = [...x.zh].filter(c => /[㐀-鿿]/.test(c)); const rows = [];
  const tb = h("table", null, h("thead", null, h("tr", null, h("th", null, "Syllable"), h("th", null, "Tone said"), h("th", null, "Initial said"))));
  const body = h("tbody");
  x.syls.forEach((syl, i) => {
    const ini = MA.splitIF(syl).ini, et = x.expectedTones[i], prev = x.said ? x.said[i] : null;
    const tv = !prev ? "" : prev.tone == null ? "?" : prev.tone === et ? "" : String(prev.tone);
    const iv = !prev ? "" : prev.ini == null ? "?" : prev.ini === ini ? "" : prev.ini === "" ? "-" : prev.ini;
    const opt = (v, t, cur) => h("option", { value: v, selected: v === cur }, t);
    const tSel = h("select", { "aria-label": T("Tone of {s}", { s: chars[i] || syl }) }, opt("", T("correct ({x})", { x: et }), tv), [1, 2, 3, 4, 5].filter(t => t !== et).map(t => opt(String(t), t === 5 ? T("neutral") : String(t), tv)), opt("?", T("unsure"), tv));
    const iSel = h("select", { "aria-label": T("Initial of {s}", { s: chars[i] || syl }) }, opt("", T("correct ({x})", { x: ini || "–" }), iv), TEST_INI.filter(v => v !== ini).map(v => opt(v, v, iv)), opt("-", T("none"), iv), opt("?", T("unsure"), iv));
    rows.push({ tSel, iSel, ini, et });
    body.append(h("tr", null, h("td", null, h("span", { class: "zh" }, chars[i] || ""), " ", h("span", { class: "mono t" + et }, MA.marked(syl, x.lexTones ? x.lexTones[i] : et))), h("td", null, tSel), h("td", null, iSel)));
  });
  tb.append(body);
  const done = h("button", { class: "btn primary", type: "button", onclick: async () => {
    x.said = rows.map(r => ({ tone: r.tSel.value === "" ? r.et : r.tSel.value === "?" ? null : +r.tSel.value, ini: r.iSel.value === "" ? r.ini : r.iSel.value === "?" ? null : r.iSel.value === "-" ? "" : r.iSel.value }));
    x.checkedAt = Date.now(); x.uploaded = false; await putTests(all); TEST_OPEN = null; toast(T("Marked")); renderTestList();
  } }, "Done");
  return h("div", { class: "stack", style: "margin:6px 0 10px" }, tb, h("div", { class: "row" }, done, h("button", { class: "btn", type: "button", onclick: () => { TEST_OPEN = null; renderTestList(); } }, "Cancel")));
}
function playNativeOf(x) {
  const it = ITEMS.find(i => i.id === x.itemId);
  if (it && it.audio) { testAudio.src = URL.createObjectURL(it.audio); } else if (x.nativeAudio) testAudio.src = x.nativeAudio; else { toast(T("Native missing")); return; }
  testAudio.play().catch(() => toast(T("Could not play")));
}
async function renderTestList() {
  const box = $("#testList"); if (!box) return; const all = await getTests();
  const nOpen = all.filter(x => !x.said).length, nUp = all.filter(x => x.said && !x.uploaded).length;
  $("#testCount").textContent = all.length ? T("{a} saved · {b} not marked · {c} to upload", { a: all.length, b: nOpen, c: nUp }) : T("None saved yet");
  $("#testUpload").disabled = !nUp; $("#testExport").disabled = !all.length;
  box.replaceChildren(...all.slice().reverse().map(x => {
    const del = h("button", { class: "chip", type: "button", onclick: async () => { if (TEST_DEL !== x.id) { TEST_DEL = x.id; renderTestList(); return; } await putTests(all.filter(y => y.id !== x.id)); TEST_DEL = null; renderTestList(); } }, TEST_DEL === x.id ? T("Delete?") : "✕");
    const row = h("div", { class: "row small", style: "flex-wrap:wrap;gap:6px" },
      h("span", { class: "zh", style: "flex:1;min-width:8em" }, x.zh),
      h("span", { class: "tag" + (x.said ? "" : " warn") }, testStatus(x)),
      h("button", { class: "chip", type: "button", onclick: () => { testAudio.src = URL.createObjectURL(x.audio); testAudio.play().catch(() => { }); } }, "▶ recording"),
      h("button", { class: "chip", type: "button", onclick: () => playNativeOf(x) }, "▶ native"),
      h("button", { class: "chip" + (TEST_OPEN === x.id ? " on" : ""), type: "button", onclick: () => { TEST_OPEN = TEST_OPEN === x.id ? null : x.id; renderTestList(); } }, x.said ? "Change" : "Mark"), del);
    return TEST_OPEN === x.id ? h("div", null, row, testForm(x, all)) : row;
  }));
}
function b64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
const testMeta = x => ({ ...x, audio: undefined, audioType: x.audio ? x.audio.type : null });
const extOf = t => /mp4|m4a|aac/.test(t || "") ? "m4a" : /ogg/.test(t || "") ? "ogg" : /wav/.test(t || "") ? "wav" : "webm";
try { $("#ghRepo").value = localStorage.getItem("studio-gh-repo") || ""; $("#ghToken").value = localStorage.getItem("studio-gh-token") || ""; } catch { }
$("#ghRepo").onchange = e => { try { localStorage.setItem("studio-gh-repo", e.target.value.trim()); } catch { } };
$("#ghToken").onchange = e => { try { localStorage.setItem("studio-gh-token", e.target.value.trim()); } catch { } };
async function ghPut(repo, token, path, b64content, msg) {
  const url = "https://api.github.com/repos/" + repo + "/contents/" + path;
  const hd = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" };
  let sha; const g = await fetch(url, { headers: hd }); if (g.ok) sha = (await g.json()).sha;
  const r = await fetch(url, { method: "PUT", headers: hd, body: JSON.stringify({ message: msg, content: b64content, sha }) });
  if (!r.ok) throw new Error(r.status === 401 ? T("the token was not accepted") : r.status === 404 ? T("cannot find the repo (or the token has no access)") : r.status === 403 ? T("the token has no write access") : T("GitHub answered {s}", { s: r.status }));
}
$("#testUpload").onclick = async () => {
  const repo = ($("#ghRepo").value || "").trim(), token = ($("#ghToken").value || "").trim(), note = $("#testUpNote");
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) { $("#testUp").open = true; note.textContent = T("Fill in repo and token first."); return; }
  const all = await getTests(); const todo = all.filter(x => x.said && !x.uploaded); let n = 0;
  try {
    for (const x of todo) {
      note.textContent = T("Uploading {a} of {b}…", { a: n + 1, b: todo.length });
      const base = "tester/" + new Date(x.t).toISOString().slice(0, 10) + "-" + x.id;
      if (x.audio) await ghPut(repo, token, base + "." + extOf(x.audio.type), await b64(x.audio), "Testinspelning " + x.zh);
      await ghPut(repo, token, base + ".json", btoa(unescape(encodeURIComponent(JSON.stringify(testMeta(x), null, 1)))), "Facit " + x.zh);
      x.uploaded = true; n++; await putTests(all);
    }
    note.textContent = T("{n} uploaded.", { n }); toast(T("Uploaded"));
  } catch (e) { note.textContent = T("Stopped after {n}: {e}.", { n, e: e.message || e }); }
  renderTestList();
};
$("#testExport").onclick = async () => {
  const all = await getTests(); if (!all.length) return;
  const out = []; for (const x of all) out.push({ ...testMeta(x), audioB64: x.audio ? await b64(x.audio) : null });
  const file = new File([JSON.stringify({ app: "mandapp-testinspelningar", version: 2, exported: new Date().toISOString(), tests: out })], "mandapp-tester-" + new Date().toISOString().slice(0, 10) + ".json", { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Mandapp tester" }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = h("a", { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove();
};
$("#testBox").addEventListener("toggle", () => { if ($("#testBox").open) renderTestList(); });
const meEl = new Audio();
["play", "playing", "seeked"].forEach(ev => { audioEl.addEventListener(ev, phLoop); meEl.addEventListener(ev, phLoop); });
["pause", "ended"].forEach(ev => { audioEl.addEventListener(ev, () => drawPlayhead()); meEl.addEventListener(ev, () => drawPlayhead()); });
function playMe() { const t = TAKES[TAKE_SEL]; if (!t) return Promise.resolve(); return new Promise(res => { meEl.src = t.url; meEl.onloadedmetadata = () => { try { meEl.currentTime = t.pt.startSec; } catch { } }; meEl.onended = res; meEl.onerror = res; meEl.onpause = res; meEl.play().catch(res); }); }
function playNativeP() {
  if (!CUR) return Promise.resolve();
  if (!CUR.audio) return isTts(CUR) ? speak(CUR.zh, 0.85 * (+$("#speed").value || 1)) : Promise.resolve();
  return new Promise(res => { audioEl.playbackRate = +$("#speed").value; try { audioEl.currentTime = AB.a != null ? AB.a : (NATIVE ? NATIVE.startSec : 0); } catch { } audioEl.onended = () => { audioEl.onended = null; res(); }; audioEl.onpause = () => { audioEl.onpause = null; res(); }; audioEl.play().catch(res); });
}
$("#playNative").onclick = () => { audioEl.pause(); meEl.pause(); playNativeP(); };
$("#playMe").onclick = () => { audioEl.pause(); playMe(); };
$("#playBoth").onclick = () => { audioEl.pause(); meEl.pause(); playNativeP(); playMe(); };
$("#playSeq").onclick = async () => { audioEl.pause(); meEl.pause(); await playNativeP(); await new Promise(r => setTimeout(r, 250)); playMe(); };
// Trace (pitch gestures): draw the melody with a finger on the curve while the model plays. Drawing the pitch with the hand
// while listening helped beginners perceive and produce tones (Baills et al. 2019). Only the model's melody, no verdicts.
var TRACE = { on: false, pts: [], drawing: false, loop: false, run: 0 };
function drawTrace() {
  const c = $("#live"); if (!c || TRACE.pts.length < 2) return; const g = c.getContext("2d"); const r = c.getBoundingClientRect();
  g.save(); g.strokeStyle = css("--warn") || "#d97706"; g.lineWidth = 3; g.lineCap = "round"; g.lineJoin = "round"; g.setLineDash([6, 5]); g.beginPath();
  TRACE.pts.forEach(([x, y], i) => i ? g.lineTo(x * r.width, y * r.height) : g.moveTo(x * r.width, y * r.height)); g.stroke(); g.restore();
}
(function () {
  const seg = document.querySelector("#mimicCard .leg"); const c = $("#live"); if (!seg || !c) return;
  const b = h("button", { type: "button", class: "chip", id: "cvTrace", "aria-pressed": "false", title: T("Draw the melody with your finger while the model plays") }, "✍ " + T("Trace"));
  const lb = h("button", { type: "button", class: "chip", id: "cvTraceLoop", "aria-pressed": "false", hidden: true, title: T("Play the model again and again, with a short pause, until you turn it off") }, "↻ " + T("Loop"));
  seg.append(b); b.after(lb);
  // loop: play, short pause, clear the drawing, play again, until Loop or Trace is turned off
  const stopLoop = () => { TRACE.loop = false; TRACE.run++; lb.classList.remove("on"); lb.setAttribute("aria-pressed", "false"); try { audioEl.pause(); } catch { } };
  const runLoop = async () => {
    const id = ++TRACE.run;
    while (TRACE.loop && TRACE.on && id === TRACE.run) {
      audioEl.pause(); meEl.pause(); const p = playNativeP(); phLoop(); await p;
      if (!(TRACE.loop && TRACE.on && id === TRACE.run)) break;
      await new Promise(r => setTimeout(r, 1300));
      if (!(TRACE.loop && TRACE.on && id === TRACE.run)) break;
      if (!TRACE.drawing) { TRACE.pts = []; drawMimic(); }
    }
  };
  lb.onclick = () => { if (TRACE.loop) { stopLoop(); return; } TRACE.loop = true; lb.classList.add("on"); lb.setAttribute("aria-pressed", "true"); runLoop(); };
  const note = $("#sylNote");
  b.onclick = () => {
    TRACE.on = !TRACE.on; TRACE.pts = []; lb.hidden = !TRACE.on; if (!TRACE.on) stopLoop(); b.classList.toggle("on", TRACE.on); b.setAttribute("aria-pressed", String(TRACE.on)); c.style.touchAction = TRACE.on ? "none" : ""; c.style.cursor = TRACE.on ? "crosshair" : "";
    if (TRACE.on && CURVE_VIEW === "overlay") setCurveView("shape"); else drawMimic();
    if (note) { note.hidden = !TRACE.on; if (TRACE.on) note.textContent = T("Trace: press on the curve and the model plays. Follow its melody with your finger, high for high, low for low. Turn on ↻ Loop to hear it again and again with a short pause. Then say it yourself while moving your hand."); }
  };
  const pos = e => { const r = c.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  c.addEventListener("pointerdown", e => { if (!TRACE.on) return; e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { } TRACE.pts = [pos(e)]; TRACE.drawing = true; drawMimic(); if (!TRACE.loop) { audioEl.pause(); meEl.pause(); playNativeP(); phLoop(); } });
  c.addEventListener("pointermove", e => { if (!TRACE.on || !TRACE.drawing) return; TRACE.pts.push(pos(e)); drawTrace(); });
  const end = () => { if (!TRACE.drawing) return; TRACE.drawing = false; try { Mandapp.activity.record("trace"); } catch { } };
  c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
})();
$("#cvShape").onclick = () => setCurveView("shape"); $("#cvCurve").onclick = () => setCurveView("curve"); $("#cvOverlay").onclick = () => setCurveView("overlay"); setCurveView(CURVE_VIEW);
$("#sylMode").onchange = e => setSyl(e.target.checked);
if (SYL.on) setSyl(true);
window.addEventListener("resize", () => drawMimic());
async function pruneAttempts(itemId) { const a = (await DB.byItem(itemId)).sort((x, y) => y.t - x.t); for (const old of a.slice(5)) if (old.audio) { old.audio = null; await DB.put("attempts", old); } }

/* ---------- drawing ---------- */
function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
function setupCanvas(c) { const r = c.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; c.width = Math.round(r.width * dpr); c.height = Math.round((r.width * (c.dataset.ratio || 0.32)) * dpr); c.style.height = (r.width * (c.dataset.ratio || 0.32)) + "px"; const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, W: r.width, H: r.width * (c.dataset.ratio || 0.32) }; }
function drawLive() {
  const pts = REC.live; if (!pts.length) return;
  const vf = pts.filter(p => p.f0).map(p => p.f0).sort((a, b) => a - b); const med = vf.length ? vf[vf.length >> 1] : 150;
  drawMimic(pts.map(p => p.f0 ? 12 * Math.log2(p.f0 / med) : null));
}
async function renderHistory() {
  if (!CUR) return;
  const a = (await DB.byItem(CUR.id)).sort((x, y) => y.t - x.t);
  let box = $("#hist"); if (!box) { box = h("div", { id: "hist", class: "stack" }); $("#moreSheet").append(box); }
  box.replaceChildren();
  if (!a.length) return;
  box.append(h("h2", null, T("Earlier takes ({n})", { n: a.length })));
  a.slice(0, 8).forEach(x => box.append(h("div", { class: "item" }, h("span", { class: "small" }, new Date(x.t).toLocaleString(I18N.lang() === "zh" ? "zh-CN" : "en-GB", { dateStyle: "short", timeStyle: "short" })), x.audio ? h("button", { class: "chip", onclick: () => new Audio(URL.createObjectURL(x.audio)).play() }, "▶") : null)));
}
$("#itemSel").onchange = e => selectItem(e.target.value);
$("#prevItem").onclick = () => { const P = practiceItems(); const i = P.indexOf(CUR); if (i > 0) selectItem(P[i - 1].id); else if (i < 0 && P[0]) selectItem(P[0].id); };
$("#nextItem").onclick = () => { const P = practiceItems(); const i = P.indexOf(CUR); if (i < P.length - 1) selectItem(P[i + 1].id); };

/* ---------- LIBRARY ---------- */
async function renderLib() {
  const own = ITEMS.filter(i => libVisible(i) && !i.audioPath && i.gen !== "listen"); const shown = own.slice().sort((x, y) => (y.seen || y.added || 0) - (x.seen || x.added || 0)).slice(0, 200);
  const list = $("#libList"); list.replaceChildren(); $("#libCount").textContent = T.n("{n} phrase", "{n} phrases", own.length);
  shown.forEach(it => {
    const del = h("button", { class: "chip" }, "Delete");
    del.onclick = async () => { if (!del.dataset.arm) { del.dataset.arm = 1; del.textContent = T("Sure?"); return; } await DB.del("items", it.id); await loadItems(); if (CUR && CUR.id === it.id) CUR = ITEMS[0] || null; renderItemSel(); renderLib(); };
    list.append(h("div", { class: "item" },
      h("div", { style: "min-width:0;flex:1" }, rb(it.zh, it.pinyin), " ", isNative(it) ? h("span", { class: "tag" }, "native") : h("span", { class: "tag" }, "Azure"), it.sv ? h("div", { class: "note" }, it.sv) : null),
      h("div", { class: "row", style: "flex:none" }, h("button", { class: "chip", onclick: () => { selectItem(it.id); location.hash = "ova"; } }, "Practice"), del)));
  });
}
$("#nAdd").onclick = async () => {
  const zh = $("#nZh").value.trim(), py = $("#nPy").value.trim(); if (!zh || !py) { toast(T("Fill in characters and pinyin")); return; }
  const f = $("#nAudio").files[0];
  const it = { id: uid(), zh, pinyin: py, sv: $("#nSv").value.trim(), audio: f || null, added: Date.now(), source: "manuell" };
  await DB.put("items", it); await loadItems(); ["#nZh", "#nPy", "#nSv"].forEach(s => $(s).value = ""); $("#nAudio").value = "";
  toast(T("Added")); renderItemSel(); renderLib();
};
async function importText(txt, quiet) {
  let o; try { o = JSON.parse(txt); } catch { toast(T("Could not read the text as JSON")); return; }
  const items = o.items || []; let n = 0; const have = new Set(ITEMS.map(i => i.zh));
  for (const x of items) { if (!x || !x.zh || !x.pinyin || have.has(x.zh)) continue; await DB.put("items", { id: uid(), zh: String(x.zh), pinyin: String(x.pinyin), sv: String(x.en || x.sv || x.meaning || ""), audio: null, added: Date.now() + n, source: "mandapp" }); have.add(x.zh); n++; }
  await loadItems(); renderItemSel(); renderLib(); if (!quiet) toast(T.n("Imported {n} phrase", "Imported {n} phrases", n));
  return n;
}
$("#impFile").onchange = async e => { const f = e.target.files[0]; if (f) importText(await f.text()); e.target.value = ""; };
$("#impPasteBtn").onclick = () => { const t = $("#impPaste"); if (t.hidden) { t.hidden = false; t.focus(); $("#impPasteBtn").textContent = T("Import"); } else { importText(t.value); t.value = ""; t.hidden = true; $("#impPasteBtn").textContent = T("Paste"); } };

/* ---------- EAR TRAINING ---------- */
// Word and syllable audio for tone pairs, ear training and the placement test: the AI voice (Azure/Qwen) reads the word,
// or the device voice without a key. The audio-cmn recordings were removed 2026-12-05 (licence, before publishing).
// Native word audio is a "nice to have" for later: set WORD_SOURCE to a function zh => [urls] (e.g. our own licensed
// recordings in audio/words/ or the shared content bank) and the words play from there, with the AI voice as fallback.
const WORD_SOURCE = null;
const SYL_SOURCE = null; // the same for single syllables (py, e.g. "ma1") in ear training
async function sayWord(zh, rate) {
  const V = window.Mandapp && Mandapp.voice;
  if (V && V.on()) { try { return await V.speak(zh, { voice: V.narrator() }); } catch (e) { console.warn("azure", e); } }
  return speak(zh, rate || 0.8);
}
const hearEl = new Audio();
function playUrls(urls, fallback) { if (!urls || !urls.length) return sayWord(fallback); return new Promise(res => { let i = 0; const next = () => { if (i >= urls.length) { sayWord(fallback).then(res); return; } hearEl.src = urls[i++]; hearEl.onended = res; hearEl.onerror = next; hearEl.play().catch(next); }; next(); }); }
function playWord(zh) { return playUrls(WORD_SOURCE && WORD_SOURCE(zh), zh); }
function playSyl(py, zh) { return playUrls(SYL_SOURCE && SYL_SOURCE(py, zh), zh); }
const TONE_WORDS = [["银行","yin2 hang2"],["中国","zhong1 guo2"],["老师","lao3 shi1"],["电脑","dian4 nao3"],["咖啡","ka1 fei1"],["学生","xue2 sheng1"],["工作","gong1 zuo4"],["朋友","peng2 you5"],["可以","ke3 yi3"],["喜欢","xi3 huan5"],["音乐","yin1 yue4"],["时间","shi2 jian1"],["问题","wen4 ti2"],["医院","yi1 yuan4"],["机场","ji1 chang3"],["火车","huo3 che1"],["面包","mian4 bao1"],["米饭","mi3 fan4"],["方便","fang1 bian4"],["容易","rong2 yi4"],["价格","jia4 ge2"],["历史","li4 shi3"],["经济","jing1 ji4"],["文化","wen2 hua4"],["环境","huan2 jing4"],["比较","bi3 jiao4"],["地铁","di4 tie3"],["手机","shou3 ji1"],["干净","gan1 jing4"],["认真","ren4 zhen1"],["旅游","lv3 you2"],["城市","cheng2 shi4"],["打折","da3 zhe2"],["报纸","bao4 zhi3"],["飞机","fei1 ji1"],["厨房","chu2 fang2"]];
const PAIRS = [
  ["aspiration b/p", [["八", "ba1"], ["趴", "pa1"]]], ["aspiration d/t", [["多", "duo1"], ["拖", "tuo1"]]], ["aspiration g/k", [["哥", "ge1"], ["科", "ke1"]]],
  ["aspiration z/c", [["字", "zi4"], ["次", "ci4"]]], ["aspiration zh/ch", [["知", "zhi1"], ["吃", "chi1"]]], ["aspiration j/q", [["鸡", "ji1"], ["七", "qi1"]]],
  ["s/sh/x", [["四", "si4"], ["是", "shi4"], ["细", "xi4"]]], ["s/sh/x", [["三", "san1"], ["山", "shan1"], ["先", "xian1"]]], ["z/zh/j", [["早", "zao3"], ["找", "zhao3"], ["脚", "jiao3"]]],
  ["-n/-ng", [["心", "xin1"], ["星", "xing1"]]], ["-n/-ng", [["金", "jin1"], ["经", "jing1"]]], ["-n/-ng", [["山", "shan1"], ["伤", "shang1"]]], ["-n/-ng", [["门", "men2"], ["盟", "meng2"]]], ["-n/-ng", [["烟", "yan1"], ["央", "yang1"]]],
  ["u/ü", [["路", "lu4"], ["绿", "lv4"]]], ["u/ü", [["努", "nu3"], ["女", "nv3"]]], ["r/l", [["热", "re4"], ["乐", "le4"]]], ["h/f", [["胡", "hu2"], ["服", "fu2"]]],
  ["toner", [["妈", "ma1"], ["麻", "ma2"], ["马", "ma3"], ["骂", "ma4"]]], ["toner", [["汤", "tang1"], ["糖", "tang2"], ["躺", "tang3"], ["烫", "tang4"]]]
];
let hMode = "tones";
// Tone pairs (#hor; the old #tonpar page was merged into this one 2026-12-04). Tones mode plays two-syllable words, so every
// answer is also a tone pair answer: it is counted per pair (kv "listen" .tp/.tpConf, log k:"tone") for Pronunciation, the
// trends and the teacher's get_results. hPair = practise one pair (#hor?q=31). Otherwise 60 % of the words come from a pair
// picked by weakness (pairs answered wrong more often, unseen pairs, and 2+3/3+2/3+3 a little more often), so weak pairs come back sooner.
let hPair = null;
function weakPair(keys, L) {
  const w = k => { const o = (L.tp || {})[k]; const miss = o && o.n ? 1 - o.ok / o.n : 0.5; return (0.15 + miss) * (k === "23" || k === "32" || k === "33" ? 1.5 : 1); };
  let r = Math.random() * keys.reduce((a, k) => a + w(k), 0);
  for (const k of keys) { r -= w(k); if (r <= 0) return k; }
  return keys[0];
}
$("#hTones").onclick = () => { hMode = "tones"; $("#hTones").classList.add("on"); $("#hPairs").classList.remove("on"); nextListen(); };
$("#hPairs").onclick = () => { hMode = "pairs"; $("#hPairs").classList.add("on"); $("#hTones").classList.remove("on"); nextListen(); };
async function getListenStats() { return (await DB.get("kv", "listen")) || { tones: {}, conf: {}, pairs: {} }; }
async function bumpListen(fn) { const s = await getListenStats(); fn(s); await DB.put("kv", s, "listen"); }
// the row above a tone pair question: which pair is practised, or the weakest pairs so far (tap one to practise only that pair)
function hPairBar(L) {
  if (hPair) return h("div", { class: "row", style: "align-items:center;flex-wrap:wrap" }, h("span", { class: "note" }, T("Practising tone pair {k}", { k: pairLabel(hPair) })), pairIcon(hPair), h("a", { class: "chip", href: "#hor" }, T("All pairs")));
  const weak = Object.entries(L.tp || {}).filter(([k, o]) => o.n >= 3 && /^[1-4][1-5]$/.test(k)).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).slice(0, 3).filter(([, o]) => o.ok / o.n < 0.9);
  if (!weak.length) return h("span");
  return h("div", { class: "row", style: "align-items:center;flex-wrap:wrap" }, h("span", { class: "note" }, T("Hardest pairs:")), ...weak.map(([k, o]) => h("a", { class: "chip", href: "#hor?q=" + k }, pairLabel(k) + " · " + Math.round(o.ok / o.n * 100) + " %")));
}
async function nextListen() {
  const area = $("#hArea"); area.replaceChildren();
  const hSrc = (window.Mandapp && Mandapp.voice && Mandapp.voice.on() ? T("Read by the {s} voice.", { s: Mandapp.voice.label() }) : T("Read by the device voice. Add an Azure or Qwen key under 我 for a natural voice."));
  $("#hNote").textContent = hSrc;
  if (hMode === "tones") {
    const lib = ITEMS.filter(i => MA.parsePinyin(i.pinyin).length === 2).map(i => [i.zh, i.pinyin]);
    let tpw = []; try { tpw = Object.values(await tonparData()).flat().map(w => [w.zh, w.pinyin]); } catch { }
    const L = await getListenStats();
    let pool = TONE_WORDS.concat(lib, tpw).filter(([, p]) => /^[1-4][1-5]$/.test(pairKey(p) || ""));
    const byKey = {}; for (const x of pool) (byKey[pairKey(x[1])] = byKey[pairKey(x[1])] || []).push(x);
    if (hPair && byKey[hPair]) pool = byKey[hPair];
    else if (Math.random() < 0.6) pool = byKey[weakPair(Object.keys(byKey), L)];
    const [zh, py] = pool[Math.floor(Math.random() * pool.length)];
    area.append(hPairBar(L));
    const syls = MA.parsePinyin(py); const ans = syls.map(s => s.tone); const pick = syls.map(() => 0);
    const play = h("button", { class: "btn primary block", onclick: () => playWord(zh) }, "▶ Listen");
    area.append(play);
    const rows = syls.map((s, i) => { const r = h("div", { class: "toneopts" }); [1, 2, 3, 4, 5].forEach(t => r.append(h("button", { "aria-label": T("Tone {n}", { n: t === 5 ? 0 : t }), onclick: ev => { pick[i] = t; [...r.children].forEach(b => b.classList.toggle("sel", b === ev.currentTarget)); } }, toneFace(t)))); return r; });
    rows.forEach((r, i) => area.append(h("label", { class: "lbl" }, T("Syllable {n}", { n: i + 1 })), r));
    const check = h("button", { class: "btn block" }, "Check");
    check.onclick = async () => {
      if (pick.some(p => !p)) { toast(T("Choose a tone for each syllable")); return; }
      rows.forEach((r, i) => [...r.children].forEach((b, k) => { const t = k + 1; b.classList.remove("sel"); if (t === ans[i]) b.classList.add("right"); else if (t === pick[i]) b.classList.add("wrong"); }));
      const ok = pick.every((p, i) => p === ans[i]); const pk = "" + ans[0] + ans[1];
      await bumpListen(s => { ans.forEach((a, i) => { s.tones[a] = s.tones[a] || { n: 0, ok: 0 }; s.tones[a].n++; if (pick[i] === a) s.tones[a].ok++; else { const k = a + "→" + pick[i]; s.conf[k] = (s.conf[k] || 0) + 1; } });
        s.tp = s.tp || {}; const o = s.tp[pk] = s.tp[pk] || { n: 0, ok: 0 }; o.n++; if (ok) o.ok++; else { s.tpConf = s.tpConf || {}; const c = pairLabel(pk) + "→" + pick[0] + "+" + (pick[1] === 5 ? 0 : pick[1]); s.tpConf[c] = (s.tpConf[c] || 0) + 1; } });
      try { Store.appendLog({ k: "tone", p: pk, ok: ok ? 1 : 0, v: 0, t: Date.now() }); } catch { }
      area.append(h("div", { class: "card" }, h("div", { class: ok ? "ok" : "bad" }, T(ok ? "Correct!" : "Not quite.")), h("div", { style: "font-size:1.4rem" }, rb(zh, syls.map(x => x.syl + x.tone).join(" "), { mode: "show" })), MA.sandhi(syls, zh).notes.map(n => h("div", { class: "note" }, T(n)))));
      check.replaceWith(h("button", { class: "btn primary block", onclick: nextListen }, "Next"));
      Mandapp.activity.record("tonepairs");
    };
    area.append(check);
    setTimeout(() => playWord(zh), 200);
  } else {
    // first language: 60 % of the items come from the contrasts that are hardest for its speakers
    const foc = window.Mandapp && Mandapp.l1 ? Mandapp.l1.focus() : []; const fp = PAIRS.filter(([c]) => foc.some(f => c.startsWith(f)));
    const src = fp.length && Math.random() < 0.6 ? fp : PAIRS;
    const [cat, opts] = src[Math.floor(Math.random() * src.length)];
    if (fp.length) $("#hNote").textContent = hSrc + " " + T("More practice on contrasts that are hard for {l} speakers: {c}.", { l: T(Mandapp.l1.name()), c: foc.join(", ") });
    const target = opts[Math.floor(Math.random() * opts.length)];
    area.append(h("div", { class: "note" }, T("Contrast:") + " " + T(cat)), h("button", { class: "btn primary block", onclick: () => playSyl(target[1], target[0]) }, "▶ Listen"));
    const grid = h("div", { class: "pairs" }); let done = false;
    opts.forEach(o => { const s = MA.parsePinyin(o[1])[0]; grid.append(h("button", { onclick: async ev => {
      if (done) return; done = true; const ok = o === target;
      [...grid.children].forEach((b, k) => { if (opts[k] === target) b.classList.add("right"); else if (b === ev.currentTarget) b.classList.add("wrong"); });
      await bumpListen(st => { st.pairs[cat] = st.pairs[cat] || { n: 0, ok: 0 }; st.pairs[cat].n++; if (ok) st.pairs[cat].ok++; });
      area.append(h("div", { class: ok ? "ok" : "bad" }, ok ? T("Correct!") : T("It was {w}.", { w: target[0] + " " + MA.marked(MA.parsePinyin(target[1])[0].syl, MA.parsePinyin(target[1])[0].tone) })), h("div", { class: "row" }, opts.map(x => h("button", { class: "chip", onclick: () => playSyl(x[1], x[0]) }, "▶ " + x[0]))), h("button", { class: "btn primary block", onclick: nextListen }, "Next"));
      Mandapp.activity.record("tonepairs");
    } }, MA.marked(s.syl, s.tone)));
    });
    area.append(grid);
    setTimeout(() => playSyl(target[1], target[0]), 200);
  }
}

/* ---------- STATS ---------- */
async function computeStats() {
  const atts = (await DB.all("attempts")).sort((a, b) => a.t - b.t);
  return { atts, listen: await getListenStats() };
}
const pctS = o => o && o.n ? Math.round(o.ok / o.n * 100) + " %" : "–";
async function renderStats() {
  const area = $("#statArea"); area.replaceChildren(h("div", { class: "note" }, "Counting…"));
  const S = await computeStats(); const a = S.atts; area.replaceChildren();
  area.append(h("div", { class: "tiles" }, h("div", { class: "tile" }, h("b", null, a.length), "recordings"), h("div", { class: "tile" }, h("b", null, new Set(a.map(x => x.itemId)).size), "sentences shadowed")));
  area.append(h("div", { class: "note" }, "Pronunciation is not judged automatically, and shadowing has no grades. Compare your pitch curve with the model."));
  // shadowing history: what you practised per day (from the recordings), newest first
  const days = new Map(); for (const x of a) { const d = new Date(x.t); const k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); if (!days.has(k)) days.set(k, { n: 0, zh: new Map() }); const o = days.get(k); o.n++; const z = o.zh.get(x.zh) || { n: 0, id: x.itemId }; z.n++; o.zh.set(x.zh, z); }
  if (days.size) {
    area.append(h("h2", null, "Shadowing history"));
    const list = h("div", { class: "stack", style: "gap:6px" });
    [...days.entries()].sort((x, y) => y[0] < x[0] ? -1 : 1).slice(0, 30).forEach(([k, o]) => list.append(h("details", { class: "card" },
      h("summary", null, h("b", null, new Date(k + "T12:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })), " · " + T.n("{n} sentence", "{n} sentences", o.zh.size) + " · " + T.n("{n} recording", "{n} recordings", o.n)),
      h("div", { class: "stack", style: "gap:4px;margin-top:8px" }, [...o.zh.entries()].map(([zh, z]) => { const it = ITEMS.find(i => i.id === z.id); return h("button", { class: "hrow", type: "button", disabled: !it, onclick: () => freeItem(it) }, h("span", { class: "zh", style: "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, zh), h("span", { class: "cnt" }, "×" + z.n)); })))));
    area.append(list);
  }
  area.append(h("h2", null, "Tones and sounds"));
  const L = S.listen;
  area.append(h("table", null, h("tbody", null, [1, 2, 3, 4, 5].map(t => h("tr", null, h("td", { class: "t" + t }, t === 5 ? T("neutral tone") : T("tone {n}", { n: t })), h("td", { class: "mono" }, pctS(L.tones[t])), h("td", { class: "note" }, L.tones[t] ? T("{n} done", { n: L.tones[t].n }) : ""))), Object.entries(L.pairs).map(([k, v]) => h("tr", null, h("td", null, T(k)), h("td", { class: "mono" }, pctS(v)), h("td", { class: "note" }, T("{n} done", { n: v.n })))))));
  const PS = await pairStats(); const tpk = Object.keys(PS.listen);
  if (tpk.length) {
    area.append(h("h2", null, "Tone pairs"), h("div", { class: "note" }, T("Hardest first. Tap a pair to practise it.")));
    const pc = k => PS.listen[k].n ? PS.listen[k].ok / PS.listen[k].n : 1;
    const rows = [...new Set(tpk)].filter(k => /^[1-4][1-5]$/.test(k)).sort((x, y) => pc(x) - pc(y) || PS.listen[y].n - PS.listen[x].n).map(k => h("tr", null, h("td", null, h("a", { href: "#hor?q=" + k, class: "mono" }, pairLabel(k)), " ", pairIcon(k)), h("td", { class: "mono" }, T("hearing {p}", { p: pctS(PS.listen[k]) })), h("td", { class: "note" }, T("{n} done", { n: PS.listen[k].n }))));
    area.append(h("table", null, h("tbody", null, rows)));
    const tc = Object.entries(L.tpConf || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (tc.length) area.append(h("div", { class: "note" }, T("Most common tone pair mix-ups:") + " " + tc.map(([k, n]) => k + " (" + n + ")").join(", ")));
  }
  // Progress picks up these numbers by itself (syncPron); export is still here
  area.append(h("h2", null, "Export"));
  area.append(h("div", { class: "row" }, h("button", { class: "btn", onclick: () => exportStats(S, false) }, "Save file"), h("button", { class: "btn", onclick: () => exportStats(S, true) }, "Copy")));
}
async function exportStats(S, copy) {
  const data = JSON.stringify({ app: "mandapp-studio-stats", version: 1, exported: new Date().toISOString(), listen: S.listen, pairs: await pairStats(),
    attempts: S.atts.slice(-300).map(a => ({ t: a.t, zh: a.zh })) });
  if (copy === "app") { try { await importPron(JSON.parse(data)); location.hash = "statistik"; } catch (e) { console.warn(e); toast(T("Could not send")); } return; }
  if (copy) { try { await navigator.clipboard.writeText(data); toast(T("Copied")); } catch { toast(T("Could not copy")); } return; }
  const file = new File([data], "skuggning-statistik.json", { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Mandapp pronunciation stats" }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = h("a", { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove();
}

let TP = null;
async function tonparData() { if (TP) return TP; TP = await (await fetch("audio/tonpar.json")).json(); return TP; }
const pairKey = py => { const s = MA.parsePinyin(py); return s.length === 2 ? "" + s[0].tone + s[1].tone : null; };
const pairLabel = k => k[0] + "+" + (k[1] === "5" ? "0" : k[1]);
// a small picture of each tone's pitch contour (Chao numbers: 1 = 55, 2 = 35, 3 = 214, 4 = 51, neutral = short dot), coloured like the tone
const TONE_PATH = { 1: "M3 4H21", 2: "M3 11L21 4", 3: "M3 12C7 21 12 21 21 6", 4: "M3 4L21 18" };
function toneIcon(t) {
  t = +t === 0 ? 5 : +t; const sp = document.createElement("span"); sp.className = "tn t" + t; sp.setAttribute("aria-hidden", "true");
  sp.innerHTML = '<svg viewBox="0 0 24 22" width="1.6em" height="1.45em">' + (t === 5 ? '<circle cx="12" cy="15" r="3" fill="currentColor"/>' : '<path d="' + TONE_PATH[t] + '" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>') + "</svg>";
  return sp;
}
const pairIcon = k => h("span", { class: "tnpair" }, toneIcon(k[0]), toneIcon(k[1]));
// a tone answer button's face: the contour plus a small number
const toneFace = t => [toneIcon(t), h("small", null, t === 5 ? "0" : String(t))];
async function pairStats() {
  // Ear training only: spoken tone pairs are not judged automatically (the analysis was not reliable).
  const L = await getListenStats(); return { listen: L.tp || {} };
}
const tpAudio = new Audio();   // Tatoeba previews in the library

/* ---------- Tatoeba ---------- */
let TQ = null;
async function tatoebaPack() { if (TQ) return TQ; try { const r = await fetch("audio/tatoeba.json"); TQ = r.ok ? await r.json() : []; } catch { TQ = []; } return TQ; }
function tqRow(x, local) {
  const play = () => { tpAudio.src = local ? "audio/tatoeba/" + x.audio : x.audioUrl; tpAudio.play().catch(() => toast(T("Could not play"))); };
  return h("div", { class: "item" },
    h("div", { style: "min-width:0;flex:1" }, h("div", null, rb(x.zh, x.pinyin)), x.en || x.sv ? h("div", { class: "note" }, x.en || x.sv) : null,
      h("div", { class: "note", style: "font-size:.7rem" }, T("Audio:") + " ", h("a", { href: x.attribution, target: "_blank", rel: "noopener" }, x.author || "Tatoeba"), " · " + (x.licence || ""))),
    h("div", { class: "row", style: "flex:none" }, h("button", { class: "chip", "aria-label": "Listen", onclick: play }, "▶"),
      h("button", { class: "chip", onclick: async () => { const it = await tqItem(x, local); if (it) { await selectItem(it.id); location.hash = "ova"; } } }, "Shadow")));
}
async function tqItem(x, local) {
  let it = ITEMS.find(i => i.zh === x.zh);
  if (!it) it = { id: uid(), zh: x.zh, pinyin: x.pinyin, sv: x.en || x.sv || "", audio: null, added: Date.now(), source: "tatoeba", credit: (x.author || "") + " " + (x.licence || "") + " " + (x.attribution || "") };
  if (!it.audio) { try { const r = await fetch(local ? "audio/tatoeba/" + x.audio : x.audioUrl); if (r.ok) it.audio = await r.blob(); } catch { } if (!it.audio) toast(T("The audio could not be fetched, the phrase is saved without native audio")); }
  await DB.put("items", it); await loadItems(); return ITEMS.find(i => i.id === it.id);
}
function parseTatoebaPinyin(s, n) { for (const t of s.transcriptions || []) { let txt = (t.text || "").toLowerCase().replace(/u:/g, "v").replace(/\[[^|\]]*\|([^\]]*)\]/g, "$1"); const m = txt.match(/[a-zü:v]+[1-5]/g) || []; if (m.length === n) return m.join(" "); } return null; }
async function tqSearch() {
  const q = $("#tqQ").value.trim(); const list = $("#tqList"); const note = $("#tqNote"); list.replaceChildren();
  const pack = await tatoebaPack();
  const hits = q ? pack.filter(x => x.zh.includes(q)) : pack.slice().sort(() => Math.random() - 0.5);
  note.textContent = pack.length ? (q ? T("{a} of {b} saved sentences contain «{q}».", { a: hits.length, b: pack.length, q }) : T("{n} saved sentences. Showing 20 at random.", { n: pack.length })) : T("No saved sentences yet.");
  hits.slice(0, 20).forEach(x => list.append(tqRow(x, true)));
  if (q && hits.length < 5) {
    const more = h("button", { class: "btn", onclick: async () => { more.disabled = true; more.textContent = T("Searching…"); await tqLive(q, list); more.remove(); } }, "Search for more directly on Tatoeba");
    list.append(more);
  }
}
async function tqLive(q, list) {
  const url = "https://api.tatoeba.org/v1/sentences?" + new URLSearchParams({ lang: "cmn", q, has_audio: "yes", sort: "relevance", limit: "20", include: "audios,transcriptions", showtrans: "all" });
  try {
    const r = await fetch(url); const j = await r.json(); let n = 0;
    for (const s of j.data || []) {
      const chars = [...(s.text || "")].filter(c => /[\u3400-\u9fff]/.test(c)); const py = parseTatoebaPinyin(s, chars.length);
      const a = (s.audios || []).find(a => (a.license || a.licence || "").trim()); if (!py || !a) continue;
      if (s.script === "Hant") { const alt = (s.transcriptions || []).find(t => t.type === "altscript" && t.script === "Hans"); if (alt && alt.text) s.text = alt.text; }
      const tr = {}; (s.translations || []).forEach(t => { if ((t.lang === "eng" || t.lang === "swe") && !tr[t.lang]) tr[t.lang] = t.text; });
      list.append(tqRow({ zh: s.text, pinyin: py, en: tr.eng || "", sv: tr.swe || "", author: a.author, licence: a.license || a.licence, attribution: a.attribution_url, audioUrl: a.download_url || "https://api.tatoeba.org/v1/audios/" + a.id + "/file" }, false)); n++;
    }
    if (!n) list.append(h("div", { class: "note" }, "No more sentences with free audio were found."));
  } catch (e) { list.append(h("div", { class: "note" }, "Could not reach Tatoeba directly from the browser. The saved sentences still work.")); }
}
{ const card = $("#tqCard"); if (card) card.hidden = !nativeOn("tatoeba"); }   // the Tatoeba search adds sentences with their native audio
$("#tqBtn").onclick = tqSearch; $("#tqQ").addEventListener("keydown", e => { if (e.key === "Enter") tqSearch(); });
const isSentence = it => [...it.zh].filter(c => /[\u3400-\u9fff]/.test(c)).length > 4 || /[，。！？、,.!?]/.test(it.zh);
function sentencesWith(q) { return bankItems().filter(i => i.zh.includes(q) && i.zh !== q); }
function sentRow(it) { return h("button", { class: "item", style: "text-align:left;width:100%", onclick: () => { selectItem(it.id); $("#sentHits").replaceChildren(); window.scrollTo({ top: 0, behavior: "smooth" }); } }, h("div", { style: "min-width:0;flex:1" }, h("div", null, rb(it.zh, it.pinyin)), it.sv ? h("div", { class: "note" }, it.sv) : null), h("span", { class: "chip" }, "Practice")); }
function showSentHits(q) {
  const box = $("#sentHits"); box.replaceChildren(); if (!q) return;
  const hits = sentencesWith(q);
  if (hits.length < 30 && srvIn() && !showSentHits.asked.has(q)) { showSentHits.asked.add(q); srvWord(q).then(r => { if (r.length && $("#sentQ").value.trim() === q) showSentHits(q); }); }
  box.append(h("div", { class: "row", style: "justify-content:space-between" }, h("b", null, hits.length ? T.n("{n} sentence with {w}", "{n} sentences with {w}", hits.length, { w: q }) : T("No sentences contain {w}", { w: q })), h("button", { class: "chip", onclick: () => { box.replaceChildren(); $("#sentQ").value = ""; } }, "Close")));
  hits.slice(0, 30).forEach(it => box.append(sentRow(it)));
}
showSentHits.asked = new Set();
$("#sentQ").addEventListener("input", () => { clearTimeout(window._sq); window._sq = setTimeout(() => showSentHits($("#sentQ").value.trim()), 250); });
$("#voiceBtn").onclick = openVoiceSheet;
function setSpeed(r) { if (!["1", "0.75", "0.5"].includes(String(r))) r = "1"; $("#speed").value = String(r); audioEl.playbackRate = +r; try { localStorage.setItem("studio-speed", r); } catch { } const sc = $("#speedChip"); if (sc) { sc.textContent = r + "×"; sc.classList.toggle("on", r !== "1"); sc.setAttribute("aria-label", T("Speed {r}×, tap to change", { r })); } }
$("#speedChip").onclick = () => { const order = ["1", "0.75", "0.5"]; setSpeed(order[(order.indexOf($("#speed").value) + 1) % 3]); };
/* ---------- how much text the player shows (staged shadowing) ----------
   steps: hidden until your first take, then characters + meaning, pinyin after the second take. Tap the sentence to peek.
   Default: pinyin off from HSK 3 (characters + meaning), everything below. */
const TXT_MODES = [["steps", "Text: step by step"], ["hide", "Text: hidden"], ["zh", "Text: characters"], ["zhsv", "Text: characters + meaning"], ["all", "Text: everything"]];
let TXT = null, TXT_PEEK = false;
function txtMode() {
  if (TXT) return TXT;
  try { const v = localStorage.getItem("shadow-text"); if (TXT_MODES.some(m => m[0] === v)) return (TXT = v); } catch { }
  let band = 4; try { band = window.Mandapp && Mandapp.level ? Mandapp.level.get().band : 4; } catch { }
  return band >= 3 ? "zhsv" : "all";
}
function applyText() {
  const card = document.querySelector("#v-ova .sentcard"); if (!card) return;
  const m = txtMode(); const n = TAKES.length;
  const ov = STEP.cur === 1 ? "all" : STEP.cur >= 2 ? "hide" : null;
  const eff = TXT_PEEK || !CUR ? "all" : ov || (m === "steps" ? (n === 0 ? "hide" : n === 1 ? "zhsv" : "all") : m);
  card.dataset.txt = eff;
  const c = $("#txtChip"); if (c) { const lbl = (TXT_MODES.find(x => x[0] === m) || TXT_MODES[4])[1]; c.textContent = T(lbl); c.classList.toggle("on", m !== "all"); c.setAttribute("aria-label", T("{m}, tap to change", { m: T(lbl) })); }
}
function setTxt(m) { TXT = m; TXT_PEEK = false; try { localStorage.setItem("shadow-text", m); } catch { } applyText(); }
$("#txtChip").onclick = () => { const i = TXT_MODES.findIndex(x => x[0] === txtMode()); setTxt(TXT_MODES[(i + 1) % TXT_MODES.length][0]); };
document.querySelector("#v-ova .sentcard").addEventListener("click", () => { if (!CUR) return; TXT_PEEK = !TXT_PEEK; applyText(); });
{ let r = "1"; try { r = localStorage.getItem("studio-speed") || "1"; } catch { } setSpeed(r); };
$("#randSent").onclick = () => { const S = practiceItems().filter(isSentence); if (S.length) selectItem(pickInterest(S).id); };
async function renderRelated() {
  const box = $("#related"); box.replaceChildren(); if (!CUR || isSentence(CUR)) return;
  const hits = sentencesWith(CUR.zh).slice(0, 6); if (!hits.length) return;
  box.append(h("details", { class: "card" }, h("summary", null, T.n("{n} sentence with {w}", "{n} sentences with {w}", hits.length, { w: CUR.zh })), h("div", { class: "stack", style: "margin-top:8px" }, hits.map(sentRow))));
}

/* ---------- studio: steps, measurements per syllable, focus list ---------- */
// Optional steps for one sentence (staged shadowing): listen without text, shadow with text, without text, and a cold take
// without hearing the voice first. Tapping a step turns it on; each take moves on to the next step. Nothing is graded.
const STEPS = [["Listen", "Listen twice without text"], ["With text", "Shadow with the text"], ["Without text", "Shadow without the text"], ["Cold take", "Say it without hearing the voice first"]];
function resetSteps() { if (!CUR || STEP.id !== CUR.id) Object.assign(STEP, { id: CUR ? CUR.id : null, cur: -1, done: [] }); renderSteps(); }
function renderSteps() {
  const row = $("#stepRow"); if (!row) return; row.replaceChildren();
  STEPS.forEach(([lbl, tip], i) => row.append(h("button", { type: "button", class: "chip" + (STEP.cur === i ? " cur" : "") + (STEP.done.includes(i) ? " done" : ""), title: T(tip), "aria-pressed": STEP.cur === i ? "true" : "false", onclick: () => setStep(i) }, (i + 1) + " " + T(lbl))));
}
async function setStep(i) {
  if (STEP.cur === i) { STEP.cur = -1; renderSteps(); applyText(); return; }
  STEP.cur = i; renderSteps(); applyText();
  if (i === 0) {
    if (CONT.on) contStop(); for (let r = 0; r < 2 && STEP.cur === 0; r++) { await playNativeP(); await new Promise(z => setTimeout(z, 500)); }
    if (STEP.cur === 0) { STEP.done.push(0); STEP.cur = 1; renderSteps(); applyText(); }
  }
  if (i === 3) contStatus(T("Cold take: the voice does not play first. Tap and say it from memory."));
}
function stepAfterTake() {
  if (STEP.cur < 1) return;
  if (!STEP.done.includes(STEP.cur)) STEP.done.push(STEP.cur);
  if (STEP.cur < 3) STEP.cur++;
  renderSteps(); applyText();
}
function renderFocusNote(syls, tones) {
  const e = $("#focusNote"); if (!e) return;
  if (!FOCUS_KS || !FOCUS_KS.length) { e.hidden = true; return; }
  const chars = [...CUR.zh].filter(c => /[㐀-鿿]/.test(c)); const k = FOCUS_KS[0];
  const part = j => (chars[j] || "") + " " + MA.marked(syls[j].syl, tones[j]);
  e.textContent = T("Focus: {f}", { f: PF.label(PASS.focus) }) + " · " + (k > 0 && PASS.focus[0] !== "i" ? part(k - 1) + " → " : "") + part(k);
  e.hidden = false;
}
const saveFocus = () => DB.put("kv", FOC, "pfocus").catch(() => { });
// measure the selected take against the voice, per syllable; needs exact syllables for both
function updateMeasure() {
  const take = TAKES[TAKE_SEL];
  if (take && NATIVE && SYL.on && NATIVE.seg && take.pt.seg && CUR) {
    const { syls, tones } = curT();
    if (!take.m) take.m = PF.measure(NATIVE, NATIVE.seg.bounds, take.pt, take.pt.seg.bounds, tones);
    if (take.m && !take.observed && take.itemId === CUR.id) { take.observed = true; PF.observe(FOC, syls, tones, take.m); saveFocus(); }
  }
  renderDiff();
}
const semi = v => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v)) ;
function moveWords(v) { if (v == null) return T("could not be measured"); const r = Math.round(Math.abs(v)); if (r < 2) return T("stayed level"); return v > 0 ? T.n("rose {n} semitone", "rose {n} semitones", r) : T.n("fell {n} semitone", "fell {n} semitones", r); }
const heightWord = v => v == null ? "–" : v >= 3.7 ? T("high") : v <= 2.3 ? T("low") : T("middle");
function renderDiff() {
  const box = $("#diffBox"); if (!box) return; box.replaceChildren();
  const take = TAKES[TAKE_SEL]; if (!CUR || !take) return;
  if (!SYL.on) {
    if (!window.MAL) return;
    let no = false; try { no = sessionStorage.getItem("pf-noask") === "1"; } catch { }
    if (!no) box.append(h("div", { class: "diffline" }, T("Exact syllables give you measurements per syllable and fill your focus list. The model downloads once (116 MB)."),
      h("div", { class: "row", style: "margin-top:6px" }, h("button", { type: "button", class: "btn primary", onclick: () => setSyl(true) }, T("Turn on exact syllables")), h("button", { type: "button", class: "btn", onclick: () => { try { sessionStorage.setItem("pf-noask", "1"); } catch { } renderDiff(); } }, T("Not now")))));
    return;
  }
  if (!take.m) { box.append(h("div", { class: "diffline" }, h("small", null, NATIVE ? T("Measuring syllable by syllable…") : T("There is no voice to compare with.")))); return; }
  const { syls, tones, chars } = curT(); const big = PF.biggest(take.m);
  if (big) {
    const k = big.k;
    box.append(h("button", { type: "button", class: "diffline big", onclick: () => openSyl(k) },
      h("small", null, T("Biggest difference")),
      h("span", null, h("b", { class: "zh" }, chars[k] || ""), " ", h("span", { class: "t" + tones[k] }, MA.marked(syls[k].syl, tones[k])), ": " + T("you {a}, the voice {b}.", { a: moveWords(big.moveU), b: moveWords(big.moveN) })),
      h("small", null, T("A measurement, not a verdict. Tap for details."))));
  } else box.append(h("div", { class: "diffline" }, T("No large pitch differences in this take."), h("small", null, T("Tap a syllable for details."))));
  box.append(h("div", { class: "sylchips", role: "group", "aria-label": T("Syllables") }, take.m.map(s => h("button", { type: "button", class: (SEL_K === s.k ? "on" : "") + (s.ok && s.rms >= PF.BIG ? " far" : ""), "aria-pressed": SEL_K === s.k ? "true" : "false", onclick: () => openSyl(s.k) }, chars[s.k] || "·"))));
  if (SEL_K != null && take.m[SEL_K]) box.append(sylDetail(take.m[SEL_K], syls, tones, chars));
}
function openSyl(k) { SEL_K = SEL_K === k ? null : k; renderDiff(); drawMimic(); }
function sylDetail(s, syls, tones, chars) {
  const k = s.k, info = MA.sylInfo(syls[k].syl, tones[k]);
  const toneName = tones[k] === 5 ? T("neutral tone") : T("tone {n}", { n: tones[k] });
  const prev = k > 0 ? T("After {c} {p}", { c: chars[k - 1] || "", p: MA.marked(syls[k - 1].syl, tones[k - 1]) }) : T("First syllable");
  const row = (l, a, b) => h("tr", null, h("td", null, l), h("td", null, a), h("td", null, b));
  const keys = PF.keysFor(syls, tones, k); const drill = keys.find(x => x[0] === "x") || keys.find(x => x[0] === "t") || keys.find(x => x[0] === "i");
  return h("div", { class: "card syldet stack", style: "gap:6px" },
    h("div", null, h("b", { class: "zh", style: "font-size:1.3rem" }, chars[k] || ""), " ", h("b", { class: "t" + tones[k] }, MA.marked(syls[k].syl, tones[k])), " · " + toneName),
    h("div", { class: "note" }, prev),
    h("table", null, h("thead", null, h("tr", null, h("th", null, ""), h("th", null, T("You")), h("th", null, T("Voice")))),
      h("tbody", null,
        row(T("Pitch movement"), moveWords(s.moveU), moveWords(s.moveN)),
        row(T("Height in the voice's range"), heightWord(s.levelU), heightWord(s.levelN)),
        row(T("Length"), s.durU + " ms", s.durN + " ms"))),
    s.ok ? h("div", { class: "note" }, T("Difference between the two curves: {d} (about 0.7 is typical for syllables a native speaker heard as right).", { d: (Math.round(s.rms * 10) / 10).toString() })) : null,
    info.iniTip ? h("div", { class: "note" }, info.ini + ": " + T(info.iniTip)) : null,
    info.traps && info.traps.length ? h("div", null, info.traps.map(x => h("span", { class: "tag warn" }, T(x)))) : null,
    h("div", { class: "row" },
      h("button", { type: "button", class: "btn", onclick: () => markSyl(k) }, T("Felt wrong → focus list")),
      drill ? h("button", { type: "button", class: "btn", onclick: () => startFocus(drill) }, T("Practise this transition")) : null));
}
function markSyl(k) {
  if (!CUR) return; const { syls, tones } = curT(); const keys = PF.keysFor(syls, tones, k); if (!keys.length) { toast(T("Nothing to add for this syllable")); return; }
  FOC.marks = (FOC.marks || []).concat([{ t: Date.now(), keys, zh: CUR.zh, syl: MA.marked(syls[k].syl, tones[k]), k }]).slice(-300); saveFocus();
  toast(T("Added to your focus list"));
}
// a short drill for one key: native sentences that contain it (exact first, then the broader tone pair)
async function startFocus(key) {
  await READY; const lv = window.Mandapp && Mandapp.level; const fits = lv ? zh => { try { return lv.fits(zh); } catch { return true; } } : null;
  let hits = PF.findSentences(sentencePool(), key, fits);
  if (hits.length < 4 && PF.broader(key)) { const seen = new Set(hits.map(x => x.item.id)); hits = hits.concat(PF.findSentences(sentencePool(), PF.broader(key), fits).filter(x => !seen.has(x.item.id))); }
  hits = hits.slice(0, 8); if (!hits.length) { toast(T("No sentence with this word yet. Try another word.")); return; }
  FOCUS_MAP = {}; for (const x of hits) FOCUS_MAP[x.item.id] = x.ks;
  startList(hits.map(x => x.item.id), PF.label(key), null, key);
}
async function renderFocus() {
  const box = $("#shFocus"); if (!box) return;
  if (!SK_READY) { box.replaceChildren(h("div", { class: "note" }, "Loading sentences…")); return; }
  const tests = await getTests(); const list = PF.focusList(FOC, tests, 6); box.replaceChildren();
  const why = f => [f.self ? T.n("you marked it {n} time", "you marked it {n} times", f.self) : null, f.nat ? T("native check: {a} of {b} wrong", { a: f.nat, b: f.natN }) : null, f.n >= 10 ? T("large pitch difference in {a} of {b} syllables", { a: f.big, b: f.n }) : null].filter(Boolean).join(" · ");
  const tag = f => h("span", { class: "ftag " + f.src }, T(f.src === "self" ? "yours" : f.src === "native" ? "checked" : "measured"));
  const count = f => { let n = PF.findSentences(sentencePool(), f.key).length; if (n < 4 && PF.broader(f.key)) n += PF.findSentences(sentencePool(), PF.broader(f.key)).length; return n; };
  if (!list.length) {
    box.append(h("div", { class: "card stack" }, h("b", null, T("Your focus list is empty")),
      h("div", { class: "note" }, T("It fills up as you practise: syllables you mark as felt wrong, your native-checked test recordings, and pitch differences measured over many takes. Single takes are never judged; only what keeps coming back ends up here.")),
      !SYL.on && window.MAL ? h("button", { type: "button", class: "btn", onclick: () => { setSyl(true); renderFocus(); } }, T("Turn on exact syllables")) : null));
  } else {
    const f = list[0]; const n = count(f);
    box.append(h("div", { class: "card focushero stack", style: "gap:6px" }, h("small", { class: "note" }, T("Next exercise · from your focus list")),
      h("div", { class: "frow" }, h("b", { class: "grow", style: "font-size:1.1rem", "data-noi18n": "" }, f.label), tag(f)),
      h("div", { class: "note" }, why(f)),
      h("button", { type: "button", class: "btn primary block", onclick: () => startFocus(f.key) }, T.n("Start · {n} sentence", "Start · {n} sentences", Math.min(8, n)))));
    if (list.length > 1) box.append(h("span", { class: "lbl" }, T("Focus list")));
    for (const g of list.slice(1)) box.append(h("div", { class: "card frow" }, h("div", { class: "grow" }, h("b", { "data-noi18n": "" }, g.label), h("div", { class: "note" }, why(g))), tag(g),
      h("button", { type: "button", class: "chip", onclick: () => startFocus(g.key) }, T("Practise")),
      h("button", { type: "button", class: "chip", "aria-label": T("Done with this"), title: T("Done with this: hide it until it comes back"), onclick: () => { FOC.done = FOC.done || {}; FOC.done[g.key] = Date.now(); if (FOC.obs) delete FOC.obs[g.key]; saveFocus(); renderFocus(); } }, "✓")));
  }
  box.append(h("div", { class: "note", style: "padding:0 4px" }, T("Pick a recording or a text under Saved or Explore and practise it as long as you like. Tap once in the player: the voice plays, a beep, you speak, and it stops when you go quiet.")));
}
// tap a syllable on the curve for its measurements (not while tracing)
$("#live").addEventListener("click", e => {
  if (typeof TRACE !== "undefined" && TRACE.on) return; const M = MIMIC; const take = TAKES[TAKE_SEL]; if (!M || !M.slots || !take || !take.m) return;
  const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left; const k = M.slots.findIndex(([a, w]) => x >= a && x < a + w); if (k >= 0) openSyl(k);
});

/* ---------- free practice and history ---------- */
// Shadow is free practice: you pick a recording or a text and practise it as long as you like. There is no grade and no
// schedule. Every sentence you record at least once is written to the history: the day log (k "shadow", no grade), the
// activity counter (week targets) and kv "shhist" ({ id: { t: last time, n: times, takes } }) for the Recent list.
let HIST = {}; let SK_READY = false;
const PASS = { on: false, kind: "list", ids: [], done: [], title: "" };
const curView = () => location.hash.slice(1).split("?")[0] || "skugga";
const todayKey = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return +d; };
const sentencePool = () => bankItems();
function learningWords() {
  if (typeof STATE === "undefined") return [];
  return [...STATE.words.values()].filter(w => !w.suspended && w.card && (w.card.state === 1 || w.card.state === 3 || (w.card.state === 2 && (w.card.stability || 0) < 21))).map(w => w.hanzi).filter(Boolean);
}
// called for every take: the first take on a sentence since it was opened counts as one shadowed sentence
function noteTake(take) {
  if (!CUR) return; const t = take.t || Date.now(); const id = CUR.id;
  const o = HIST[id] || (HIST[id] = { t: 0, n: 0, takes: 0 }); o.takes = (o.takes || 0) + 1;
  if (take.n === 1) {
    o.n = (o.n || 0) + 1; o.t = t;
    try { Store.appendLog({ k: "shadow", h: CUR.zh, src: isTts(CUR) ? "tts" : "native", t }); } catch { }
    try { Mandapp.activity.record("shadow"); } catch { }
    if (PASS.on && PASS.ids.includes(id) && !PASS.done.includes(id)) { PASS.done.push(id); renderDots(); }
  }
  DB.put("kv", HIST, "shhist").catch(() => { });
}
// shadow a given list of sentence ids (e.g. native sentences with a grammar pattern)
function countWith(word) { if (!word) return 0; return sentencePool().filter(i => i.zh.includes(word) && i.zh !== word).length; }
async function startTopic(words, title) {
  await READY;
  const pool = sentencePool(); const scored = pool.map(i => [words.filter(w => w && i.zh.includes(w)).length, i]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]);
  const ids = scored.slice(0, 15).map(x => x[1].id);
  if (!ids.length) { toast(T("No sentences contain these words yet")); return; }
  startList(ids, title || T("Topic"));
}
function renderDots() {
  const box = $("#passDots"); if (!box) return; box.replaceChildren(); box.removeAttribute("aria-label");
  const nav = $("#navRow"); if (nav) nav.hidden = !PASS.on;
  if (!PASS.on) { box.append(h("span", { class: "note" }, T("Free practice"))); return; }
  const n = PASS.ids.length; const i = CUR ? PASS.ids.indexOf(CUR.id) : -1;
  const pos = $("#navPos"); if (pos) pos.textContent = T("{a} of {b}", { a: i + 1, b: n });
  const nx = $("#navNext"); if (nx) nx.textContent = i >= n - 1 ? T("Done") : T("Next ›");
  const pv = $("#navPrev"); if (pv) pv.disabled = i <= 0;
  if (n > 24) { box.append(h("span", { class: "note" }, PASS.title + " · " + T("{a} of {b}", { a: i + 1, b: n }))); return; }
  PASS.ids.forEach(id => box.append(h("i", { class: CUR && CUR.id === id ? "n" : PASS.done.includes(id) ? "d" : "" })));
  box.setAttribute("aria-label", PASS.title + ": " + T("{a} of {b}", { a: i + 1, b: n }));
}
// in a list you move on when you want to: ‹ and Next ›; nothing is graded
async function passStep(d) {
  if (!PASS.on || !CUR) return;
  if (CONT.on) contStop(); if (REC.on) stopRec();
  const i = PASS.ids.indexOf(CUR.id); const k = i + d;
  if (k < 0) return;
  if (k >= PASS.ids.length) { PASS.on = false; toast(T("Done: {t}", { t: PASS.title })); location.hash = "skugga"; return; }
  await selectItem(PASS.ids[k]); renderDots();
}
$("#navPrev").onclick = () => passStep(-1);
$("#navNext").onclick = () => passStep(1);
// Shadow start: two tabs. Pick one thing and practise it as long as you like; nothing is scheduled or graded.
//   Saved = your own lists: recently practised, your texts (own, generated, scene dialogues), your phrases, topics, words
//   Explore = anything: write or generate a text (Azure voice), or search and pick in the sentence bank
let SHTAB = "focus"; try { SHTAB = localStorage.getItem("shadow-tab2") || "focus"; } catch { }
function renderStart() {
  if (!["focus", "mine", "free"].includes(SHTAB)) SHTAB = "focus";
  document.querySelectorAll("#shTabs .chip").forEach(b => { const on = b.dataset.t === SHTAB; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
  $("#shFocus").hidden = SHTAB !== "focus"; $("#shMine").hidden = SHTAB !== "mine"; $("#shFree").hidden = SHTAB !== "free";
  if (SHTAB === "focus") renderFocus();
  if (SHTAB === "mine") renderMine();
  if (SHTAB === "free") { if (window.Mandapp && Mandapp.shadowTexts) Mandapp.shadowTexts.render(); renderFree(); }
}
document.querySelectorAll("#shTabs .chip").forEach(b => b.onclick = () => { SHTAB = b.dataset.t; try { localStorage.setItem("shadow-tab2", SHTAB); } catch { } renderStart(); });
async function startList(ids, title, first, focus) {
  await READY; ids = (ids || []).filter(id => ITEMS.some(i => i.id === id));
  if (!ids.length) { toast(T("No sentences contain these words yet")); return; }
  Object.assign(PASS, { on: true, kind: "list", ids: ids.slice(), done: [], title, focus: focus || null });
  location.hash = "ova"; await selectItem(first && ids.includes(first) ? first : ids[0]); renderDots(); prefetch(ids.slice(1).map(id => ITEMS.find(i => i.id === id)).filter(Boolean));
}
function freeItem(it) { if (!it) return; PASS.on = false; PASS.focus = null; location.hash = "ova"; selectItem(it.id).then(renderDots); }
function listRow(icon, name, sub, n, go, extra) {
  return h("div", { class: "hrow2" }, h("button", { type: "button", class: "hrowbtn", style: "display:flex;align-items:center;gap:8px", onclick: go }, h("span", { class: "zh", style: "color:var(--accent);font-family:var(--han)", "data-noi18n": "" }, icon), h("span", { style: "min-width:0;overflow:hidden;text-overflow:ellipsis" }, h("b", null, name), sub ? h("small", null, " · " + sub) : null), h("span", { class: "cnt", style: "margin-left:auto" }, String(n))), extra || null);
}
// Saved: one list of everything you have saved (phrases from scenes and the word bank, your own and generated texts,
// sentences you practised recently). Filter with the chips or the search box and tap any line to shadow it; ▶ plays the list in order.
let SAVED_F = "all", SAVED_Q = "";
function savedGroups() {
  const byAdded = a => a.sort((x, y) => (y.added || 0) - (x.added || 0));
  const byId = new Map(ITEMS.map(i => [i.id, i]));
  const recent = Object.entries(HIST).filter(([id, o]) => o.t && byId.has(id)).sort((a, b) => b[1].t - a[1].t).slice(0, 50).map(([id]) => byId.get(id));
  const g = [
    { k: "all", label: T("All"), items: [] },
    { k: "phrases", label: T("My phrases"), items: byAdded(ITEMS.filter(i => i.source === "mandapp" || i.source === "manuell")) },
    { k: "recent", label: T("Recently practised"), items: recent }
  ];
  for (const t of textSets(20)) g.push({ k: "set:" + t.set, label: t.title, set: t.set, items: t.items.slice().sort((a, b) => a.added - b.added) });
  const seen = new Set(); for (const x of g.slice(1)) for (const it of x.items) if (!seen.has(it.id)) { seen.add(it.id); g[0].items.push(it); }
  return g.filter(x => x.k === "all" || x.items.length);
}
function renderMine() {
  const box = $("#homeLists"); if (!box) return; box.replaceChildren();
  if (!SK_READY) { box.append(h("div", { class: "note" }, "Loading sentences…")); return; }
  const groups = savedGroups(); let cur = groups.find(x => x.k === SAVED_F) || groups[0]; SAVED_F = cur.k; const title = cur.k === "all" ? T("Saved") : cur.label;
  if (!groups[0].items.length) {
    box.append(h("div", { class: "card note" }, "Nothing saved yet. Phrases from scenes and the word bank, texts you write or generate under Explore, and sentences you practise show up here."));
  } else {
    const chips = h("div", { class: "row savedchips" }, groups.map(x => h("button", { type: "button", class: "chip" + (x.k === SAVED_F ? " on" : ""), "aria-pressed": x.k === SAVED_F ? "true" : "false", onclick: () => { SAVED_F = x.k; renderMine(); } }, h("span", { "data-noi18n": x.set ? "" : null }, x.label), " ", h("small", null, String(x.items.length)))));
    const q = h("input", { type: "search", value: SAVED_Q, placeholder: T("Search your saved phrases"), "aria-label": T("Search your saved phrases"), style: "flex:1;min-width:0" });
    const list = h("div", { class: "card savedlist" });
    const draw = () => {
      const v = SAVED_Q.trim().toLowerCase();
      const items = cur.items.filter(i => !v || i.zh.includes(v) || (i.sv || "").toLowerCase().includes(v) || (i.pinyin || "").toLowerCase().includes(v));
      list.replaceChildren();
      if (!items.length) { list.append(h("div", { class: "note" }, T("No saved phrases match"))); return; }
      items.slice(0, 200).forEach((it, k) => list.append(h("button", { type: "button", class: "srow", onclick: () => startList(items.map(x => x.id), title, it.id) },
        rb(it.zh, it.pinyin), h("small", null, (it.sv || "") + (HIST[it.id] && HIST[it.id].n ? " · " + T.n("practised {n} time", "practised {n} times", HIST[it.id].n) : "")))));
      play.disabled = !items.length; play.onclick = () => startList(items.map(x => x.id), title);
    };
    q.oninput = () => { SAVED_Q = q.value; draw(); };
    const play = h("button", { class: "btn primary", type: "button" }, T("▶ Shadow all"));
    const del = cur.set ? h("button", { class: "btn", type: "button", onclick: async ev => { const b = ev.currentTarget; if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = T("Delete this text?"); return; } await deleteSet(cur.set); SAVED_F = "all"; renderMine(); } }, T("Delete")) : null;
    box.append(chips, h("div", { class: "row" }, q, play, del), list);
    draw();
  }
  renderTopicLists(box);
  box.append(h("a", { class: "btn block", href: "#bibliotek", style: "text-decoration:none;text-align:center" }, T("Library: all phrases, import, Tatoeba")));
}
function renderFree() {
  const box = $("#freeSearch"); if (!box) return;
  const nat = nativeOn();
  const q = h("input", { type: "search", placeholder: T(nat ? "Search the native recordings, e.g. 银行" : "Containing a word, e.g. 银行"), "aria-label": T(nat ? "Search the native recordings" : "New sentence containing a word"), style: "flex:1;min-width:0" });
  const hits = h("div", { class: "stack", style: "gap:4px" });
  const asked = new Set(); const run = () => { const v = q.value.trim(); hits.replaceChildren(); if (!v) return; const r = bankItems().filter(i => i.zh.includes(v)).slice(0, 20); let wait = false; if (r.length < 20 && srvIn() && !asked.has(v)) { asked.add(v); wait = true; srvWord(v).then(x => { if (q.value.trim() === v && (x.length || !r.length)) run(); }); } if (!r.length) { hits.append(h("div", { class: "note" }, T(wait ? "Finding sentences…" : "No sentence with this word yet. Try another word."))); return; } r.forEach(it => hits.append(h("button", { type: "button", class: "hrowbtn", style: "text-align:left", onclick: () => freeItem(it) }, h("span", { class: "zh" }, it.zh), it.sv ? h("small", null, " · " + it.sv) : null))); };
  q.oninput = () => { clearTimeout(q._t); q._t = setTimeout(run, 200); };
  const rnd = h("button", { class: "btn", type: "button", onclick: () => { const lv = window.Mandapp && Mandapp.level; const all = sentencePool(); const fit = lv ? all.filter(i => lv.fits(i.zh)) : []; const P = fit.length ? fit : all; if (P.length) freeItem(pickInterest(P)); } }, nat ? "Random native" : "Random sentence");
  box.replaceChildren(h("span", { class: "lbl" }, nat ? T("Native recordings ({n})", { n: sentencePool().length }) : T("New sentence")), nat ? h("div", { class: "row" }, q, rnd) : h("div", { class: "stack", style: "gap:8px" }, q, rnd), hits,
    nat ? null : h("div", { class: "note" }, T("Read by the Azure or Qwen voice, or the device voice without a key.")));
}
function renderTopicLists(lists) {
  let hist = []; try { hist = (STATE.profile.todayHistory || []).slice(0, 3); } catch { }
  const topics = hist.map(x => [x, (x.words || []).reduce((a, w) => a + countWith(w), 0)]).filter(x => x[1] > 0);
  if (topics.length) lists.append(h("div", { class: "hlist" }, h("span", { class: "lbl" }, "From your topics"),
    topics.map(([x]) => { const ids = new Set(sentencePool().filter(i => (x.words || []).some(w => i.zh.includes(w))).map(i => i.id)); return h("button", { class: "hrow", type: "button", onclick: () => startTopic(x.words || [], x.text) }, h("span", { style: "min-width:0" }, h("span", { style: "display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, x.text), h("small", null, x.date)), h("span", { class: "cnt" }, T.n("{n} sentence", "{n} sentences", ids.size))); })));
  const lw = [...new Set(learningWords())].map(w => [w, countWith(w)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (lw.length) lists.append(h("div", { class: "hlist" }, h("span", { class: "lbl" }, "Words you are learning"),
    lw.map(([w, c]) => { const e = typeof bestEntry === "function" ? bestEntry(w) : null; return h("a", { class: "hrow", href: "#ova?q=" + encodeURIComponent(w) }, h("span", null, rb(w, e ? e.p : "")), h("span", { class: "cnt" }, T.n("{n} sentence", "{n} sentences", c))); })));
}
window.SK_onVoice = () => { if (curView() === "skugga") renderStart(); };
function topicCount(words) { const ws = (words || []).filter(Boolean); return sentencePool().filter(i => ws.some(w => i.zh.includes(w) && i.zh !== w)).length; }
async function syncPron() {
  const S = await computeStats(); const L = S.listen || {};
  if (!S.atts.length && !Object.keys(L.tones || {}).length && !Object.keys(L.pairs || {}).length) return;   // tone results count too, not only recordings
  const o = { listen: S.listen, attempts: S.atts.slice(-300).map(a => ({ t: a.t, zh: a.zh })) };
  await importPron(o, true);
}
/* ---------- your own and generated texts (read by an Azure voice) ---------- */
// lines = [{ zh, pinyin?, sv?, voice?, style? }]. They are saved in the library (source "own"/"gen", one set per text) and
// shadowed as a session right away. Pinyin comes from the line or the dictionary.
function pinyinOf(zh) {
  try { const p = typeof sentencePinyin === "function" ? sentencePinyin(zh) : null; if (p) return p; } catch { }
  const out = [];
  for (const c of zh) { if (!/[㐀-鿿]/.test(c)) continue; const e = typeof bestEntry === "function" ? bestEntry(c) : null; out.push(e && e.p ? e.p.split(/\s+/)[0].toLowerCase() : "ma5"); }
  return out.join(" ");
}
const pinyinFits = (zh, p) => { try { return !!p && MA.parsePinyin(p).length === hanCount(zh); } catch { return false; } };
async function makeTextItems(lines, o) {
  o = o || {}; const set = o.set || uid(); const t0 = Date.now(); const out = [];
  if (typeof loadDict === "function") await loadDict().catch(() => { });
  for (let k = 0; k < lines.length; k++) {
    const x = lines[k]; const zh = String(x.zh || "").trim(); if (!zh || !hanCount(zh)) continue;
    let it = ITEMS.find(i => i.zh === zh && i.set === set) || (o.gen !== "listen" ? ITEMS.find(i => i.zh === zh && isTts(i) && i.gen !== "listen") : null);
    if (!it) it = { id: uid(), zh, audio: null, added: t0 + k };
    const py = String(x.pinyin || "").trim();
    Object.assign(it, { pinyin: pinyinFits(zh, py) ? py : (it.pinyin && pinyinFits(zh, it.pinyin) ? it.pinyin : pinyinOf(zh)), sv: x.sv || it.sv || "", tts: true, source: o.source || "own", set, setTitle: o.title || "", gen: o.gen || it.gen || "" });
    if (x.voice && (x.voice !== it.ttsVoice || (x.lang || "") !== (it.ttsLang || "") || (x.ins || "") !== (it.ttsIns || ""))) { it.ttsVoice = x.voice; it.ttsStyle = x.style || ""; it.ttsLang = x.lang || ""; it.ttsIns = x.ins || ""; it.audio = null; }
    else if (x.role && !it.ttsVoice) it.ttsRole = x.role;
    await DB.put("items", it); out.push(it);
  }
  await loadItems(); return out.map(i => ITEMS.find(x => x.id === i.id)).filter(Boolean);
}
// fetch the Azure audio for the next items in the background, so the session flows
async function prefetch(items) { for (const it of items.slice(0, 20)) { if (!it.audio) await ttsAudio(it); if (!(window.Mandapp && Mandapp.voice && Mandapp.voice.on())) return; } }
async function shadowTexts(lines, o) {
  await READY; o = o || {};
  const items = await makeTextItems(lines, o);
  if (!items.length) { toast(T("There is no Chinese text to shadow")); return []; }
  const title = o.title || T("Your text");
  Object.assign(PASS, { on: true, kind: "text", ids: items.map(i => i.id), done: [], title });
  location.hash = "ova"; await selectItem(items[0].id); renderDots(); prefetch(items.slice(1));
  return items;
}
// the latest own and generated texts, newest first: [{ set, title, source, items }]
function textSets(n) {
  const m = new Map();
  for (const it of ITEMS) if (it.set && it.gen !== "listen" && (it.source === "own" || it.source === "gen")) { if (!m.has(it.set)) m.set(it.set, { set: it.set, title: it.setTitle || it.zh.slice(0, 12), source: it.source, added: 0, items: [] }); const g = m.get(it.set); g.items.push(it); g.added = Math.max(g.added, it.added); }
  return [...m.values()].sort((a, b) => b.added - a.added).slice(0, n || 6);
}
async function deleteSet(set) { for (const it of ITEMS.filter(i => i.set === set)) await DB.del("items", it.id); await loadItems(); renderItemSel(); }
function startSet(set) { const g = textSets(99).find(x => x.set === set); if (!g) return; Object.assign(PASS, { on: true, kind: "text", ids: g.items.sort((a, b) => a.added - b.added).map(i => i.id), done: [], title: g.title }); location.hash = "ova"; selectItem(PASS.ids[0]).then(renderDots); prefetch(g.items.slice(1)); }
window.SK = { show, countWith, topicCount, startTopic, startList, syncPron, importText: (t, quiet) => importText(t, quiet), ready: () => SK_READY, shadowTexts, textSets, startSet, deleteSet,
  sayWord: (zh, rate) => playWord(zh), wordNative: () => !!WORD_SOURCE,
  // for modules (e.g. the placement test, grammar): the sentence bank (native recordings when switched on, otherwise text items
  // read by the Azure voice), and the audio as a Blob (null without native audio or an Azure key: then use the device voice)
  sentences: () => ITEMS.filter(i => isNative(i) || SENT_SRC.has(i.source)), nativeOn: () => nativeOn(), whenReady: () => READY, audio: async it => { await ensureAudio(it); return it.audio || null; },
  results: () => results() };
// A compact summary of how the learner did in the shadow part, for the teacher (get_results): weakest first.
async function results() {
  await READY; const pct = o => o && o.n ? Math.round(o.ok / o.n * 100) : null;
  const L = await getListenStats(); const byId = new Map(ITEMS.map(i => [i.id, i]));
  const rows = (obj, label) => Object.entries(obj || {}).map(([k, o]) => ({ [label]: k, answered: o.n, correctPct: pct(o) })).filter(r => r.answered).sort((a, b) => a.correctPct - b.correctPct || b.answered - a.answered);
  const top = (obj, n) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, c]) => ({ mixup: k, times: c }));
  const tp = rows(L.tp, "pair").map(r => Object.assign(r, { pair: pairLabel(r.pair), link: "#hor?q=" + r.pair }));
  const sent = (S, n, keep) => Object.entries(S || {}).filter(([id, c]) => byId.has(id) && keep(c)).sort((a, b) => (b[1].lapses || 0) - (a[1].lapses || 0) || (a[1].g || 9) - (b[1].g || 9)).slice(0, n).map(([id, c]) => ({ zh: byId.get(id).zh, lastGrade: c.g || null, timesForgotten: c.lapses || 0 }));
  const gradeCount = (S, names) => { const out = {}; for (const c of Object.values(S || {})) if (c.g) out[names[c.g] || c.g] = (out[names[c.g] || c.g] || 0) + 1; return out; };
  const LSR = await lsSrs(); const now = Date.now();
  return {
    tonePairs: { note: "Tone pairs (#hor): hear a two-syllable word, pick both tones (written tones; 3+3 is said 2+3). Weakest pairs first. Includes answers from the older separate tone pair test.", link: "#hor", pairs: tp.slice(0, 20), commonMixups: top(L.tpConf, 6), notTriedYet: 20 - tp.length },
    singleTones: { note: "Tone pairs: the same answers counted per syllable tone.", tones: rows(L.tones, "tone").map(r => Object.assign(r, { tone: r.tone === "5" ? "neutral" : r.tone })), commonMixups: top(L.conf, 5), link: "#hor" },
    soundContrasts: { note: "Tone pairs, Minimal pairs mode: tell similar syllables apart.", contrasts: rows(L.pairs, "contrast"), link: "#hor" },
    shadowing: { note: "Free practice: the learner picks a recording or text and practises it as long as they like. No grades and no schedule, so there is nothing to say about how well it went; this is only what they practised.", sentencesPractised: Object.values(HIST).filter(o => o.n).length, recordingsMade: Object.values(HIST).reduce((a, o) => a + (o.takes || 0), 0), recent: Object.entries(HIST).filter(([id, o]) => o.t && byId.has(id)).sort((a, b) => b[1].t - a[1].t).slice(0, 10).map(([id, o]) => ({ zh: byId.get(id).zh, lastPractised: new Date(o.t).toISOString().slice(0, 10), times: o.n || 0 })), link: "#skugga" },
    listenFirst: { note: "Listening comprehension: hear a sentence, then rate how much you understood (Again / Hard / Good / Easy).", sentencesHeard: Object.keys(LSR).length, lastGrades: gradeCount(LSR, { 1: "again", 2: "hard", 3: "good", 4: "easy" }), hardest: sent(LSR, 8, c => (c.g || 9) <= 2), link: "#lyssna" }
  };
}
$("#fromBank").onclick = () => exportToStudio();

/* ---------- LISTEN FIRST, READ LATER ---------- */
// Listening comprehension. By default the sentences are generated for the learner's level (Mandapp.difficulty, area "listen":
// Easy / Medium / Hard) from words they know and are learning, and read by Azure voices (alternating voices); without an
// API key, or if chosen, sentences from the sentence bank are used (native recordings when switched on, otherwise read by Azure). The text is hidden while listening. You choose how much you caught,
// then characters, pinyin and translation are shown. The grade is scheduled with FSRS in a separate schedule (kv "lsrs").
const lsEl = new Audio(); lsEl.preload = "auto"; let lsUrl = null;
const LS_GRADES = [[1, "Nothing", "almost nothing"], [2, "Parts", "a few words"], [3, "Most", "the main point"], [4, "All", "every word"]];
const LS_LEN = { mid: [8, 11, "8–11 characters"], long: [12, 99, "12+ characters"], mix: [8, 99, "Mixed"] };
const LS = { srs: null, ids: [], i: 0, grades: {}, revealed: false, pick: 0, plays: 0, len: "long", speed: "1", started: false, src: "gen", busy: false, mode: "rate", dict: {} };
try { LS.len = localStorage.getItem("ls-len") || "long"; if (!LS_LEN[LS.len]) LS.len = "long"; LS.speed = localStorage.getItem("ls-speed") || "1"; LS.src = localStorage.getItem("ls-src") === "native" ? "native" : "gen"; LS.mode = localStorage.getItem("ls-mode") === "dict" ? "dict" : "rate"; } catch { }
// Dictation: the share of syllables right (characters or pinyin) suggests the grade; the learner can change it.
const dictGrade = sc => sc >= 0.95 ? 4 : sc >= 0.7 ? 3 : sc >= 0.35 ? 2 : 1;
const hasClaude = () => typeof apiKey === "function" && !!apiKey();
const lsGen = () => LS.src === "gen" && hasClaude();
const hanCount = s => [...s].filter(c => /[㐀-鿿]/.test(c)).length;
const LS_SIZE = 10;
async function lsSrs() { if (!LS.srs) LS.srs = (await DB.get("kv", "lsrs")) || {}; return LS.srs; }
function lsPool() { const [a, b] = LS_LEN[LS.len]; return bankItems().filter(i => { const n = hanCount(i.zh); return n >= a && n <= b; }); }
const lsGenItems = () => ITEMS.filter(i => i.gen === "listen");
// the learner's interests (modules/interests.js): about 60 % of new sentences on their topics, the rest mixed
const byInterest = a => window.Mandapp && Mandapp.interests ? Mandapp.interests.order(a) : a;
const pickInterest = a => window.Mandapp && Mandapp.interests ? Mandapp.interests.pick(a) : a[Math.floor(Math.random() * a.length)];
// Every sentence must have more than 90 % known words (Mandapp.coverage.FLOOR), and the new ones together aim at the
// Listen difficulty's share (98 / 95 / 90 %, Mandapp.coverage.listenTarget). Without the coverage module nothing is filtered.
const lsCov = () => window.Mandapp && Mandapp.coverage && Mandapp.coverage.pickSession ? Mandapp.coverage : null;
const lsOk = it => { const C = lsCov(); return !C || C.listenOk(it.zh); };
async function lsDict() { if (typeof loadDict === "function" && !(typeof DICT !== "undefined" && DICT.ready)) { try { await loadDict(); } catch { } } }
async function lsBuild() {
  await lsDict();
  const S = await lsSrs(); const end = endOfToday(); const all = bankItems(); const pool = lsPool(); const C = lsCov();
  const shuffled = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const due = all.filter(i => S[i.id] && S[i.id].due <= end && lsOk(i)).sort((a, b) => S[a.id].due - S[b.id].due).slice(0, Math.ceil(LS_SIZE / 2)).map(i => i.id);
  const lv = window.Mandapp && Mandapp.level; const unheard = pool.filter(i => !S[i.id] && !due.includes(i.id));
  const order = [...new Set(byInterest(shuffled(lv ? unheard.filter(i => lv.fits(i.zh)) : [])).concat(byInterest(shuffled(unheard))))];
  const fresh = (C ? C.pickSession(order, LS_SIZE - due.length) : order.slice(0, LS_SIZE - due.length)).map(i => i.id);
  const restPool = byInterest(shuffled(pool.filter(i => !due.includes(i.id) && !fresh.includes(i.id))));
  const rest = (C ? C.pickSession(restPool, LS_SIZE - due.length - fresh.length) : restPool.slice(0, LS_SIZE - due.length - fresh.length)).map(i => i.id);
  // too few at the chosen length among sentences with enough known words: take other lengths too (new ones first)
  let other = [];
  const left = LS_SIZE - due.length - fresh.length - rest.length;
  if (left > 0 && C) { const taken = new Set(due.concat(fresh, rest)); const o = all.filter(i => !taken.has(i.id)); other = C.pickSession(shuffled(o.filter(i => !S[i.id])).concat(shuffled(o.filter(i => S[i.id]))), left).map(i => i.id); }
  return due.concat(shuffled(fresh.concat(rest, other)));
}
// generated sentences: those due again first, the rest written now by Claude for the learner's level
async function lsBuildGen() {
  const S = await lsSrs(); const end = endOfToday();
  const due = lsGenItems().filter(i => S[i.id] && S[i.id].due <= end && lsOk(i)).sort((a, b) => S[a.id].due - S[b.id].due).slice(0, Math.ceil(LS_SIZE / 2)).map(i => i.id);
  const n = LS_SIZE - due.length; if (!n) return due;
  await lsDict(); const C = lsCov(); const target = C ? C.listenTarget() : 0.95;
  const [a, b] = LS.len === "mid" ? [8, 12] : LS.len === "long" ? [14, 28] : [8, 28];
  let known = [], learning = [];
  try { known = typeof knownSample === "function" ? knownSample(150) : []; learning = learningWords().slice(0, 15); } catch { }
  const recent = lsGenItems().slice(-40).map(i => i.zh);
  const L = window.Mandapp && Mandapp.difficulty;
  const ask = (m, extra) => claudeJson(
`Write ${m} separate sentences in Simplified Chinese for a listening exercise: the learner hears each one read aloud by a natural voice without seeing the text, then reads it. ${typeof profileSummary === "function" ? profileSummary() : ""}.
${L ? L.prompt("listen") : ""}
Each sentence ${a}–${b} characters and understandable on its own. Make them sound like things people really hear in China: small talk, someone explaining or complaining about something, a voice message, an announcement in a shop or on the metro, a short piece of news, a line from a story. Vary the situations and mix statements and questions. Not textbook sentences.${window.Mandapp && Mandapp.grammar ? Mandapp.grammar.promptLine() : ""}${known.length ? " Use mostly words the learner knows, for example: " + known.join("、") + "." : ""}${learning.length ? " Weave in some words the learner is learning: " + learning.join("、") + "." : ""}${recent.length ? " Do not repeat any of these: " + recent.join(" / ") + "." : ""}
Known words matter more than anything else here: in every sentence more than 90 % of the words must be ones the learner knows, and across all the sentences about ${Math.round(target * 100)} % (so most sentences have no new word and some have exactly one, which the context makes clear). Never two new words in one short sentence.${extra || ""}
Answer only with JSON: {"items":[{"zh":"...","pinyin":"pinyin with tone numbers, one syllable per character, e.g. ni3 hao3","sv":"natural English translation","kind":"chat, announcement, news, story or message"}]}`, { modelTier: "default" }).then(j => (j && Array.isArray(j.items) ? j.items : []).filter(x => x && x.zh));
  // ask for a few extra, measure each sentence against what the learner knows, and rewrite the ones over the limit once
  let rows = await ask(n + 3);
  if (!rows.length) throw { code: "invalid_json" };
  if (C) {
    const bad = rows.filter(x => !C.listenOk(String(x.zh)));
    if (bad.length && rows.length - bad.length < n) {
      const unk = [...new Set(bad.flatMap(x => C.of(String(x.zh)).unknown))];
      try { rows = rows.filter(x => C.listenOk(String(x.zh))).concat(await ask(bad.length, " A first attempt used too many words the learner does not know." + C.avoidLine(unk))); } catch { }
    }
    const picked = C.pickSession(rows, n, target, x => String(x.zh));
    if (!picked.length) throw { code: "coverage", message: T("Claude's sentences had too many words you don't know. Try again, or choose Easy.") };
    LS.share = picked.share; rows = picked;
  } else rows = rows.slice(0, n);
  const V = window.Mandapp && Mandapp.voice; const off = lsGenItems().length;
  const lines = rows.map((x, k) => /news|announce/i.test(String(x.kind || "")) && V ? { zh: String(x.zh), pinyin: String(x.pinyin || ""), sv: String(x.sv || ""), role: "news" } : { zh: String(x.zh), pinyin: String(x.pinyin || ""), sv: String(x.sv || ""), voice: V ? V.varied(off + k) : "", style: "" });
  const items = await makeTextItems(lines, { source: "gen", gen: "listen", set: "listen-" + todayKey(), title: T("Listen first") });
  // keep the newest 300 generated sentences (with their audio)
  const gi = lsGenItems().sort((x, y) => x.added - y.added);
  if (gi.length > 300) { for (const it of gi.slice(0, gi.length - 300)) { await DB.del("items", it.id); delete S[it.id]; } DB.put("kv", S, "lsrs").catch(() => { }); await loadItems(); }
  prefetch(items);
  return due.concat(items.map(i => i.id));
}
function lsSetSpeed(r) { if (!["1", "0.75", "0.5"].includes(String(r))) r = "1"; LS.speed = String(r); lsEl.playbackRate = +r; try { localStorage.setItem("ls-speed", r); } catch { } document.querySelectorAll("#lsSpeed .chip").forEach(b => b.classList.toggle("on", b.dataset.r === LS.speed)); }
const lsCur = () => ITEMS.find(i => i.id === LS.ids[LS.i]) || null;
async function lsPlay() {
  const it = lsCur(); if (!it) return;
  if (!lsEl.paused) { lsEl.pause(); lsEl.currentTime = 0; lsPlayUi(false); return; }
  if (!it.audio && (it.audioPath || isTts(it))) await ensureAudio(it);
  if (!it.audio && isTts(it)) { LS.plays++; lsPlayUi(true); const c = $("#lsPlays"); if (c) c.textContent = T.n("Played {n} time", "Played {n} times", LS.plays); await speak(it.zh, 0.85 * (+LS.speed || 1)); lsPlayUi(false); return; }
  if (!it.audio) { toast(T("The audio could not be fetched")); return; }
  if (lsEl.dataset.id !== it.id) { if (lsUrl) URL.revokeObjectURL(lsUrl); lsUrl = URL.createObjectURL(it.audio); lsEl.src = lsUrl; lsEl.dataset.id = it.id; }
  lsEl.playbackRate = +LS.speed; lsEl.currentTime = 0;
  try { await lsEl.play(); LS.plays++; lsPlayUi(true); const c = $("#lsPlays"); if (c) c.textContent = T.n("Played {n} time", "Played {n} times", LS.plays); } catch { }
}
function lsPlayUi(on) { const b = $("#lsPlayBtn"); if (b) { b.classList.toggle("on", on); b.textContent = on ? "■" : "▶"; b.setAttribute("aria-label", on ? T("Stop") : T("Play")); } }
lsEl.onended = () => lsPlayUi(false); lsEl.onpause = () => lsPlayUi(false);
// Translate the round's sentences in one call (only those missing a translation in the explanation language). Saved on the sentence (field "sv"), so it also shows in the shadow player.
let lsTrPromise = null;
function lsTranslate(ids) {
  if (typeof claudeJson !== "function" || typeof apiKey !== "function" || !apiKey()) return Promise.resolve(false);
  const lang = (window.I18N && I18N.explainLang && I18N.explainLang() === "zh") ? "zh" : "en";
  const hasTr = s => !!s && (lang === "zh" ? /[\u4e00-\u9fff]/.test(s) : /[a-z]/i.test(s) && !/[åäöÅÄÖ]/.test(s));
  const need = ids.map(id => ITEMS.find(i => i.id === id)).filter(it => it && !hasTr(it.sv));
  if (!need.length) return Promise.resolve(true);
  const target = lang === "zh" ? "a short, plain paraphrase in simple Chinese" : "natural, short English";
  lsTrPromise = claudeJson("Translate each Chinese sentence into " + target + ". Answer as JSON: {\"sv\": [\"...\", ...]} in the same order, one translation per sentence.\n\n" + need.map((it, k) => (k + 1) + ". " + it.zh).join("\n"), { modelTier: "quick" })
    .then(async j => { const a = j && Array.isArray(j.sv) ? j.sv : []; for (let k = 0; k < need.length; k++) if (a[k]) { need[k].sv = String(a[k]); await DB.put("items", need[k]); } return true; })
    .catch(e => { console.warn("translation", e); LS.trErr = e; return false; });
  return lsTrPromise;
}
function lsDots() { return h("div", { class: "lsdots", "aria-label": T("{a} of {b}", { a: LS.i + 1, b: LS.ids.length }) }, LS.ids.map((id, k) => h("i", { class: LS.grades[id] ? "d" : k === LS.i ? "n" : "" }))); }
function lsIntro() {
  const area = $("#lsArea"); area.replaceChildren();
  const S = LS.srs || {}; const end = endOfToday(); const gen = lsGen();
  const pool = gen ? lsGenItems() : bankItems(); const due = pool.filter(i => S[i.id] && S[i.id].due <= end && lsOk(i)).length;
  const heard = pool.filter(i => S[i.id]).length; const V = window.Mandapp && Mandapp.voice;
  const setSrc = v => { LS.src = v; try { localStorage.setItem("ls-src", v); } catch { } lsIntro(); };
  area.append(h("div", { class: "card stack" },
    h("h2", { style: "margin:0" }, "Listen first, read later"),
    h("div", { class: "note" }, "You hear a sentence without seeing the text. Listen as many times as you like, choose how much you caught, then see characters, pinyin and translation. Sentences you miss come back on the same review schedule as the word cards."),
    h("div", { class: "segctl two", role: "group", "aria-label": T("Sentences") },
      h("button", { type: "button", class: "chip" + (LS.src === "gen" ? " on" : ""), onclick: () => setSrc("gen") }, "Written for your level"),
      h("button", { type: "button", class: "chip" + (LS.src === "native" ? " on" : ""), onclick: () => setSrc("native") }, nativeOn() ? "Native recordings" : "Matched to your words")),
    LS.src === "gen" && !hasClaude() ? h("div", { class: "banner" }, nativeOn() ? "Sentences for your level need an Anthropic API key (Settings, 我). Until then native recordings are used." : "Sentences written for your level need an Anthropic API key (Settings, 我). Until then you get sentences matched to the words you know.") : null,
    window.Mandapp && Mandapp.difficulty ? Mandapp.difficulty.picker("listen", () => lsIntro()) : null,
    lsCov() ? h("div", { class: "note" }, T("Every sentence has more than 90 % words you know; all together about {p} % (Easy 98, Medium 95, Hard 90).", { p: Math.round(lsCov().listenTarget() * 100) })) : null,
    gen ? h("div", { class: "note" }, V && V.on() ? T("Claude writes new sentences from words you know and are learning; Azure voices read them (several voices).") : T("Claude writes new sentences from words you know and are learning. Add an Azure key under 我 for natural voices; until then the device voice reads them.")) : null,
    h("div", { class: "lbl" }, "How you answer"),
    h("div", { class: "segctl two", role: "group", "aria-label": T("How you answer") },
      h("button", { type: "button", class: "chip" + (LS.mode === "rate" ? " on" : ""), onclick: () => { LS.mode = "rate"; try { localStorage.setItem("ls-mode", "rate"); } catch { } lsIntro(); } }, "Rate how much I caught"),
      h("button", { type: "button", class: "chip" + (LS.mode === "dict" ? " on" : ""), onclick: () => { LS.mode = "dict"; try { localStorage.setItem("ls-mode", "dict"); } catch { } lsIntro(); } }, "Type what I hear (dictation)")),
    LS.mode === "dict" ? h("div", { class: "note" }, "Type the sentence in characters or in pinyin with tone numbers (ni3 hao3). The app compares it syllable by syllable and shows tone errors, same-sound characters and missed words.") : null,
    h("div", { class: "lbl" }, "Sentence length"),
    h("div", { class: "lslen", role: "group", "aria-label": "Sentence length" }, Object.entries(LS_LEN).map(([k, v]) => h("button", { type: "button", class: "chip" + (LS.len === k ? " on" : ""), onclick: () => { LS.len = k; try { localStorage.setItem("ls-len", k); } catch { } lsIntro(); } }, gen ? (k === "mid" ? T("8–12 characters") : k === "long" ? T("14–28 characters") : T(v[2])) : v[2]))),
    h("div", { class: "note" }, [gen ? "" : (nativeOn() ? T("{n} sentences with native audio fit the length and voice filter", { n: lsPool().length }) : T("Every sentence is picked to fit the length and the words you know")), heard ? T("{n} heard so far", { n: heard }) : "", due ? T("{n} to review today", { n: due }) : ""].filter(Boolean).join(" · ")),
    h("button", { class: "btn primary block", type: "button", id: "lsStartBtn", onclick: lsStart }, T("Start ({n} sentences)", { n: LS_SIZE })),
    h("div", { class: "note", id: "lsStartNote" }),
    hasClaude() ? null : h("div", { class: "note" }, "Without an API key, word glosses from the dictionary are shown but no translation of the whole sentence.")));
}
async function lsStart() {
  await READY; await lsSrs(); if (LS.busy) return;
  let ids;
  if (lsGen()) {
    const b = $("#lsStartBtn"), note = $("#lsStartNote"); LS.busy = true; if (b) b.disabled = true; if (note) note.textContent = T("Generating sentences for your level…");
    try { ids = await lsBuildGen(); } catch (e) { LS.busy = false; if (b) b.disabled = false; if (note) note.textContent = e && e.code === "coverage" ? e.message : typeof sampleMsg === "function" ? sampleMsg(e) : T("Something went wrong"); return; }
    LS.busy = false; if (curView() !== "lyssna") return;
  } else ids = await lsBuild();
  if (!ids.length) { toast(lsCov() ? T("No sentence with more than 90 % words you know fits yet. Add words in Words, or use sentences written for your level.") : T("No sentences fit the voice filter and length")); return; }
  Object.assign(LS, { ids, i: 0, grades: {}, dict: {}, started: true, trErr: null });
  lsTranslate(ids); lsShowItem();
}
function lsShowItem() {
  const it = lsCur(); if (!it) return lsSummary();
  markSeen(it);
  LS.revealed = false; LS.pick = 0; LS.plays = 0; lsEl.pause();
  const area = $("#lsArea"); area.replaceChildren();
  area.append(lsDots(),
    h("div", { class: "lshid", id: "lsCard" }, h("div", { class: "stack", style: "gap:10px" },
      h("button", { class: "lsplay", id: "lsPlayBtn", type: "button", "aria-label": "Play", onclick: lsPlay }, "▶"),
      h("div", { class: "note", id: "lsPlays" }, "The text is hidden. Listen as many times as you like."))),
    h("div", { class: "segctl", id: "lsSpeed", role: "group", "aria-label": "Speed" }, [["1", "1×"], ["0.75", "0.75×"], ["0.5", "0.5×"]].map(([r, t]) => h("button", { type: "button", class: "chip", "data-r": r, onclick: () => lsSetSpeed(r) }, t))),
    ...(LS.mode === "dict" ? [lsDictBox(it)] : []), // a bare null in append() renders as the text "null"
    h("div", { class: "lbl", id: "lsQ", hidden: LS.mode === "dict" }, "How much did you catch?"),
    h("div", { class: "rate4", id: "lsRate", role: "group", "aria-label": "How much did you catch?", hidden: LS.mode === "dict" }, LS_GRADES.map(([g, t, s]) => h("button", { type: "button", class: "g" + g, "data-g": g, onclick: () => lsGrade(g) }, t, h("small", null, s)))),
    h("div", { id: "lsReveal", class: "stack" }));
  lsSetSpeed(LS.speed);
  setTimeout(() => { if (curView() === "lyssna" && lsCur() === it && !LS.plays) lsPlay(); }, 250);
}
function lsDictBox(it) {
  const ta = h("textarea", { id: "lsDictIn", rows: 2, lang: "zh-CN", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: T("Type what you hear: characters or pinyin (wo3 xiang3…)"), style: "font-size:1.15rem" });
  const go = () => {
    const res = Answer.sentence({ zh: it.zh, pinyin: it.pinyin }, ta.value);
    LS.dict[it.id] = { res, typed: ta.value };
    try { Store.appendLog({ k: "dict", h: it.zh, sc: Math.round(res.score * 100), tone: res.tone, miss: res.miss, t: Date.now() }); } catch { }
    box.hidden = true; $("#lsQ").hidden = false; $("#lsRate").hidden = false;
    lsGrade(dictGrade(res.score));
  };
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } });
  const box = h("div", { class: "stack", id: "lsDict" }, h("div", { class: "lbl" }, "Dictation"), ta,
    h("div", { class: "row" }, h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: go }, "Check"), h("button", { class: "btn", type: "button", onclick: () => { ta.value = ""; go(); } }, "I can't, show me")));
  return box;
}
// The sentence coloured syllable by syllable after a dictation, and a one-line summary
function lsDictResult(d) {
  const r = d.res; const line = h("div", { class: "dictline", lang: "zh-CN" });
  for (const c of r.cells) line.append(h("span", { class: "dc " + c.cls, title: c.py ? MA.marked(c.py.syl, c.py.tone) : "" }, h("b", null, c.c), h("small", { class: c.py ? "t" + c.py.tone : "" }, c.py ? MA.marked(c.py.syl, c.py.tone) : "")));
  const parts = [T("{a} of {b} syllables right", { a: r.ok + r.sound, b: r.n })];
  if (r.tone) parts.push(T.n("{n} tone error", "{n} tone errors", r.tone));
  if (r.sound) parts.push(T.n("{n} same-sound character", "{n} same-sound characters", r.sound));
  if (r.miss) parts.push(T.n("{n} missed", "{n} missed", r.miss));
  if (r.extra) parts.push(T.n("{n} extra", "{n} extra", r.extra));
  return h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "lbl" }, T("Your dictation: {p} %", { p: Math.round(r.score * 100) })), line,
    h("div", { class: "note" }, parts.join(" · ") + (r.toneless ? " · " + T("no tones typed, so tones were not checked") : "")),
    d.typed.trim() ? h("div", { class: "note", "data-noi18n": "" }, T("You typed:") + " " + d.typed.trim()) : null,
    h("div", { class: "dictkey note" }, h("span", { class: "dc ok" }, T("right")), " ", h("span", { class: "dc tone" }, T("wrong tone")), " ", h("span", { class: "dc sound" }, T("same sound, other character")), " ", h("span", { class: "dc miss" }, T("missed"))));
}
function lsGrade(g) {
  LS.pick = g; document.querySelectorAll("#lsRate button").forEach(b => b.classList.toggle("sel", +b.dataset.g === g));
  if (!LS.revealed) lsReveal();
}
async function lsReveal() {
  const it = lsCur(); if (!it) return; LS.revealed = true;
  $("#lsQ").textContent = T("Was that right? You can change it before moving on.");
  const card = $("#lsCard"); card.classList.remove("lshid"); card.classList.add("card");
  const gloss = h("div", { class: "lsgloss note" }, "Tap a word to see what it means.");
  const zh = h("div", { class: "lszh", lang: "zh-CN" });
  const glossFor = (w, _, sp) => { zh.querySelectorAll(".seg.sel").forEach(x => x.classList.remove("sel")); if (sp) sp.classList.add("sel"); const e = bestEntry(w); gloss.replaceChildren(h("b", { lang: "zh-CN" }, w), " ", e ? pinyinText(e.p) : "", e ? " · " + cleanDefs(e.e) : " · " + T("not in the dictionary")); };
  zh.append(rb(it.zh, it.pinyin, { onWord: glossFor }));
  const sv = h("div", { class: "svl" });
  const setSv = () => { sv.textContent = it.sv || (typeof apiKey === "function" && apiKey() ? (LS.trErr ? T("The translation failed.") : T("Translating…")) : ""); };
  setSv(); if (lsTrPromise) lsTrPromise.then(setSv);
  card.replaceChildren(h("div", { class: "stack", style: "gap:6px;text-align:center;width:100%" },
    zh, sv,
    h("div", { class: "row", style: "justify-content:center" },
      h("button", { class: "chip", type: "button", id: "lsPlayBtn2", onclick: lsPlay }, "▶ Listen again"),
      h("button", { class: "chip", type: "button", onclick: () => lsToShadow([it.id], T("From Listen")) }, "说 Shadow it")),
    window.Mandapp && Mandapp.coverage && (Mandapp.coverage.of(it.zh).ready) ? Mandapp.coverage.block(it.zh, Mandapp.coverage.listenTarget ? Mandapp.coverage.listenTarget() : 0.95) : null,
    h("div", { class: "note" }, isTts(it) ? (it.audio && it.ttsVoice && window.Mandapp && Mandapp.voice ? T("{s} voice: {v}", { s: Mandapp.voice.label(), v: Mandapp.voice.name(it.ttsVoice) }) : T("Device voice")) : (it.voice ? vLabel(it.voice) : ""), it.credit && !it.voice && !isTts(it) ? it.credit : "")), gloss);
  if (LS.dict[it.id]) { $("#lsQ").textContent = T("Suggested from your dictation. Change it if it feels wrong."); card.after(lsDictResult(LS.dict[it.id])); }
  $("#lsReveal").replaceChildren(h("button", { class: "btn primary block", type: "button", onclick: lsNext }, LS.i + 1 < LS.ids.length ? T("Next ›") : T("Done")));
}
async function lsNext() {
  const it = lsCur(); if (!it || !LS.pick) return;
  const g = LS.pick; const S = await lsSrs(); const t = new Date();
  const prev = S[it.id] ? dataToCard(S[it.id]) : dataToCard(newCardData());
  const rating = g === 1 ? R.Again : g === 2 ? R.Hard : g === 4 ? R.Easy : R.Good;
  S[it.id] = cardToData(F.next(prev, t, rating).card); S[it.id].g = g; S[it.id].plays = LS.plays;
  DB.put("kv", S, "lsrs").catch(() => { });
  try { Store.appendLog({ k: "listen", h: it.zh, r: g, t: +t }); } catch { }
  Mandapp.activity.record("listen");
  LS.grades[it.id] = g; LS.i++; lsShowItem(); window.scrollTo(0, 0);
}
function lsToShadow(ids, title) {
  if (!ids.length) return; lsEl.pause();
  Object.assign(PASS, { on: true, kind: "topic", ids: ids.slice(), done: [], title });
  location.hash = "ova"; selectItem(ids[0]).then(renderDots);
}
function lsSummary() {
  LS.started = false; lsEl.pause();
  const area = $("#lsArea"); area.replaceChildren();
  const cnt = g => Object.values(LS.grades).filter(x => x === g).length;
  const hard = LS.ids.filter(id => LS.grades[id] && LS.grades[id] <= 2);
  area.append(h("div", { class: "done card" }, h("b", null, "The round is done"),
    h("div", { class: "tiles", style: "grid-template-columns:repeat(4,1fr)" }, LS_GRADES.map(([g, t]) => h("div", { class: "tile" }, h("b", null, cnt(g)), T(t)))),
    (() => { const ds = Object.values(LS.dict).map(d => d.res); if (!ds.length) return null; const n = ds.reduce((a, r) => a + r.n, 0); const ok = ds.reduce((a, r) => a + r.ok + r.sound, 0); const tone = ds.reduce((a, r) => a + r.tone, 0); return h("div", { class: "note" }, T("Dictation: {a} of {b} syllables right ({p} %), {t} tone errors", { a: ok, b: n, p: n ? Math.round(ok / n * 100) : 0, t: tone })); })(),
    h("div", { class: "stack" },
      hard.length ? h("button", { class: "btn primary block", type: "button", onclick: () => lsToShadow(hard, T("Hard ones from Listen")) }, T("Shadow the {n} hard ones", { n: hard.length })) : null,
      h("button", { class: hard.length ? "btn block" : "btn primary block", type: "button", onclick: lsStart }, "New round"),
      h("button", { class: "btn block", type: "button", onclick: lsIntro }, "Change length"))));
  area.append(h("div", { class: "stack" }, LS.ids.map(id => { const it = ITEMS.find(i => i.id === id); if (!it) return null; const g = LS.grades[id]; return h("div", { class: "card", style: "padding:10px 12px" }, h("div", null, rb(it.zh, it.pinyin)), it.sv ? h("div", { class: "note" }, it.sv) : null, g ? h("div", { class: "note" }, T("You caught: {g}", { g: T(LS_GRADES[g - 1][1]).toLowerCase() })) : null); })));
}
async function lsShow() {
  await lsSrs();
  if (LS.started && lsCur()) { if (!$("#lsArea").childNodes.length) lsShowItem(); return; }
  lsIntro(); READY.then(() => { if (curView() === "lyssna" && !LS.started) lsIntro(); });
}

/* ---------- routing (driven by the main app) ---------- */
function show(v, qs) {
  const q = qs ? new URLSearchParams(qs).get("q") : null; if (q && v === "ova") setTimeout(() => deepLink(q), 0);
  if (v === "ova" && qs && new URLSearchParams(qs).get("fri")) { PASS.on = false; renderDots(); history.replaceState(null, "", "#ova"); openMore(); $("#pickBox").open = true; }
  if (v === "bibliotek") { renderLib(); if (!$("#tqList").childNodes.length) tqSearch(); }
  if (v === "lyssna") lsShow(); else lsEl.pause(); if (v === "stat") renderStats(); if (v === "hor") { const q = qs ? new URLSearchParams(qs).get("q") : null; hPair = /^[1-4][1-5]$/.test(q || "") ? q : null; if (hPair) { hMode = "tones"; $("#hTones").classList.add("on"); $("#hPairs").classList.remove("on"); } nextListen(); }
  if (v === "skugga") renderStart();
  if (v === "ova") { renderDots(); requestAnimationFrame(() => drawMimic()); }
  if (v !== "ova") { stopPlayer(); closeMore(); }
}
// Stop all audio in the player: recording, loop mode and the A–B loop. Runs when you leave Practice or the app goes to the background.
function stopPlayer() {
  if (REC.on) stopRec(); if (CONT.on) contStop();
  if (AB.loop) { AB.loop = false; $("#loopBtn").classList.remove("on"); }
  audioEl.pause(); meEl.pause();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) stopPlayer(); });
window.addEventListener("pagehide", stopPlayer);
async function deepLink(q) {
  await READY; $("#sentQ").value = q;
  const w = ITEMS.find(i => i.zh === q && (i.audio || i.audioPath)); if (w && (!CUR || CUR.id !== w.id)) await selectItem(w.id);
  PASS.on = false; renderDots(); openMore(); $("#pickBox").open = true;
  showSentHits(q); history.replaceState(null, "", "#ova");
}

let READY_RES; const READY = new Promise(r => READY_RES = r);
(async () => {
  // signed in: core/sync.js first brings in phrases and stores changed on other devices (at most a few seconds)
  if (window.Mandapp && Mandapp.sync) await Mandapp.sync.ready;
  await loadItems();
  let last = null; try { last = localStorage.getItem("studio-cur"); } catch { }
  const lastIt = last && ITEMS.find(i => i.id === last && (i.audio || i.audioPath));
  await selectItem(lastIt ? lastIt.id : (practiceItems().find(libVisible) || practiceItems()[0] || ITEMS[0] || {}).id);
  seedSentences().then(n => { READY_RES(); if (curView() === "skugga") renderStart(); if (n) { if (nativeOn()) toast(T("{n} sentences with native audio added", { n })); if (!CUR || !(CUR.audio || CUR.audioPath)) { const P = practiceItems(); const f = P.find(libVisible) || P[0]; if (f) selectItem(f.id); } else renderItemSel(); } });
  try { const t = localStorage.getItem("mandapp-to-studio"); if (t) { localStorage.removeItem("mandapp-to-studio"); importText(t); } } catch { }
  HIST = (await DB.get("kv", "shhist")) || {};
  FOC = (await DB.get("kv", "pfocus")) || { obs: {}, marks: [], done: {} };
  if (!window.isSecureContext) $("#recNote").textContent = T("The microphone requires https.");
  renderVoiceSel(); SK_READY = true; if (curView() === "skugga") renderStart(); if (curView() === "ova") renderDots();
})();

})();
