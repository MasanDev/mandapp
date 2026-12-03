/* Voice: natural Chinese read-aloud with Azure Neural TTS (the learner's own Azure Speech key, stored only in this browser).
   Without a key the app keeps using the device voice. Shadowing uses an Azure voice (native recordings are switched off for now,
   see SENT_PACKS in skugga.js); Listen first, Scenes and Quick topic are read by Azure.
   - Mandapp.voice.speak(text, { person, style, role }) → Promise that resolves when playback ends (or is stopped).
     person = { gender: "m"|"f", age, region, voice } from a scene persona; role "learner" = the learner's own lines.
   - Mandapp.voice.cast(people) gives every person in a dialogue a distinct voice (stored on the person as .voice).
   - Mandapp.voice.blob(text, o) → Promise<Blob> (mp3), for players that need the audio itself (the shadow player compares pitch curves).
   - Mandapp.voice.varied(i) → a standard voice id that changes with i (alternating women and men), for Listen first.
   - Audio is cached in IndexedDB (kv "voice:<hash>", newest 400 kept), so a line is only synthesised once.
   Azure is called with the REST API (POST https://<region>.tts.speech.microsoft.com/cognitiveservices/v1); if the browser
   cannot reach it (CORS or network), the official Speech SDK is loaded from jsDelivr once and used instead. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const LS_KEY = "mandapp-azure-key", LS_REGION = "mandapp-azure-region", LS_OPTS = "mandapp-voice-opts", LS_LIST = "mandapp-azure-voices";
  const SDK_URL = "https://cdn.jsdelivr.net/npm/microsoft-cognitiveservices-speech-sdk@1.40.0/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js";
  const CACHE_MAX = 400;
  const REGIONS = ["swedencentral", "northeurope", "westeurope", "germanywestcentral", "uksouth", "eastus", "westus2", "eastasia", "southeastasia", "japaneast"];
  // zh-CN neural voices. g = gender, a = age group (c child, y young adult, o older), r = region of the accent (standard if empty).
  const VOICES = [
    { id: "zh-CN-XiaoxiaoNeural", n: "Xiaoxiao 晓晓", g: "f", a: "y" }, { id: "zh-CN-XiaoyiNeural", n: "Xiaoyi 晓伊", g: "f", a: "y" },
    { id: "zh-CN-XiaochenNeural", n: "Xiaochen 晓辰", g: "f", a: "y" }, { id: "zh-CN-XiaohanNeural", n: "Xiaohan 晓涵", g: "f", a: "y" },
    { id: "zh-CN-XiaomengNeural", n: "Xiaomeng 晓梦", g: "f", a: "y" }, { id: "zh-CN-XiaomoNeural", n: "Xiaomo 晓墨", g: "f", a: "y" },
    { id: "zh-CN-XiaoxuanNeural", n: "Xiaoxuan 晓萱", g: "f", a: "y" }, { id: "zh-CN-XiaozhenNeural", n: "Xiaozhen 晓甄", g: "f", a: "y" },
    { id: "zh-CN-XiaoyanNeural", n: "Xiaoyan 晓颜", g: "f", a: "y" }, { id: "zh-CN-XiaoqiuNeural", n: "Xiaoqiu 晓秋", g: "f", a: "o" },
    { id: "zh-CN-XiaoruiNeural", n: "Xiaorui 晓睿", g: "f", a: "o" }, { id: "zh-CN-XiaoshuangNeural", n: "Xiaoshuang 晓双", g: "f", a: "c" },
    { id: "zh-CN-XiaoyouNeural", n: "Xiaoyou 晓悠", g: "f", a: "c" },
    { id: "zh-CN-YunxiNeural", n: "Yunxi 云希", g: "m", a: "y" }, { id: "zh-CN-YunjianNeural", n: "Yunjian 云健", g: "m", a: "y" },
    { id: "zh-CN-YunfengNeural", n: "Yunfeng 云枫", g: "m", a: "y" }, { id: "zh-CN-YunhaoNeural", n: "Yunhao 云皓", g: "m", a: "y" },
    { id: "zh-CN-YunyeNeural", n: "Yunye 云野", g: "m", a: "y" }, { id: "zh-CN-YunyangNeural", n: "Yunyang 云扬", g: "m", a: "y", news: true },
    { id: "zh-CN-YunzeNeural", n: "Yunze 云泽", g: "m", a: "o" }, { id: "zh-CN-YunxiaNeural", n: "Yunxia 云夏", g: "m", a: "c" },
    { id: "zh-CN-liaoning-XiaobeiNeural", n: "Xiaobei 晓北 (东北)", g: "f", a: "y", r: /liaoning|jilin|heilongjiang|northeast|dongbei|shenyang|harbin|dalian|changchun|东北|辽宁|吉林|黑龙江|沈阳|哈尔滨|大连/i },
    { id: "zh-CN-shaanxi-XiaoniNeural", n: "Xiaoni 晓妮 (陕西)", g: "f", a: "y", r: /shaanxi|xi'?an|陕西|西安/i },
    { id: "zh-CN-sichuan-YunxiNeural", n: "Yunxi 云希 (四川)", g: "m", a: "y", r: /sichuan|chengdu|chongqing|四川|成都|重庆/i },
    { id: "zh-CN-henan-YundengNeural", n: "Yundeng 云登 (河南)", g: "m", a: "y", r: /henan|zhengzhou|河南|郑州/i },
    { id: "zh-CN-shandong-YunxiangNeural", n: "Yunxiang 云翔 (山东)", g: "m", a: "y", r: /shandong|jinan|qingdao|山东|济南|青岛/i }
  ];
  const STYLES = ["chat", "cheerful", "calm", "serious", "gentle", "friendly", "angry", "sad", "disgruntled", "fearful", "embarrassed", "affectionate", "excited", "customerservice", "newscast"];
  const byId = id => VOICES.find(v => v.id === id);
  let ctx = null, audio = null, stopCur = null, sdkLoad = null, lastError = "";

  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; if (v === null || v === "") localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return ""; };
  const key = () => ls(LS_KEY).trim();
  const region = () => ls(LS_REGION).trim() || "swedencentral";
  const opts = () => { try { return Object.assign({ narrator: "zh-CN-XiaoxiaoNeural", learner: "", rate: -10, accents: false }, JSON.parse(ls(LS_OPTS) || "{}")); } catch { return { narrator: "zh-CN-XiaoxiaoNeural", learner: "", rate: -10, accents: false }; } };
  const setOpts = o => ls(LS_OPTS, JSON.stringify(Object.assign(opts(), o)));
  const available = () => { try { const l = JSON.parse(ls(LS_LIST) || "null"); return Array.isArray(l) && l.length ? VOICES.filter(v => l.includes(v.id)) : VOICES; } catch { return VOICES; } };
  const on = () => !!key();

  /* ---------- choosing voices ---------- */
  const ageGroup = a => { const n = +a; if (!n) return "y"; return n < 14 ? "c" : n >= 50 ? "o" : "y"; };
  // Give each person a voice: same gender and age group if possible, a regional voice if accents are on and the region matches,
  // and never the same voice twice in one dialogue (nor the learner's voice).
  function cast(people, taken) {
    const o = opts(); const used = new Set((taken || []).concat(o.learner ? [o.learner] : [])); const av = available();
    for (const p of people || []) {
      if (p.voice && byId(p.voice) && !used.has(p.voice)) { used.add(p.voice); continue; }
      const g = p.gender === "f" || p.gender === "m" ? p.gender : null, a = ageGroup(p.age);
      const cands = av.filter(v => !used.has(v.id) && !v.news);
      const regional = o.accents && p.region ? cands.find(v => v.r && v.r.test(p.region) && (!g || v.g === g)) : null;
      const pick = regional || cands.find(v => !v.r && (!g || v.g === g) && v.a === a) || cands.find(v => !v.r && (!g || v.g === g) && v.a === "y") || cands.find(v => !v.r && (!g || v.g === g)) || cands.find(v => !v.r) || av[0];
      p.voice = pick.id; used.add(pick.id);
    }
    return people;
  }
  function learnerVoice(others) {
    const o = opts(); if (o.learner && byId(o.learner)) return o.learner;
    const used = new Set((others || []).map(p => p.voice)); const g = (others || [])[0] && (others[0].gender === "m" ? "f" : "m");
    const v = available().find(v => !v.r && !v.news && v.a === "y" && !used.has(v.id) && (!g || v.g === g)) || available().find(v => !used.has(v.id));
    return v ? v.id : "zh-CN-YunxiNeural";
  }

  /* ---------- synthesis ---------- */
  const esc = s => String(s).replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
  function ssml(text, voice, style, rate) {
    let inner = esc(text); if (rate) inner = `<prosody rate="${rate > 0 ? "+" : ""}${rate}%">${inner}</prosody>`;
    if (style && STYLES.includes(style)) inner = `<mstts:express-as style="${style}">${inner}</mstts:express-as>`;
    return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="zh-CN"><voice name="${voice}">${inner}</voice></speak>`;
  }
  function hash(s) { let h1 = 0x811c9dc5, h2 = 0x1234567; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); } return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36); }
  async function viaRest(doc) {
    const r = await fetch(`https://${region()}.tts.speech.microsoft.com/cognitiveservices/v1`, { method: "POST", headers: { "Ocp-Apim-Subscription-Key": key(), "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3" }, body: doc });
    if (!r.ok) throw { code: r.status === 401 || r.status === 403 ? "azure_key" : r.status === 429 ? "azure_quota" : "azure_http", status: r.status };
    return await r.arrayBuffer();
  }
  function loadSdk() {
    if (window.SpeechSDK) return Promise.resolve(window.SpeechSDK);
    return sdkLoad || (sdkLoad = new Promise((res, rej) => { const s = document.createElement("script"); s.src = SDK_URL; s.onload = () => window.SpeechSDK ? res(window.SpeechSDK) : rej({ code: "azure_net" }); s.onerror = () => { sdkLoad = null; rej({ code: "azure_net" }); }; document.head.append(s); }));
  }
  async function viaSdk(doc) {
    const S = await loadSdk();
    const cfg = S.SpeechConfig.fromSubscription(key(), region()); cfg.speechSynthesisOutputFormat = S.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
    const syn = new S.SpeechSynthesizer(cfg, null);
    return await new Promise((res, rej) => syn.speakSsmlAsync(doc, r => { syn.close(); if (r.reason === S.ResultReason.SynthesizingAudioCompleted) res(r.audioData); else rej({ code: /401|auth/i.test(r.errorDetails || "") ? "azure_key" : "azure_http", detail: r.errorDetails }); }, e => { syn.close(); rej({ code: "azure_net", detail: String(e) }); }));
  }
  let useSdk = false;
  async function synth(text, voice, style, rate) {
    const doc = ssml(text, voice, style, rate); const k = "voice:" + hash(doc);
    const hit = await ctx.kv.get(k); if (hit && hit.byteLength) { touch(k); return hit; }
    let buf;
    try {
      if (!useSdk) { try { buf = await viaRest(doc); } catch (e) { if (e && e.code) throw e; useSdk = true; } }   // TypeError = CORS/network → SDK
      if (!buf) buf = await viaSdk(doc);
    } catch (e) { if (style && e && e.code === "azure_http") return synth(text, voice, "", rate); throw e; }   // a style the voice lacks: try plain
    await ctx.kv.set(k, buf); touch(k); return buf;
  }
  let idx = null;
  async function touch(k) {
    if (!idx) idx = (await ctx.kv.get("voice-index")) || [];
    idx = idx.filter(x => x !== k); idx.push(k);
    while (idx.length > CACHE_MAX) await ctx.kv.set(idx.shift(), null);
    ctx.kv.set("voice-index", idx);
  }
  function play(buf) {
    stop();
    return new Promise(res => {
      const url = URL.createObjectURL(new Blob([buf], { type: "audio/mpeg" }));
      audio = audio || new Audio(); audio.src = url;
      const done = () => { if (stopCur === done) stopCur = null; audio.onended = audio.onerror = null; URL.revokeObjectURL(url); res(); };
      stopCur = done; audio.onended = done; audio.onerror = done;
      audio.play().catch(done);
    });
  }
  function stop() { if (audio) { try { audio.pause(); } catch { } } if (stopCur) stopCur(); }
  // pause/resume what is playing now (Azure audio or the device voice); true when something was paused or resumed
  function pauseToggle() {
    if (audio && stopCur) { if (audio.paused) audio.play().catch(() => { }); else audio.pause(); return true; }
    try { if (speechSynthesis.speaking) { if (speechSynthesis.paused) speechSynthesis.resume(); else speechSynthesis.pause(); return true; } } catch { }
    return false;
  }
  const isPaused = () => (audio && stopCur) ? audio.paused : (() => { try { return speechSynthesis.paused; } catch { return false; } })();
  // which voice and style to use for a piece of text
  function choose(o) {
    o = o || {}; const op = opts();
    if (o.voice && byId(o.voice)) return { voice: o.voice, style: o.style || "" };
    if (o.role === "learner") return { voice: learnerVoice(o.others), style: o.style || "chat" };
    if (o.person) { if (!o.person.voice) cast([o.person]); return { voice: o.person.voice, style: o.style || o.person.style || "chat" }; }
    if (o.role === "news") return { voice: available().some(v => v.id === "zh-CN-YunyangNeural") ? "zh-CN-YunyangNeural" : op.narrator, style: "newscast" };
    return { voice: op.narrator, style: o.style || "" };
  }
  const MSG = { azure_key: "The Azure key or region does not work. Check them in Settings (我).", azure_quota: "Azure: the free monthly quota is used up (or too many requests). Using the device voice.", azure_net: "Could not reach Azure. Using the device voice.", azure_http: "Azure could not read this aloud. Using the device voice." };
  async function speak(text, o) {
    const c = choose(o);
    const buf = await synth(String(text), c.voice, c.style, (o && o.rate != null) ? o.rate : opts().rate);
    return play(buf);
  }
  async function blob(text, o) {
    if (!on()) throw { code: "azure_key" };
    const c = choose(o);
    const buf = await synth(String(text), c.voice, c.style, (o && o.rate != null) ? o.rate : opts().rate);
    return new Blob([buf], { type: "audio/mpeg" });
  }
  // standard (non-regional, non-news) adult voices, alternating women and men
  function varied(i) {
    const av = available().filter(v => !v.r && !v.news && v.a !== "c");
    const f = av.filter(v => v.g === "f"), m = av.filter(v => v.g === "m"); const k = Math.abs(i | 0);
    const list = k % 2 ? (m.length ? m : f) : (f.length ? f : m); return list.length ? list[Math.floor(k / 2) % list.length].id : opts().narrator;
  }
  // a short sample in one voice, for choosing voices in Settings
  function preview(id) { const v = byId(id); return speak("你好！我是" + (v ? v.n.split(" ")[1] || "" : "") + "。今天我们一起练习中文，好吗？", { voice: id }); }

  /* ---------- settings ---------- */
  async function refreshList() {
    const r = await fetch(`https://${region()}.tts.speech.microsoft.com/cognitiveservices/voices/list`, { headers: { "Ocp-Apim-Subscription-Key": key() } });
    if (!r.ok) throw { code: r.status === 401 || r.status === 403 ? "azure_key" : "azure_http" };
    const l = (await r.json()).map(v => v.ShortName).filter(n => /^zh-CN/.test(n)); if (l.length) ls(LS_LIST, JSON.stringify(l));
  }
  function settings(c) {
    ctx = ctx || c; const h = c.h; const o = opts();
    const keyIn = h("input", { type: "password", value: key(), placeholder: t("Azure Speech key"), autocomplete: "off", spellcheck: "false", "aria-label": t("Azure Speech key") });
    const reg = h("select", { "aria-label": t("Region") }, REGIONS.concat(REGIONS.includes(region()) ? [] : [region()]).map(r => h("option", { value: r }, r))); reg.value = region();
    const vopt = (sel, list, blank) => { if (blank) sel.append(h("option", { value: "" }, blank)); list.forEach(v => sel.append(h("option", { value: v.id }, v.n + " · " + (v.g === "f" ? t("female") : t("male")) + (v.a === "o" ? ", " + t("older") : v.a === "c" ? ", " + t("child") : "")))); return sel; };
    const narr = vopt(h("select", { "aria-label": t("Voice for texts") }), available().filter(v => !v.r)); narr.value = o.narrator;
    const lrn = vopt(h("select", { "aria-label": t("Voice for your own lines") }), available().filter(v => !v.r), t("Automatic (differs from the others)")); lrn.value = o.learner;
    const rate = h("select", { "aria-label": t("Speed") }, [[-25, "Slow"], [-10, "A bit slow"], [0, "Normal"], [10, "Fast"]].map(([v, l]) => h("option", { value: v }, t(l)))); rate.value = String(o.rate);
    const acc = h("input", { type: "checkbox" }); acc.checked = !!o.accents;
    const note = h("div", { class: "note" }, on() ? t("Azure voices are on. The key is only stored in this browser and only sent to Microsoft (Azure).") : t("Without a key the device voice is used. Create a free Azure Speech resource and paste its key and region here."));
    const saveAll = () => { ls(LS_KEY, keyIn.value.trim()); ls(LS_REGION, reg.value); setOpts({ narrator: narr.value, learner: lrn.value, rate: +rate.value, accents: acc.checked }); useSdk = false; };
    [narr, lrn, rate, acc, reg, keyIn].forEach(x => x.onchange = saveAll);
    const test = h("button", { class: "btn", type: "button", onclick: async () => {
      saveAll(); if (!on()) { note.textContent = t("No key saved."); return; }
      note.textContent = t("Testing…");
      try { await speak("你好！我是你的中文朗读声音。听得清楚吗？", { voice: narr.value, style: "cheerful" }); note.textContent = t("The Azure key works. Generated texts and dialogues now use Azure voices."); refreshList().catch(() => { }); }
      catch (e) { note.textContent = t(MSG[e && e.code] || MSG.azure_http) + (e && e.status ? " (HTTP " + e.status + ")" : ""); }
    } }, "Save and test");
    const del = h("button", { class: "btn", type: "button", onclick: () => { keyIn.value = ""; ls(LS_KEY, null); note.textContent = t("The Azure key is removed. The device voice is used."); } }, "Remove");
    // ▶ next to a voice list plays a sample in the voice that is selected there
    const tryBtn = (sel, label) => h("button", { class: "ib", type: "button", "aria-label": t("Listen to {v}", { v: label }), title: t("Listen to the selected voice"), onclick: async ev => {
      saveAll(); const b = ev.currentTarget; if (!on()) { note.textContent = t("Add an Azure key first to hear the voices."); return; }
      const id = sel.value || learnerVoice([]); b.disabled = true; note.textContent = t("Playing {v}…", { v: name(id) });
      try { await preview(id); note.textContent = t("That was {v}.", { v: name(id) }); } catch (e) { note.textContent = t(MSG[e && e.code] || MSG.azure_http) + (e && e.status ? " (HTTP " + e.status + ")" : ""); } finally { b.disabled = false; }
    } }, "▶");
    const withTry = (sel, label) => h("div", { class: "row", style: "gap:8px;align-items:center;flex-wrap:nowrap" }, (sel.style.cssText = "flex:1;min-width:0", sel), tryBtn(sel, label));
    return h("div", { class: "stack", style: "gap:8px" },
      h("label", { class: "lbl" }, "Chinese voice (Azure, optional)"), keyIn,
      h("div", { class: "row", style: "gap:8px;align-items:center" }, h("span", { class: "small" }, t("Region")), reg),
      h("div", { class: "row" }, test, del), note,
      h("label", { class: "small" }, t("Voice for texts and shadowing")), withTry(narr, t("Voice for texts and shadowing")),
      h("label", { class: "small" }, t("Voice for your own lines")), withTry(lrn, t("Voice for your own lines")),
      h("label", { class: "small" }, t("Speed")), rate,
      h("label", { class: "row small" }, acc, " ", t("Regional accents for people from those regions (Northeast, Sichuan, Shaanxi, Henan, Shandong)")));
  }

  const name = id => (byId(id) || { n: id }).n;
  Mandapp.voice = { on, speak, blob, varied, preview, stop, pauseToggle, isPaused, cast, learnerVoice, settings, choose, msg: e => t(MSG[e && e.code] || MSG.azure_http), name, narrator: () => opts().narrator, STYLES, VOICES };
  Mandapp.modules.register({ id: "voice", init(c) { ctx = c; } });
  I18N.add("zh", {
    "Chinese voice (Azure, optional)": "中文朗读声音（Azure，可选）", "Azure Speech key": "Azure 语音密钥", "Region": "区域", "Voice for texts": "短文的声音", "Voice for your own lines": "你自己台词的声音",
    "Automatic (differs from the others)": "自动（和其他人不同）", "Speed": "语速", "Slow": "慢", "A bit slow": "稍慢", "Normal": "正常", "Fast": "快", "female": "女", "male": "男", "older": "年长", "child": "儿童",
    "Regional accents for people from those regions (Northeast, Sichuan, Shaanxi, Henan, Shandong)": "来自这些地区的人用地方口音（东北、四川、陕西、河南、山东）",
    "Azure voices are on. The key is only stored in this browser and only sent to Microsoft (Azure).": "已开启 Azure 声音。密钥只保存在这个浏览器里，只发送给微软（Azure）。",
    "Without a key the device voice is used. Create a free Azure Speech resource and paste its key and region here.": "没有密钥时使用设备自带的声音。创建一个免费的 Azure 语音资源，把密钥和区域粘贴到这里。",
    "The Azure key works. Generated texts and dialogues now use Azure voices.": "Azure 密钥可以用。生成的短文和对话现在使用 Azure 声音。", "The Azure key is removed. The device voice is used.": "已删除 Azure 密钥，使用设备自带的声音。",
    "The Azure key or region does not work. Check them in Settings (我).": "Azure 密钥或区域不可用，请在设置（我）里检查。", "Azure: the free monthly quota is used up (or too many requests). Using the device voice.": "Azure：本月免费额度已用完（或请求太多），改用设备声音。",
    "▶ reads aloud with Azure voices.": "▶ 用 Azure 声音朗读。",
    "▶ reads aloud with the device voice (add an Azure key in Settings for natural voices).": "▶ 用设备的语音朗读（在设置里加 Azure 密钥可以用更自然的声音）。",
    "Voice for texts and shadowing": "短文和跟读的声音", "Listen to {v}": "试听 {v}", "Listen to the selected voice": "试听选中的声音", "Add an Azure key first to hear the voices.": "请先添加 Azure 密钥才能试听声音。",
    "Playing {v}…": "正在播放 {v}…", "That was {v}.": "这是 {v}。",
    "Could not reach Azure. Using the device voice.": "无法连接 Azure，改用设备声音。", "Azure could not read this aloud. Using the device voice.": "Azure 无法朗读，改用设备声音。"
  });
})();
