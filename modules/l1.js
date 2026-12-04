/* First language: Swedish, German or Spanish (besides English). Adults who already speak two languages can use comparisons
   between their languages (Hirosh & Degani 2018), and the first language decides which Mandarin sounds are hard: Spanish
   has no aspiration and no ü, German and Swedish have ü (y) but not the retroflex sounds, and Swedish speakers have an
   edge on falling pitch from Swedish word accents.
   It controls three things:
   - Mandapp.l1.tip(ini, fin)   a comparison with the first language for "Pronunciation sound by sound"
   - Mandapp.l1.focus()         contrast categories that Tone pairs › Minimal pairs (#hor) picks more often
   - Mandapp.l1.prompt()        a sentence for Claude prompts (pitfalls compare with that language), via profileSummary
   Stored in localStorage "mandapp-l1": "" (English only / other), "sv", "de" or "es". */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const NAMES = { "": "English only / other", sv: "Swedish", de: "German", es: "Spanish" };
  // Tips: initial or final → comparison. Keys "i:<initial>", "f:<final>", "tone".
  const TIPS = {
    sv: {
      "i:b": "Swedish b is voiced. Chinese b is voiceless with no puff, like the p in Swedish 'spel'.",
      "i:d": "Like the t in Swedish 'stol': voiceless, no puff.", "i:g": "Like the k in Swedish 'skal': voiceless, no puff.",
      "i:p": "Like Swedish p at the start of 'pil', with even more air.", "i:t": "Like Swedish t in 'tal', with even more air.", "i:k": "Like Swedish k in 'kal', with even more air.",
      "i:x": "Close to the Swedish tj-sound in 'tjugo', with spread lips. Not the sj-sound in 'sjö'.",
      "i:q": "t + the Swedish tj-sound, with a strong puff.", "i:j": "Like q without the puff. Not Swedish j as in 'ja'.",
      "i:sh": "Close to Swedish rs in 'fors' (tongue tip back), not the sj-sound in 'sjö'.",
      "i:zh": "Tongue as for Swedish rs in 'fors', but start with a stop: like rt + rs in 'kort', no puff.", "i:ch": "Like zh with a strong puff.",
      "i:r": "Not a rolled Swedish r: the tongue tip curls back without touching, like a voiced rs in 'fors'.",
      "i:h": "Harsher than Swedish h, closer to German ch in 'Bach'.", "i:z": "ts as in Swedish 'tsar', no puff.", "i:c": "ts with a strong puff.",
      "f:ü": "Exactly Swedish y as in 'ny'.", "f:e": "No Swedish match: say Swedish å with spread lips.", "f:-ng": "Like ng in Swedish 'lång'.",
      "tone": "Swedish word accents (anden 'the duck' vs anden 'the spirit') already use pitch on words. Tone 4 is a clear fall from high, like a firm 'Nej!'."
    },
    de: {
      "i:b": "Voiceless, no puff: like the p in German 'Sport'.", "i:d": "Like the t in German 'Stein'.", "i:g": "Like the k in German 'Skat'.",
      "i:p": "Like German p in 'Paar', with even more air.", "i:t": "Like German t in 'Tag', with more air.", "i:k": "Like German k in 'Kuh', with more air.",
      "i:x": "Close to German ch in 'ich', with spread lips.", "i:q": "t + the ich-sound, with a strong puff.", "i:j": "Like q without the puff. Not German j as in 'ja'.",
      "i:sh": "Darker than German sch: tongue tip curled back.", "i:zh": "Like 'dsch' with the tongue tip curled back, no puff.", "i:ch": "Like 'tsch' in 'Deutsch' with the tongue curled back and a strong puff. Not German ch.",
      "i:r": "Not a German uvular r: the tongue tip curls back, like a voiced sch.", "i:h": "Like German ch in 'Bach'.",
      "i:z": "Like German z in 'Zeit', soft, without air.", "i:c": "Like German z in 'Zeit' with a strong puff.", "i:s": "Always sharp like ß, never the soft s in 'Sonne'.",
      "i:w": "Like English w, not German w.", "f:ü": "Exactly German ü as in 'über'.", "f:e": "Like the e in 'bitte', but further back in the mouth.", "f:-ng": "Like ng in German 'lang'.",
      "tone": "German uses pitch for sentence melody. In Chinese pitch belongs to each syllable, so a question must not lift the last tone."
    },
    es: {
      "i:b": "Close to Spanish p (no puff), not Spanish b, which is voiced and soft between vowels.", "i:d": "Close to Spanish t (no puff), not Spanish d.", "i:g": "Close to Spanish k in 'casa' (no puff), not Spanish g.",
      "i:p": "Spanish p has no puff. Chinese p needs a strong puff, as if blowing out a candle.", "i:t": "Spanish t has no puff. Chinese t needs a strong puff.", "i:k": "Spanish k has no puff. Chinese k needs a strong puff.",
      "i:x": "Between s and sh, with spread lips. Spanish has neither.", "i:q": "Like Spanish ch in 'chico' with the tongue flat against the palate and a strong puff.",
      "i:j": "Not Spanish j! Like Spanish ch in 'chico', soft, with the tongue flat against the palate.",
      "i:sh": "Like English sh with the tongue tip curled back.", "i:zh": "Like Spanish ch in 'chico' with the tongue tip curled back, no puff.", "i:ch": "Like Spanish ch in 'chico' with the tongue tip curled back and a strong puff.",
      "i:r": "Not a Spanish r or rr: the tongue tip curls back without touching, like the s in English 'pleasure'.", "i:h": "Like Spanish j in 'jamón'.",
      "i:z": "ts with no puff, as in 'pizza'.", "i:c": "ts with a strong puff.",
      "f:ü": "No Spanish match: say i with rounded lips.", "f:e": "Not Spanish e: a sound far back in the mouth, like o with spread lips.",
      "f:-n": "Spanish often turns a final n into ng ('pan'). In Chinese -n and -ng make different words: end -n with the tongue tip behind the teeth.",
      "f:-ng": "Close with the back of the tongue, as in Spanish 'tengo'.",
      "tone": "Spanish uses stress, not tones. Every syllable keeps its own tone, also the unstressed ones."
    }
  };
  const FOCUS = { sv: ["s/sh/x", "z/zh/j", "r/l"], de: ["s/sh/x", "z/zh/j", "r/l", "aspiration"], es: ["aspiration", "u/ü", "s/sh/x", "-n/-ng", "r/l"] };
  const get = () => { try { const v = localStorage.getItem("mandapp-l1") || ""; return NAMES[v] != null ? v : ""; } catch { return ""; } };
  const set = v => { try { localStorage.setItem("mandapp-l1", v || ""); } catch { } };
  function tip(ini, fin) {
    const T = TIPS[get()]; if (!T) return null;
    const out = [];
    if (ini && T["i:" + ini]) out.push(T["i:" + ini]);
    const f = String(fin || "");
    if ((/^[jqxy]/.test(ini || "") && f.startsWith("u")) || /ü|v/.test(f)) { if (T["f:ü"]) out.push(T["f:ü"]); }
    else if (f === "e" && T["f:e"]) out.push(T["f:e"]);
    if (/ng$/.test(f) && T["f:-ng"]) out.push(T["f:-ng"]); else if (/n$/.test(f) && T["f:-n"]) out.push(T["f:-n"]);
    return out.length ? out.map(x => t(x)).join(" ") : null;
  }
  const toneTip = () => { const T = TIPS[get()]; return T && T.tone ? t(T.tone) : null; };
  const focus = () => FOCUS[get()] || [];
  const prompt = () => { const l = get(); return l ? `The learner's first language is ${NAMES[l]} (they also speak English). Where it helps, compare with ${NAMES[l]} (sounds, grammar, word order), especially in pitfalls` : ""; };
  const speakers = () => { const l = get(); return l ? `speakers of ${NAMES[l]} and English` : "speakers of English"; };
  function settings() {
    const h = Mandapp.app.h;
    const sel = h("select", { id: "sL1" }, Object.entries(NAMES).map(([k, v]) => h("option", { value: k }, v)));
    sel.value = get(); sel.onchange = () => { set(sel.value); Mandapp.app.toast(t("Saved")); };
    return h("div", { class: "stack", style: "gap:4px" }, h("label", { class: "lbl", for: "sL1" }, "Your first language"), sel,
      h("div", { class: "note" }, "Pronunciation tips compare with this language, Tone pairs practises the contrasts that are hardest for its speakers, and Claude's pitfalls compare with it."));
  }
  Mandapp.l1 = { get, set, tip, toneTip, focus, prompt, speakers, name: () => NAMES[get()], settings };
  Mandapp.modules.register({ id: "l1" });
  I18N.add("zh", {
    "English only / other": "只有英语 / 其他", "Swedish": "瑞典语", "German": "德语", "Spanish": "西班牙语", "Your first language": "你的母语",
    "Pronunciation tips compare with this language, Tone pairs practises the contrasts that are hardest for its speakers, and Claude's pitfalls compare with it.": "发音提示会和这门语言比较，“声调组合”多练这门语言的人最难分的音，Claude 写的易错点也会和它比较。",
    "Saved": "已保存", "More practice on contrasts that are hard for {l} speakers: {c}.": "多练说{l}的人难分的音：{c}。"
  });
})();
