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
   cannot reach it (CORS or network), the official Speech SDK is loaded from jsDelivr once and used instead.
   Alternative provider: Alibaba Qwen (qwen3-tts-flash, core/qwen.js) with the learner's Model Studio key, chosen under Settings.
   Qwen has standard voices and dialect voices; the dialect setting makes texts, Listen first and dialogue people speak a dialect
   (or shuffle between them). The learner's own lines always use a standard voice. Qwen has no speed or style control, so speed
   is applied as playback rate. Voice ids differ per provider, so a stored person.voice from the other provider is recast. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const LS_KEY = "mandapp-azure-key", LS_REGION = "mandapp-azure-region", LS_OPTS = "mandapp-voice-opts", LS_LIST = "mandapp-azure-voices";
  const LS_PROV = "mandapp-voice-provider", LS_QOPTS = "mandapp-voice-opts-qwen", LS_QMODEL = "mandapp-qwen-voice-model";
  const SDK_URL = "https://cdn.jsdelivr.net/npm/microsoft-cognitiveservices-speech-sdk@1.40.0/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js";
  const CACHE_MAX = 400;
  const REGIONS = ["swedencentral", "northeurope", "westeurope", "germanywestcentral", "uksouth", "eastus", "westus2", "eastasia", "southeastasia", "japaneast"];
  // zh-CN neural voices. g = gender, a = age group (c child, y young adult, o older), r = region of the accent (standard if empty).
  const AZ_VOICES = [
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
  // Qwen3-TTS-Flash voices that speak Mandarin (from Alibaba's Qwen-TTS voice list). Dialect voices: d = dialect id, m = true when
  // the dialect is a variety of Mandarin (Beijing, Tianjin, Nanjing, Shaanxi, Sichuan); Shanghainese, Minnan and Cantonese are other
  // Chinese languages. Alibaba has no Shandong voice in Qwen-TTS (Azure has one: Yunxiang 云翔).
  const QW_VOICES = [
    { id: "Cherry", n: "Cherry 芊悦", g: "f", a: "y" }, { id: "Serena", n: "Serena 苏瑶", g: "f", a: "y" }, { id: "Chelsie", n: "Chelsie 千雪", g: "f", a: "y" },
    { id: "Momo", n: "Momo 茉兔", g: "f", a: "y" }, { id: "Vivian", n: "Vivian 十三", g: "f", a: "y" }, { id: "Maia", n: "Maia 四月", g: "f", a: "y" },
    { id: "Mia", n: "Mia 乖小妹", g: "f", a: "y" }, { id: "Bella", n: "Bella 萌宝", g: "f", a: "c" },
    { id: "Ethan", n: "Ethan 晨煦", g: "m", a: "y" }, { id: "Moon", n: "Moon 月白", g: "m", a: "y" }, { id: "Kai", n: "Kai 凯", g: "m", a: "y" },
    { id: "Ryan", n: "Ryan 甜茶", g: "m", a: "y" }, { id: "Aiden", n: "Aiden 艾登", g: "m", a: "y" }, { id: "Elias", n: "Elias 墨讲师", g: "m", a: "y" },
    { id: "Neil", n: "Neil 阿闻", g: "m", a: "y", news: true }, { id: "Vincent", n: "Vincent 田叔", g: "m", a: "o" }, { id: "Arthur", n: "Arthur 徐大爷", g: "m", a: "o" },
    { id: "Eldric Sage", n: "Eldric Sage 沧明子", g: "m", a: "o" }, { id: "Mochi", n: "Mochi 沙小弥", g: "m", a: "c" },
    { id: "Dylan", n: "Dylan 北京-晓东 (北京话)", g: "m", a: "y", d: "beijing", m: true, r: /beijing|peking|北京/i },
    { id: "Peter", n: "Peter 天津-李彼得 (天津话)", g: "m", a: "y", d: "tianjin", m: true, r: /tianjin|天津/i },
    { id: "Li", n: "Li 南京-老李 (南京话)", g: "m", a: "o", d: "nanjing", m: true, r: /nanjing|南京/i },
    { id: "Marcus", n: "Marcus 陕西-秦川 (陕西话)", g: "m", a: "y", d: "shaanxi", m: true, r: /shaanxi|xi'?an|陕西|西安/i },
    { id: "Sunny", n: "Sunny 四川-晴儿 (四川话)", g: "f", a: "y", d: "sichuan", m: true, r: /sichuan|chengdu|chongqing|四川|成都|重庆/i },
    { id: "Eric", n: "Eric 四川-程川 (四川话)", g: "m", a: "y", d: "sichuan", m: true, r: /sichuan|chengdu|chongqing|四川|成都|重庆/i },
    { id: "Jada", n: "Jada 上海-阿珍 (上海话)", g: "f", a: "o", d: "shanghai", r: /shanghai|上海/i },
    { id: "Roy", n: "Roy 闽南-阿杰 (闽南语)", g: "m", a: "y", d: "minnan", r: /fujian|xiamen|minnan|hokkien|taiwan|福建|厦门|闽南|台湾/i },
    { id: "Rocky", n: "Rocky 粤语-阿强 (粤语)", g: "m", a: "y", d: "cantonese", r: /guangdong|guangzhou|hong ?kong|cantonese|广东|广州|香港|粤/i },
    { id: "Kiki", n: "Kiki 粤语-阿清 (粤语)", g: "f", a: "y", d: "cantonese", r: /guangdong|guangzhou|hong ?kong|cantonese|广东|广州|香港|粤/i }
  ];
  // the dialect choices in Settings ("" = standard Mandarin); shuffle picks a dialect voice per text (the same one for the same text)
  const DIALECTS = [["", "Standard Mandarin (no dialect)"], ["beijing", "Beijing 北京话"], ["tianjin", "Tianjin 天津话"], ["nanjing", "Nanjing 南京话"],
    ["shaanxi", "Shaanxi 陕西话"], ["sichuan", "Sichuan 四川话"], ["shuffle", "Shuffle the Mandarin dialects"],
    ["shanghai", "Shanghainese 上海话 (not Mandarin)"], ["minnan", "Minnan 闽南语 (not Mandarin)"], ["cantonese", "Cantonese 粤语 (not Mandarin)"], ["shuffle-all", "Shuffle all dialects (incl. non-Mandarin)"]];
  // Qwen-Audio 3.1 TTS Flash (default): numeric speed, instruction (mood/style), and dialects through language_hints, spoken by
  // four multi-dialect voices (md). Voice list from Alibaba's Qwen-Audio-TTS voice list (system voices, Mandarin).
  const NEVER = /(?!)/;   // r that never matches: keeps the dialect voices out of the standard voice lists
  const QA_VOICES = [
    ["yuxiaoyun_v3.1", "于小云", "f"], ["xiaxiaochen_v3.1", "夏小晨", "f"], ["wenhuaiqing_v3.1", "温怀清", "f"], ["anxiaolan_v3.1", "安小岚", "f"],
    ["xieshurou_v3.1", "谢舒柔", "f"], ["baiqinglan_v3.1", "白清岚", "f"], ["xuyuyuan_v3.1", "许玉远", "f"], ["yeqinghe_v3.1", "叶清禾", "f"],
    ["longyan_v3.1", "龙颜", "f"], ["longyue_v3.1", "龙悦", "f"], ["longxing_v3.1", "龙星", "f"], ["longanwen_v3.1", "龙安温", "f"],
    ["longanli_v3.1", "龙安莉", "f"], ["longwan_v3.1", "龙婉", "f"], ["guyunshu_v3.1", "顾云舒", "f", "o"], ["wenhuaizhi_v3.1", "闻怀之", "f", "o"],
    ["longxiaoxia_v3.1", "龙小夏", "f", "o"], ["longling_v3.1", "龙铃", "f", "c"],
    ["anmingyuan_v3.1", "安明远", "m"], ["huozhuoshi_v3.1", "霍拙石", "m"], ["longcheng_v3.1", "龙橙", "m"], ["longshu_v3.1", "龙书", "m"],
    ["longze_v3.1", "龙泽", "m"], ["longshao_v3.1", "龙邵", "m"], ["longanyang_v3.1", "龙安洋", "m"], ["longanzhi_v3.1", "龙安智", "m"],
    ["longanlang_v3.1", "龙安朗", "m"], ["longjin_v3.1", "龙津", "m"], ["longnan_v3.1", "龙楠", "m"], ["longshuo_v3.1", "龙硕", "m"],
    ["longtian_v3.1", "龙天", "m"], ["longsanshu_v3.1", "龙三叔", "m", "o"], ["longniuniu_v3.1", "龙牛牛", "m", "c"], ["longjielidou_v3.1", "龙杰力豆", "m", "c"]
  ].map(([id, n, g, a]) => ({ id, n, g, a: a || "y" }))
    .concat([{ id: "longlaotie_v3.1", n: "龙老铁 (东北)", g: "m", a: "y", r: /liaoning|jilin|heilongjiang|northeast|dongbei|shenyang|harbin|dalian|changchun|东北|辽宁|吉林|黑龙江|沈阳|哈尔滨|大连/i }]);
  const QA_MULTI = [["longanhuan_v3.1", "龙安欢", "f"], ["longanlingxin_v3.1", "龙安灵心", "f"], ["longanfengyue_v3.1", "龙安风悦", "f"], ["xunanchuan_v3.1", "许南川", "m"]]
    .map(([id, n, g]) => ({ id, n: n + " (方言)", g, a: "y", md: true, r: NEVER }));
  // language_hints codes; m = a variety of Mandarin; ok = Alibaba lists it as supported by all four dialect voices
  const QA_DIALECTS = [["", "Standard Mandarin (no dialect)"],
    ["zh-ne", "Northeast 东北话", 1, 1], ["zh-sd", "Shandong 山东话", 1], ["zh-qd", "Qingdao 青岛话", 1], ["zh-ha", "Henan 河南话", 1], ["zh-he", "Hebei 河北话", 1],
    ["zh-shan", "Shanxi 山西话", 1], ["zh-sx", "Shaanxi 陕西话", 1, 1], ["zh-nx", "Ningxia 宁夏话", 1], ["zh-gs", "Gansu 甘肃话", 1, 1], ["zh-sc", "Sichuan 四川话", 1],
    ["zh-cq", "Chongqing 重庆话", 1, 1], ["zh-yn", "Yunnan 云南话", 1, 1], ["zh-gz", "Guizhou 贵州话", 1], ["zh-hb", "Hubei 湖北话", 1],
    ["shuffle", "Shuffle the Mandarin dialects"],
    ["zh-hn", "Hunan 湖南话 (mostly not Mandarin)"], ["zh-jx", "Jiangxi 江西话 (not Mandarin)"], ["zh-zj", "Zhejiang 浙江话 (not Mandarin)"],
    ["zh-nb", "Ningbo 宁波话 (not Mandarin)", 0, 1], ["zh-sh", "Shanghainese 上海话 (not Mandarin)", 0, 1], ["zh-yue", "Cantonese 广东话 (not Mandarin)", 0, 1],
    ["shuffle-all", "Shuffle all dialects (incl. non-Mandarin)"]];
  // where someone is from (or where a scene takes place) → language_hints code, for "Use local dialect" in scenes
  const PLACE_DIA = [["zh-qd", /qingdao|青岛/i], ["zh-nb", /ningbo|宁波/i], ["zh-sh", /shanghai|上海/i], ["zh-cq", /chongqing|重庆/i],
    ["zh-ne", /northeast|dongbei|liaoning|jilin|heilongjiang|shenyang|harbin|dalian|changchun|东北|辽宁|吉林|黑龙江|沈阳|哈尔滨|大连|长春/i],
    ["zh-sd", /shandong|jinan|yantai|weifang|zibo|山东|济南|烟台|潍坊|淄博/i], ["zh-ha", /henan|zhengzhou|luoyang|kaifeng|河南|郑州|洛阳|开封/i],
    ["zh-he", /hebei|shijiazhuang|baoding|tangshan|河北|石家庄|保定|唐山/i], ["zh-shan", /shanxi|taiyuan|datong|山西|太原|大同/i],
    ["zh-sx", /shaanxi|xi'?an|西安|陕西/i], ["zh-nx", /ningxia|yinchuan|宁夏|银川/i], ["zh-gs", /gansu|lanzhou|dunhuang|甘肃|兰州|敦煌/i],
    ["zh-sc", /sichuan|chengdu|四川|成都/i], ["zh-yn", /yunnan|kunming|dali|lijiang|云南|昆明|大理|丽江/i], ["zh-gz", /guizhou|guiyang|贵州|贵阳/i],
    ["zh-hb", /hubei|wuhan|湖北|武汉/i], ["zh-hn", /hunan|changsha|湖南|长沙/i], ["zh-jx", /jiangxi|nanchang|江西|南昌/i],
    ["zh-zj", /zhejiang|hangzhou|wenzhou|shaoxing|浙江|杭州|温州|绍兴/i], ["zh-yue", /guangdong|guangzhou|shenzhen|hong ?kong|macau|cantonese|广东|广州|深圳|香港|澳门|粤/i]];
  const dialectOf = place => { const p = String(place || ""); if (!p) return ""; const m = PLACE_DIA.find(([, r]) => r.test(p)); return m ? m[0] : ""; };
  const dialectName = code => { const d = QA_DIALECTS.find(x => x[0] === code); return d ? d[1] : ""; };
  // the published app (core/account.js): without own keys, Azure voices come through the Mandapp server and count in the AI quota
  const ACC = () => window.Mandapp && Mandapp.account;
  const ownKeys = () => !ACC() || ACC().ownKeyAllowed();
  const provider = () => ls(LS_PROV) === "qwen" && ownKeys() ? "qwen" : "azure";
  const qm = () => ls(LS_QMODEL) === "q3" ? "q3" : "qa31";
  const qwenOn = () => provider() === "qwen" && !!(window.Qwen && Qwen.key());
  // Outside Beijing, Qwen-Audio 3.1 only has the multilingual/dialect voices (the standard Mandarin system voices give
  // "[cosyvoice:]Engine error [411]" in Singapore, 2026-12-05). They speak standard Mandarin without language_hints.
  const QA_INTL = QA_MULTI.map(v => Object.assign({}, v, { n: v.n.replace(/ \(方言\)$/, ""), r: undefined }));
  const qaAll = () => (window.Qwen && Qwen.region() === "cn-beijing") ? QA_VOICES.concat(QA_MULTI) : QA_INTL;
  const QV = () => qm() === "q3" ? QW_VOICES : qaAll();
  const VOICES_OF = () => provider() === "qwen" ? QV() : AZ_VOICES;
  const STYLES = ["chat", "cheerful", "calm", "serious", "gentle", "friendly", "angry", "sad", "disgruntled", "fearful", "embarrassed", "affectionate", "excited", "customerservice", "newscast"];
  const byId = id => VOICES_OF().find(v => v.id === id);
  let ctx = null, audio = null, stopCur = null, sdkLoad = null, lastError = "";

  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; if (v === null || v === "") localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return ""; };
  const key = () => ownKeys() ? ls(LS_KEY).trim() : "";   // the published app never uses an own Azure key
  const region = () => ls(LS_REGION).trim() || "swedencentral";
  // options per provider (voice ids differ); the Qwen ones also hold the dialect
  const optKey = () => provider() !== "qwen" ? LS_OPTS : qm() === "q3" ? LS_QOPTS : LS_QOPTS + "-qa31";
  const defOpts = () => ({ narrator: provider() !== "qwen" ? "zh-CN-XiaoxiaoNeural" : qm() === "q3" ? "Cherry" : qaAll()[0].id, learner: "", rate: -10, accents: false, dialect: "" });
  const opts = () => { try { const o = Object.assign(defOpts(), JSON.parse(ls(optKey()) || "{}")); if (!byId(o.narrator)) o.narrator = defOpts().narrator; return o; } catch { return defOpts(); } };
  const setOpts = o => ls(optKey(), JSON.stringify(Object.assign(opts(), o)));
  const available = () => { if (provider() === "qwen") return QV(); try { const l = JSON.parse(ls(LS_LIST) || "null"); return Array.isArray(l) && l.length ? AZ_VOICES.filter(v => l.includes(v.id)) : AZ_VOICES; } catch { return AZ_VOICES; } };
  const server = () => provider() === "azure" && !key() && !!(ACC() && ACC().enabled && ACC().signedIn());
  const on = () => provider() === "qwen" ? qwenOn() : !!key() || server();
  // dialect voices for the current setting (empty = standard Mandarin)
  // Dialects are switched off for now (Mattias 2026-12-05: not good enough yet); everything is read in standard Mandarin.
  // Set to true to bring back the dialect settings, "Use local dialect" in scenes and the regional voices.
  const DIA_ON = false;
  function dialectPool() {
    if (!DIA_ON) return [];
    if (provider() !== "qwen") return [];
    const d = opts().dialect; if (!d) return [];
    if (qm() === "qa31") return QA_MULTI;
    if (d === "shuffle") return QW_VOICES.filter(v => v.d && v.m);
    if (d === "shuffle-all") return QW_VOICES.filter(v => v.d);
    return QW_VOICES.filter(v => v.d === d);
  }

  /* ---------- choosing voices ---------- */
  const ageGroup = a => { const n = +a; if (!n) return "y"; return n < 14 ? "c" : n >= 50 ? "o" : "y"; };
  // Give each person a voice: same gender and age group if possible, a regional voice if accents are on and the region matches,
  // and never the same voice twice in one dialogue (nor the learner's voice).
  function cast(people, taken) {
    const o = opts(); const used = new Set((taken || []).concat(o.learner ? [o.learner] : [])); const av = available();
    for (const p of people || []) {
      // a person with their own dialect (p.lang, "Use local dialect" in scenes) needs one of the four dialect voices
      const own = DIA_ON && provider() === "qwen" && qm() === "qa31" && p.lang ? QA_MULTI : null; const dp = own || dialectPool();
      const cur = byId(p.voice);
      const inPool = dp.length ? dp.some(v => v.id === p.voice) : !(cur && cur.md);
      if (p.voice && cur && !used.has(p.voice) && inPool) { used.add(p.voice); continue; }
      const g = p.gender === "f" || p.gender === "m" ? p.gender : null, a = ageGroup(p.age);
      const pool = dp.filter(v => !used.has(v.id)).concat(own ? own.filter(v => used.has(v.id)) : []);
      if (pool.length) { const dv = pool.find(v => !g || v.g === g) || pool[0]; p.voice = dv.id; used.add(dv.id); continue; }
      const cands = av.filter(v => !used.has(v.id) && !v.news);
      const regional = o.accents && p.region && (provider() !== "qwen" || DIA_ON) ? cands.find(v => v.r && v.r.test(p.region) && (!g || v.g === g)) : null;
      const pick = regional || cands.find(v => !v.r && (!g || v.g === g) && v.a === a) || cands.find(v => !v.r && (!g || v.g === g) && v.a === "y") || cands.find(v => !v.r && (!g || v.g === g)) || cands.find(v => !v.r) || av[0];
      p.voice = pick.id; used.add(pick.id);
    }
    return people;
  }
  function learnerVoice(others) {
    const o = opts(); if (o.learner && byId(o.learner)) return o.learner;
    const used = new Set((others || []).map(p => p.voice)); const g = (others || [])[0] && (others[0].gender === "m" ? "f" : "m");
    const v = available().find(v => !v.r && !v.news && v.a === "y" && !used.has(v.id) && (!g || v.g === g)) || available().find(v => !used.has(v.id));
    return v ? v.id : provider() !== "qwen" ? "zh-CN-YunxiNeural" : qm() === "q3" ? "Ethan" : (qaAll().find(v => v.g === "m") || qaAll()[0]).id;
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
  // Qwen-Audio 3.1: the person's mood (style) and the learner's own instruction become one instruction in Chinese; speed is numeric
  const Q_STYLE = { chat: "像平常聊天一样自然", cheerful: "语气开朗愉快", calm: "语气平静", serious: "语气严肃", gentle: "语气温柔", friendly: "语气友好亲切",
    angry: "语气生气", sad: "语气难过", disgruntled: "语气不满", fearful: "语气害怕", embarrassed: "语气有点尴尬", affectionate: "语气亲昵", excited: "语气兴奋",
    customerservice: "像客服一样礼貌热情", newscast: "像新闻播音员一样正式、清晰" };
  // extra: the person's own voice description (persona.sound, e.g. 四十多岁的出租车司机，热情爱聊天，说话快)
  function qInstr(style, extra) {
    const o = opts(); if (o.instruct === false) return "";
    return [String(extra || "").trim(), Q_STYLE[style], (o.instr || "").trim()].filter(Boolean).join("，");
  }
  // the dialect code for a text read by a dialect voice (shuffle: the same text always gets the same dialect)
  function qaLang(text) {
    if (!DIA_ON) return "";
    const d = opts().dialect; if (!d) return "";
    if (d !== "shuffle" && d !== "shuffle-all") return d;
    const list = QA_DIALECTS.filter(x => /^zh-/.test(x[0]) && (d === "shuffle-all" || x[2])).map(x => x[0]);
    return list[parseInt(hash(String(text)).slice(0, 6), 36) % list.length];
  }
  // buf.rateIn: the speed is already in the audio (Qwen-Audio); otherwise (Qwen3-TTS) it is applied when playing
  async function synth(text, voice, style, rate, langOver, extra) {
    if (provider() === "qwen") {
      if (qm() === "q3") {
        const k = "voice:q:" + hash(voice + "|" + text);
        const hit = await ctx.kv.get(k); if (hit && hit.byteLength) { touch(k); return hit; }
        const buf = await Qwen.tts(text, voice, { model: "q3" }); await ctx.kv.set(k, buf); touch(k); return buf;
      }
      const v = byId(voice) || {}; const lang = DIA_ON && v.md ? (langOver != null ? langOver : qaLang(text)) : ""; const ins = qInstr(style, extra);
      const r = Math.max(0.5, Math.min(2, 1 + (+rate || 0) / 100));
      const k = "voice:qa:" + hash([voice, lang, ins, r, text].join("|"));
      const hit = await ctx.kv.get(k); if (hit && hit.byteLength) { touch(k); hit.rateIn = true; return hit; }
      const buf = await Qwen.tts(text, voice, { model: "qa31", lang, instruction: ins, rate: r }); buf.rateIn = true;
      await ctx.kv.set(k, buf); touch(k); return buf;
    }
    const doc = ssml(text, voice, style, rate); const k = "voice:" + hash(doc);
    const hit = await ctx.kv.get(k); if (hit && hit.byteLength) { touch(k); return hit; }
    let buf;
    try {
      if (server()) buf = await ACC().tts({ text, voice, style, rate });
      else if (!useSdk) { try { buf = await viaRest(doc); } catch (e) { if (e && e.code) throw e; useSdk = true; } }   // TypeError = CORS/network → SDK
      if (!buf) buf = await viaSdk(doc);
    } catch (e) { if (style && e && e.code === "azure_http" && e.status !== 502) return synth(text, voice, "", rate); throw e; }   // a style the voice lacks: try plain
    await ctx.kv.set(k, buf); touch(k); return buf;
  }
  let idx = null;
  async function touch(k) {
    if (!idx) idx = (await ctx.kv.get("voice-index")) || [];
    idx = idx.filter(x => x !== k); idx.push(k);
    while (idx.length > CACHE_MAX) await ctx.kv.set(idx.shift(), null);
    ctx.kv.set("voice-index", idx);
  }
  // WAV (Qwen) or MP3 (Azure), from the first bytes
  const mime = buf => { try { const b = new Uint8Array(buf, 0, 4); return b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 ? "audio/wav" : "audio/mpeg"; } catch { return "audio/mpeg"; } };
  function play(buf, rate) {
    stop();
    return new Promise(res => {
      const url = URL.createObjectURL(new Blob([buf], { type: mime(buf) }));
      audio = audio || new Audio(); audio.src = url;
      // qwen3-tts-flash has no speed setting: the speed is applied when playing (pitch kept); Qwen-Audio already has it
      const pr = provider() === "qwen" && rate && !buf.rateIn ? Math.max(0.5, Math.min(1.5, 1 + rate / 100)) : 1;
      try { audio.preservesPitch = true; audio.playbackRate = pr; audio.defaultPlaybackRate = pr; } catch { }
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
  function choose(o, text) {
    o = o || {}; const op = opts();
    if (provider() === "qwen" && o.role !== "learner") {
      const pool = dialectPool();
      if (pool.length && !(o.voice && pool.some(v => v.id === o.voice))) {
        const st = qm() === "qa31" ? (o.style || (o.person && o.person.style) || "") : "";
        if (o.person) { cast([o.person]); return { voice: o.person.voice, style: st, lang: o.person.lang || undefined, ins: o.person.sound || "" }; }
        return { voice: pool[parseInt(hash(String(text || "")).slice(0, 6), 36) % pool.length].id, style: st };
      }
    }
    if (o.voice && byId(o.voice)) return { voice: o.voice, style: o.style || "", lang: o.lang, ins: o.ins || "" };
    if (o.role === "learner") return { voice: learnerVoice(o.others), style: o.style || "chat", lang: "" };   // own lines: always standard Mandarin
    if (o.person) { cast([o.person]); return { voice: o.person.voice, style: o.style || o.person.style || "chat", lang: o.person.lang || undefined, ins: o.person.sound || "" }; }
    if (o.role === "news") return { voice: available().some(v => v.id === "zh-CN-YunyangNeural") ? "zh-CN-YunyangNeural" : op.narrator, style: "newscast" };
    return { voice: op.narrator, style: o.style || "" };
  }
  const MSG = {
    qwen_key: "Qwen rejected the key (401). Check that it is the whole key copied when it was created (not the masked one from the list), that the region matches the console's region, and add your workspace ID below.", qwen_quota: "Qwen voice: too many requests or no quota left. Using the device voice.",
    qwen_net: "Could not reach Qwen voice. If it never works, Alibaba may be blocking calls straight from the browser (CORS). Using the device voice.",
    qwen_http: "Qwen could not read this aloud. Using the device voice.", qwen_workspace: "Frankfurt needs your Model Studio workspace ID (Settings).", qwen_ws_blocked: "The workspace address does not accept calls from the browser (CORS), and the public Singapore address rejected the key (401). Check that the key is the whole key copied when it was created: Reset it in the console, copy it right away and paste it here.", qwen_masked: "The pasted Qwen key contains ****: that is the masked copy from the key list. The console shows the whole key only once, when it is created. Create a new key (or Reset), copy it right away and paste it here.",
    azure_key: "The Azure key or region does not work. Check them in Settings (我).", azure_quota: "Azure: the free monthly quota is used up (or too many requests). Using the device voice.", azure_net: "Could not reach Azure. Using the device voice.", azure_http: "Azure could not read this aloud. Using the device voice." };
  async function speak(text, o) {
    const c = choose(o, text); const rate = (o && o.rate != null) ? o.rate : opts().rate;
    const buf = await synth(String(text), c.voice, c.style, rate, o && o.lang != null ? o.lang : c.lang, c.ins);
    return play(buf, rate);
  }
  async function blob(text, o) {
    if (!on()) throw { code: provider() === "qwen" ? "qwen_key" : "azure_key" };
    const c = choose(o, text);
    const buf = await synth(String(text), c.voice, c.style, (o && o.rate != null) ? o.rate : opts().rate, c.lang, c.ins);
    return new Blob([buf], { type: mime(buf) });
  }
  // standard (non-regional, non-news) adult voices, alternating women and men
  function varied(i) {
    const pool = dialectPool(); if (pool.length) return pool[Math.abs(i | 0) % pool.length].id;
    const av = available().filter(v => !v.r && !v.news && v.a !== "c");
    const f = av.filter(v => v.g === "f"), m = av.filter(v => v.g === "m"); const k = Math.abs(i | 0);
    const list = k % 2 ? (m.length ? m : f) : (f.length ? f : m); return list.length ? list[Math.floor(k / 2) % list.length].id : opts().narrator;
  }
  // a short sample in one voice, for choosing voices in Settings
  function preview(id) { const v = byId(id); return speak("你好！我是" + (v ? (v.n.split(" ")[1] || "").replace(/^.*-/, "") : "") + "。今天我们一起练习中文，好吗？", { voice: id }); }

  /* ---------- settings ---------- */
  async function refreshList() {
    const r = await fetch(`https://${region()}.tts.speech.microsoft.com/cognitiveservices/voices/list`, { headers: { "Ocp-Apim-Subscription-Key": key() } });
    if (!r.ok) throw { code: r.status === 401 || r.status === 403 ? "azure_key" : "azure_http" };
    const l = (await r.json()).map(v => v.ShortName).filter(n => /^zh-CN/.test(n)); if (l.length) ls(LS_LIST, JSON.stringify(l));
  }
  function settings(c) {
    ctx = ctx || c; const h = c.h;
    const wrap = h("div", { class: "stack", style: "gap:8px" });
    const prov = h("select", { "aria-label": t("Voice service") }, h("option", { value: "azure" }, "Azure (Microsoft)"), h("option", { value: "qwen" }, "Qwen (Alibaba Model Studio)"));
    prov.value = provider();
    const inner = h("div", { class: "stack", style: "gap:8px" });
    prov.onchange = () => { ls(LS_PROV, prov.value === "qwen" ? "qwen" : ""); useSdk = false; document.dispatchEvent(new Event("mandapp-voice-provider")); draw(); };
    function draw() {
      const o = opts(); const q = provider() === "qwen"; const qa = q && qm() === "qa31";
      const model = h("select", { "aria-label": t("Qwen voice model") }, h("option", { value: "qa31" }, t("Qwen-Audio 3.1 Flash (speed, instructions, 20 dialects)")), h("option", { value: "q3" }, t("Qwen3-TTS Flash (older voices, dialect voices)")));
      model.value = qm(); model.onchange = () => { ls(LS_QMODEL, model.value === "q3" ? "q3" : ""); useSdk = false; draw(); };
      const keyIn = h("input", { type: "password", value: key(), placeholder: t("Azure Speech key"), autocomplete: "off", spellcheck: "false", "aria-label": t("Azure Speech key") });
      const reg = h("select", { "aria-label": t("Region") }, REGIONS.concat(REGIONS.includes(region()) ? [] : [region()]).map(r => h("option", { value: r }, r))); reg.value = region();
      const vopt = (sel, list, blank) => { if (blank) sel.append(h("option", { value: "" }, blank)); list.forEach(v => sel.append(h("option", { value: v.id }, v.n + " · " + (v.g === "f" ? t("female") : t("male")) + (v.a === "o" ? ", " + t("older") : v.a === "c" ? ", " + t("child") : "")))); return sel; };
      const narr = vopt(h("select", { "aria-label": t("Voice for texts") }), available().filter(v => !v.r)); narr.value = o.narrator;
      const lrn = vopt(h("select", { "aria-label": t("Voice for your own lines") }), available().filter(v => !v.r), t("Automatic (differs from the others)")); lrn.value = o.learner;
      const rate = h("select", { "aria-label": t("Speed") }, [[-25, "Slow"], [-10, "A bit slow"], [0, "Normal"], [10, "Fast"]].map(([v, l]) => h("option", { value: v }, t(l)))); rate.value = String(o.rate);
      const acc = h("input", { type: "checkbox" }); acc.checked = !!o.accents;
      const insOn = h("input", { type: "checkbox" }); insOn.checked = o.instruct !== false;
      const insTxt = h("input", { type: "text", value: o.instr || "", maxlength: 300, placeholder: t("e.g. 像耐心的老师，发音标准清楚"), "aria-label": t("How the voice should speak") });
      const dia = h("select", { "aria-label": t("Dialect") }, (qa ? QA_DIALECTS : DIALECTS).map(([v, l]) => h("option", { value: v }, t(l)))); dia.value = o.dialect || "";
      if (dia.value !== (o.dialect || "")) dia.value = "";
      const diaVoice = qa ? h("select", { "aria-label": t("Dialects") }, QA_DIALECTS.filter(x => /^zh-/.test(x[0])).map(([v, l]) => h("option", { value: v }, t(l))))
        : h("select", { "aria-label": t("Dialect voices") }, QW_VOICES.filter(v => v.d).map(v => h("option", { value: v.id }, v.n)));
      if (qa && /^zh-/.test(o.dialect || "")) diaVoice.value = o.dialect;
      const diaNote = h("div", { class: "note" });
      const showDia = () => { const p = dialectPool(); diaNote.textContent = qa ? (!dia.value ? t("Texts, Listen first and the people in dialogues speak standard Mandarin.") : t("Texts, Listen first and the people in dialogues are read by four dialect voices ({v}). Your own lines stay in standard Mandarin.", { v: p.map(v => v.n.replace(/ \(.*\)$/, "")).join(", ") }) + (/sh$|yue|nb|zj|jx|hn|shuffle-all/.test(dia.value) ? " " + t("Cantonese, Shanghainese, Ningbo, Zhejiang, Jiangxi and Hunan speech are not Mandarin: good for the ear, not as a model to copy.") : "")) : !dia.value ? t("Texts, Listen first and the people in dialogues speak standard Mandarin.") : t("Texts, Listen first and the people in dialogues speak: {v}. Your own lines stay in standard Mandarin.", { v: p.map(v => v.n.replace(/ \(.*\)$/, "")).join(", ") }) + (/shanghai|minnan|cantonese|shuffle-all/.test(dia.value) ? " " + t("Shanghainese, Minnan and Cantonese are separate Chinese languages, not Mandarin: good for the ear, not as a model to copy.") : ""); };
      const note = h("div", { class: "note" });
      const status = () => { note.textContent = !ownKeys() ? "" : q ? (on() ? t("Qwen voices are on. They use the Qwen key and region from \"AI for texts and the teacher\" above.") : t("Qwen voices need a Qwen key: choose Qwen above, paste the key, then you can switch text back to Claude if you like.")) : (on() ? t("Azure voices are on. The key is only stored in this browser and only sent to Microsoft (Azure).") : t("Without a key the device voice is used. Create a free Azure Speech resource and paste its key and region here.")); };
      const saveAll = () => { if (!q) { ls(LS_KEY, keyIn.value.trim()); ls(LS_REGION, reg.value); } setOpts(Object.assign({ narrator: narr.value, learner: lrn.value, rate: +rate.value, accents: acc.checked, dialect: q ? dia.value : "" }, q ? { instruct: insOn.checked, instr: insTxt.value.trim() } : {})); useSdk = false; };
      [narr, lrn, rate, acc, reg, keyIn, insOn, insTxt].forEach(x => x.onchange = saveAll);
      // Qwen-Audio: ▶ plays a sample in the dialect selected in the list (dialect voice 龙安欢, or 许南川)
      const diaTry = h("button", { class: "ib", type: "button", "aria-label": t("Listen to the selected dialect"), title: t("Listen to the selected dialect"), onclick: async ev => {
        saveAll(); const b = ev.currentTarget; if (!on()) { note.textContent = t("Add a Qwen key first to hear the voices."); return; }
        const l = (QA_DIALECTS.find(x => x[0] === diaVoice.value) || [, ""])[1]; b.disabled = true; note.textContent = t("Playing {v}…", { v: t(l) });
        try { await speak("你好！你今天吃饭了吗？我们一起去外面走走吧。", { voice: QA_MULTI[0].id, lang: diaVoice.value }); note.textContent = t("That was {v}.", { v: t(l) }); } catch (e) { note.textContent = err(e); } finally { b.disabled = false; }
      } }, "▶");
      dia.onchange = () => { saveAll(); showDia(); };
      const err = e => (ACC() && ACC().msg(e)) || t(MSG[e && e.code] || (q ? MSG.qwen_http : MSG.azure_http)) + (e && e.status ? " (HTTP " + e.status + ")" : "") + (e && e.detail ? " (" + String(e.detail).slice(0, 200) + ")" : "");
      const test = h("button", { class: "btn", type: "button", onclick: async () => {
        saveAll(); if (!on()) { note.textContent = t("No key saved."); return; }
        note.textContent = t("Testing…");
        try { await speak("你好！我是你的中文朗读声音。听得清楚吗？", { voice: narr.value, style: "cheerful" }); note.textContent = q ? t("The Qwen voice works. Generated texts and dialogues now use Qwen voices.") : t("The Azure key works. Generated texts and dialogues now use Azure voices."); if (!q) refreshList().catch(() => { }); }
        catch (e) { note.textContent = err(e); }
      } }, "Save and test");
      const del = h("button", { class: "btn", type: "button", onclick: () => { keyIn.value = ""; ls(LS_KEY, null); note.textContent = t("The Azure key is removed. The device voice is used."); } }, "Remove");
      // ▶ next to a voice list plays a sample in the voice that is selected there
      const tryBtn = (sel, label) => h("button", { class: "ib", type: "button", "aria-label": t("Listen to {v}", { v: label }), title: t("Listen to the selected voice"), onclick: async ev => {
        saveAll(); const b = ev.currentTarget; if (!on()) { note.textContent = !ownKeys() ? t("Sign in (Account above) to get natural voices. Until then the device voice is used.") : q ? t("Add a Qwen key first to hear the voices.") : t("Add an Azure key first to hear the voices."); return; }
        const id = sel.value || learnerVoice([]); b.disabled = true; note.textContent = t("Playing {v}…", { v: name(id) });
        try { await preview(id); note.textContent = t("That was {v}.", { v: name(id) }); } catch (e) { note.textContent = err(e); } finally { b.disabled = false; }
      } }, "▶");
      const withTry = (sel, label) => h("div", { class: "row", style: "gap:8px;align-items:center;flex-wrap:nowrap" }, (sel.style.cssText = "flex:1;min-width:0", sel), tryBtn(sel, label));
      status(); showDia();
      inner.replaceChildren(
        ...(!ownKeys() ? [h("div", { class: "note" }, server() ? t("Natural Azure voices come with your account and count in the AI quota.") : t("Sign in (Account above) to get natural voices. Until then the device voice is used.")), note]
          : q ? [h("label", { class: "small" }, t("Voice model")), model, h("div", { class: "row" }, test), note] : [keyIn, h("div", { class: "row", style: "gap:8px;align-items:center" }, h("span", { class: "small" }, t("Region")), reg), h("div", { class: "row" }, test, del), note]),
        h("label", { class: "small" }, t("Voice for texts and shadowing")), withTry(narr, t("Voice for texts and shadowing")),
        h("label", { class: "small" }, t("Voice for your own lines")), withTry(lrn, t("Voice for your own lines")),
        ...(q && DIA_ON ? [h("label", { class: "small" }, t("Dialect")), dia, diaNote, h("label", { class: "small" }, qa ? t("Listen to a dialect") : t("Listen to a dialect voice")),
          qa ? h("div", { class: "row", style: "gap:8px;align-items:center;flex-wrap:nowrap" }, (diaVoice.style.cssText = "flex:1;min-width:0", diaVoice), diaTry) : withTry(diaVoice, t("Dialect voices"))] : []),
        h("label", { class: "small" }, t("Speed")), rate,
        ...(qa ? [h("label", { class: "row small" }, insOn, " ", t("Steer the voice with instructions")),
          h("label", { class: "small" }, t("How the voice should speak")), insTxt,
          h("div", { class: "note" }, t("The mood of people in dialogues is sent as an instruction too, together with your text. Write in Chinese or English; leave out the dialect, it is set above."))] : []),
        q && !DIA_ON ? null : h("label", { class: "row small" }, acc, " ", qa ? t("Northeast voice (龙老铁) for people from the Northeast") : q ? t("Regional voices for people from Beijing, Tianjin, Nanjing, Shaanxi, Sichuan, Shanghai, Fujian or Guangdong/Hong Kong") : t("Regional accents for people from those regions (Northeast, Sichuan, Shaanxi, Henan, Shandong)")));
    }
    draw();
    wrap.append(h("label", { class: "lbl" }, "Chinese voice (optional)"), ownKeys() ? prov : null, inner);
    return wrap;
  }

  const name = id => (byId(id) || { n: id }).n;
  Mandapp.voice = { on, speak, blob, varied, preview, stop, pauseToggle, isPaused, cast, learnerVoice, settings, choose, msg: e => (ACC() && ACC().msg(e)) || t(MSG[e && e.code] || MSG.azure_http), name, narrator: () => opts().narrator, STYLES, VOICES: AZ_VOICES, QW_VOICES, QA_VOICES, QA_MULTI, DIALECTS, QA_DIALECTS, qwenModel: qm, dialectOf, dialectName, canDialect: () => DIA_ON && provider() === "qwen" && qm() === "qa31" && on(), provider, label: () => provider() === "qwen" ? "Qwen" : "Azure", refresh: () => { } };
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
    "Could not reach Azure. Using the device voice.": "无法连接 Azure，改用设备声音。",
    "Steer the voice with instructions": "用指令控制声音", "How the voice should speak": "声音应该怎么说", "e.g. 像耐心的老师，发音标准清楚": "例如：像耐心的老师，发音标准清楚",
    "The mood of people in dialogues is sent as an instruction too, together with your text. Write in Chinese or English; leave out the dialect, it is set above.": "对话里人物的语气也会和你的文字一起作为指令发送。可以用中文或英文写；不要写方言，方言在上面设置。",
    "Qwen voice model": "Qwen 语音模型", "Voice model": "语音模型", "Qwen-Audio 3.1 Flash (speed, instructions, 20 dialects)": "Qwen-Audio 3.1 Flash（语速、指令、20 种方言）", "Qwen3-TTS Flash (older voices, dialect voices)": "Qwen3-TTS Flash（旧音色、方言音色）",
    "Dialects": "方言", "Listen to a dialect": "试听方言", "Listen to the selected dialect": "试听选中的方言", "Northeast voice (龙老铁) for people from the Northeast": "东北人用东北音色（龙老铁）",
    "Texts, Listen first and the people in dialogues are read by four dialect voices ({v}). Your own lines stay in standard Mandarin.": "短文、先听后读和对话里的人由四个方言音色朗读（{v}）。你自己的台词仍然是标准普通话。",
    "Cantonese, Shanghainese, Ningbo, Zhejiang, Jiangxi and Hunan speech are not Mandarin: good for the ear, not as a model to copy.": "粤语、上海话、宁波话、浙江话、江西话和湖南话都不是普通话：适合练耳朵，不适合模仿。",
    "Northeast 东北话": "东北话", "Shandong 山东话": "山东话", "Qingdao 青岛话": "青岛话", "Henan 河南话": "河南话", "Hebei 河北话": "河北话", "Shanxi 山西话": "山西话", "Ningxia 宁夏话": "宁夏话",
    "Gansu 甘肃话": "甘肃话", "Chongqing 重庆话": "重庆话", "Yunnan 云南话": "云南话", "Guizhou 贵州话": "贵州话", "Hubei 湖北话": "湖北话", "Hunan 湖南话 (mostly not Mandarin)": "湖南话（大多不是官话）",
    "Jiangxi 江西话 (not Mandarin)": "江西话（不是官话）", "Zhejiang 浙江话 (not Mandarin)": "浙江话（不是官话）", "Ningbo 宁波话 (not Mandarin)": "宁波话（不是官话）", "Cantonese 广东话 (not Mandarin)": "广东话（不是普通话）",
    "Voice service": "语音服务", "Chinese voice (optional)": "中文朗读声音（可选）", "Dialect": "方言", "Dialect voices": "方言音色", "Listen to a dialect voice": "试听方言音色",
    "Standard Mandarin (no dialect)": "标准普通话（不用方言）", "Beijing 北京话": "北京话", "Tianjin 天津话": "天津话", "Nanjing 南京话": "南京话", "Shaanxi 陕西话": "陕西话", "Sichuan 四川话": "四川话",
    "Shuffle the Mandarin dialects": "随机切换官话方言", "Shanghainese 上海话 (not Mandarin)": "上海话（不是普通话）", "Minnan 闽南语 (not Mandarin)": "闽南语（不是普通话）", "Cantonese 粤语 (not Mandarin)": "粤语（不是普通话）",
    "Shuffle all dialects (incl. non-Mandarin)": "随机切换所有方言（包括非官话）",
    "Texts, Listen first and the people in dialogues speak standard Mandarin.": "短文、先听后读和对话里的人都说标准普通话。",
    "Texts, Listen first and the people in dialogues speak: {v}. Your own lines stay in standard Mandarin.": "短文、先听后读和对话里的人说：{v}。你自己的台词仍然是标准普通话。",
    "Shanghainese, Minnan and Cantonese are separate Chinese languages, not Mandarin: good for the ear, not as a model to copy.": "上海话、闽南语和粤语是独立的汉语语言，不是普通话：适合练耳朵，不适合模仿。",
    "Qwen voices are on. They use the Qwen key and region from \"AI for texts and the teacher\" above.": "已开启 Qwen 声音。使用上面“短文和老师用的 AI”里的 Qwen 密钥和地域。",
    "Qwen voices need a Qwen key: choose Qwen above, paste the key, then you can switch text back to Claude if you like.": "Qwen 声音需要 Qwen 密钥：在上面选 Qwen 并粘贴密钥，之后可以把短文切换回 Claude。",
    "The Qwen voice works. Generated texts and dialogues now use Qwen voices.": "Qwen 声音可以用。生成的短文和对话现在使用 Qwen 声音。", "Add a Qwen key first to hear the voices.": "请先添加 Qwen 密钥才能试听声音。",
    "Regional voices for people from Beijing, Tianjin, Nanjing, Shaanxi, Sichuan, Shanghai, Fujian or Guangdong/Hong Kong": "来自北京、天津、南京、陕西、四川、上海、福建或广东/香港的人用当地音色",
    "The Qwen key or region does not work for voice. Check them in Settings (我).": "Qwen 密钥或地域不能用于语音，请在设置（我）里检查。", "Qwen voice: too many requests or no quota left. Using the device voice.": "Qwen 语音：请求太多或额度已用完，改用设备声音。",
    "Could not reach Qwen voice. If it never works, Alibaba may be blocking calls straight from the browser (CORS). Using the device voice.": "无法连接 Qwen 语音。如果一直不行，可能是阿里云不允许浏览器直接调用（CORS）。改用设备声音。",
    "Qwen could not read this aloud. Using the device voice.": "Qwen 无法朗读，改用设备声音。", "Frankfurt needs your Model Studio workspace ID (Settings).": "法兰克福需要 Model Studio 业务空间 ID（设置）。", "Azure could not read this aloud. Using the device voice.": "Azure 无法朗读，改用设备声音。"
  });
})();
