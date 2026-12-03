/* Exercise info: a small "i" button beside each exercise's title that opens an overlay explaining what the exercise is,
   how to do it and why it helps, with the research behind it where there is any.
   - Mandapp.info.add(key, entry, views): an entry is { en: { title, what, how: [..], why, more?: [heading, text] }, zh: { … }, refs: [{ en, zh, cite }] }.
     `views` are the view ids (#view) whose header shows the button.
   - Mandapp.info.button(key) returns a button for use inside an exercise (focus views without a header, cards …).
   - Mandapp.info.open(key) opens the overlay.
   The header button appears automatically next to the page title on every view that has an entry.
   Citations are real, published works. Keep them short and only add one you have checked. */
(function () {
  "use strict";
  const E = {}, VIEW = {};
  const L = () => (window.I18N && I18N.lang() === "zh" ? "zh" : "en");
  const el = (tag, attrs, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null) continue; if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); } for (const c of kids.flat()) if (c != null) n.append(c); return n; };

  function add(key, entry, views) { E[key] = entry; for (const v of views || [key]) VIEW[v] = key; }
  const keyFor = view => VIEW[view] || null;

  let open_ = null;
  function close() { if (!open_) return; open_.remove(); open_ = null; document.body.classList.remove("infoopen"); if (lastBtn && document.contains(lastBtn)) lastBtn.focus(); }
  let lastBtn = null;
  function open(key) {
    const e = E[key]; if (!e) return; close();
    const l = L(), x = e[l] || e.en, en = l === "en";
    const sec = (title, ...body) => el("section", null, el("h3", null, title), ...body);
    const card = el("div", { class: "infocard", role: "dialog", "aria-modal": "true", "aria-labelledby": "infoTtl", "data-noi18n": "" },
      el("div", { class: "infohd" }, el("h2", { id: "infoTtl" }, x.title), el("button", { class: "xbtn", type: "button", "aria-label": en ? "Close" : "关闭", onclick: close }, "✕")),
      sec(en ? "What it is" : "这是什么", el("p", null, x.what)),
      sec(en ? "How to do it" : "怎么练", el("ol", null, (x.how || []).map(s => el("li", null, s)))),
      sec(en ? "Why it helps" : "为什么有用", el("p", null, x.why)),
      x.more ? sec(x.more[0], el("p", null, x.more[1])) : null,
      e.refs && e.refs.length ? sec(en ? "Research" : "相关研究", el("ul", { class: "inforefs" }, e.refs.map(r => el("li", null, el("span", null, r[l] || r.en), el("cite", null, r.cite))))) : null,
      e.note ? el("p", { class: "infonote" }, e.note[l] || e.note.en) : null);
    open_ = el("div", { class: "infoscrim", onclick: ev => { if (ev.target === open_) close(); } }, card);
    document.body.append(open_); document.body.classList.add("infoopen");
    card.querySelector(".xbtn").focus();
  }
  function button(key, extraClass) {
    const b = el("button", { class: "infobtn" + (extraClass ? " " + extraClass : ""), type: "button", "aria-label": L() === "zh" ? "关于这个练习" : "About this exercise", title: L() === "zh" ? "关于这个练习" : "About this exercise", "data-noi18n": "" }, "i");
    b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); lastBtn = b; open(b.dataset.key || key); });
    if (key) b.dataset.key = key;
    return b;
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape" && open_) { e.stopPropagation(); close(); } }, true);
  window.addEventListener("hashchange", close);

  // header: the button sits right after the page title and follows the current view
  let hdr = null, ova = null;
  function sync() {
    const h1 = document.getElementById("pageTitle"); if (!h1) return;
    if (!hdr) { const row = el("div", { class: "ttlrow" }); h1.replaceWith(row); hdr = button(null, "hdr"); row.append(h1, hdr); }
    const k = keyFor((location.hash.slice(1).split("?")[0]) || "hem");
    hdr.hidden = !k; if (k) hdr.dataset.key = k;
    const lbl = L() === "zh" ? "关于这个练习" : "About this exercise"; hdr.setAttribute("aria-label", lbl); hdr.title = lbl;
    // the shadow player hides the header, so it gets its own button in its top bar
    const top = document.querySelector("#v-ova .ptop"); if (top && !ova) { ova = button("shadow", "ptopi"); const v = document.getElementById("voiceBtn"); v ? v.before(ova) : top.append(ova); }
  }
  window.addEventListener("hashchange", sync); window.addEventListener("langchange", () => { close(); sync(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync); else sync();

  const css = document.createElement("style");
  css.textContent = `.ttlrow{display:flex;align-items:center;gap:8px;min-width:0}
.infobtn{width:22px;height:22px;flex:none;border-radius:50%;border:1.5px solid var(--line);background:transparent;color:var(--muted);font:italic 700 .8rem/1 Georgia,"Times New Roman",serif;display:inline-grid;place-items:center;padding:0;cursor:pointer}
.infobtn:hover,.infobtn:focus-visible{color:var(--accent);border-color:var(--accent)}
.infobtn.hdr{margin-top:3px}.infobtn.ptopi{width:30px;height:30px;font-size:.95rem}
.infobtn[hidden]{display:none}
.infoscrim{position:fixed;inset:0;z-index:70;background:rgba(5,10,20,.55);display:grid;place-items:center;padding:16px}
.infocard{background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:18px;width:100%;max-width:560px;max-height:86vh;overflow:auto;padding:16px 18px 18px;box-shadow:0 20px 50px -20px rgba(0,0,0,.6)}
.infohd{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;position:sticky;top:-16px;background:var(--surface);padding-top:2px;margin-top:-2px}
.infohd h2{font:700 1.25rem var(--display);margin:2px 0 4px}
.infocard h3{font:600 .7rem var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:14px 0 4px}
.infocard p,.infocard li{line-height:1.5;font-size:.93rem}.infocard p{margin:0}.infocard ol{margin:0;padding-left:1.2em;display:grid;gap:4px}
.inforefs{list-style:none;margin:0;padding:0;display:grid;gap:10px}.inforefs li{border-left:2px solid var(--line);padding-left:10px}
.inforefs cite{display:block;font-style:normal;font-size:.78rem;color:var(--muted);margin-top:2px}
.infonote{margin-top:12px!important;font-size:.82rem!important;color:var(--muted)}
body.infoopen{overflow:hidden}
@media (prefers-reduced-motion:no-preference){.infocard{animation:infoin .16s ease-out}@keyframes infoin{from{transform:translateY(12px);opacity:.5}}}`;
  document.head.append(css);

  Mandapp.info = { add, open, close, button, keyFor, entries: () => Object.assign({}, E) };

  /* ---------------- the exercises ---------------- */
  const C = {
    saito19: "Saito, K., & Plonsky, L. (2019). Effects of second language pronunciation teaching revisited: A proposed measurement framework and meta-analysis. Language Learning, 69(3), 652–708.",
    chun15: "Chun, D. M., Jiang, Y., Meyr, J., & Yang, R. (2015). Acquisition of L2 Mandarin Chinese tones with learner-created tone visualizations. Journal of Second Language Pronunciation, 1(1), 86–114.",
    foote17: "Foote, J. A., & McDonough, K. (2017). Using shadowing with mobile technology to improve L2 pronunciation. Journal of Second Language Pronunciation, 3(1), 34–56.",
    xu97: "Xu, Y. (1997). Contextual tonal variations in Mandarin. Journal of Phonetics, 25, 61–83.",
    uchihara25: "Uchihara, T., Karas, M., & Thomson, R. I. (2025). High variability phonetic training (HVPT): A meta-analysis of L2 perceptual training studies. Studies in Second Language Acquisition. doi:10.1017/S0272263125100879",
    sakai18: "Sakai, M., & Moorman, C. (2018). Can perception training improve the production of second language phonemes? A meta-analytic review of 25 years of perception training research. Applied Psycholinguistics, 39(1), 187–224.",
    montero13: "Montero Perez, M., Van Den Noortgate, W., & Desmet, P. (2013). Captioned video for L2 listening and vocabulary learning: A meta-analysis. System, 41(3), 720–739.",
    winke10: "Winke, P., Gass, S., & Sydorenko, T. (2010). The effects of captioning videos used for foreign language listening activities. Language Learning & Technology, 14(1), 65–86.",
    bonk: "Bonk, W. J. (2000). Second language lexical knowledge and listening comprehension. International Journal of Listening, 14(1), 14–31.",
    staehr: "Stæhr, L. S. (2009). Vocabulary knowledge and advanced listening comprehension in English as a foreign language. Studies in Second Language Acquisition, 31(4), 577–607.",
    vanzeeland: "van Zeeland, H., & Schmitt, N. (2013). Lexical coverage in L1 and L2 listening comprehension: The same or different from reading comprehension? Applied Linguistics, 34(4), 457–479.",
    kimwebb22: "Kim, S. K., & Webb, S. (2022). The effects of spaced practice on second language learning: A meta-analysis. Language Learning, 72(1), 269–319.",
    cepeda08: "Cepeda, N. J., Vul, E., Rohrer, D., Wixted, J. T., & Pashler, H. (2008). Spacing effects in learning: A temporal ridgeline of optimal retention. Psychological Science, 19(11), 1095–1102.",
    lystersaito: "Lyster, R., & Saito, K. (2010). Oral feedback in classroom SLA: A meta-analysis. Studies in Second Language Acquisition, 32(2), 265–302.",
    li10: "Li, S. (2010). The effectiveness of corrective feedback in SLA: A meta-analysis. Language Learning, 60(2), 309–365.",
    loewen19: "Loewen, S., Crowther, D., Isbell, D. R., Kim, K. M., Maloney, J., Miller, Z. F., & Rawal, H. (2019). Mobile-assisted language learning: A Duolingo case study. ReCALL, 31(3), 293–311.",
    cao13: "Cao, F., Vu, M., Chan, D. H. L., Lawrence, J. M., Harris, L. N., Guan, Q., Xu, Y., & Perfetti, C. A. (2013). Writing affects the brain network of reading in Chinese: A functional magnetic resonance imaging study. Human Brain Mapping, 34(7), 1670–1684.",
    ngo24: "Ngo, T. T.-N., Chen, H. H.-J., & Lai, K. K.-W. (2024). The effectiveness of automatic speech recognition in ESL/EFL pronunciation: A meta-analysis. ReCALL, 36(1), 4–21.",
    morett15: "Morett, L. M., & Chang, L.-Y. (2015). Emphasising sound and meaning: Pitch gestures enhance Mandarin lexical tone acquisition. Language, Cognition and Neuroscience, 30(3), 347–353.",
    bione20: "Bione, T., & Cardoso, W. (2020). Synthetic voices in the foreign language context. Language Learning & Technology, 24(1), 169–186.",
    pashler08: "Pashler, H., McDaniel, M., Rohrer, D., & Bjork, R. (2008). Learning styles: Concepts and evidence. Psychological Science in the Public Interest, 9(3), 105–119.",
    spada10: "Spada, N., & Tomita, Y. (2010). Interactions between type of instruction and type of language feature: A meta-analysis. Language Learning, 60(2), 263–308.",
    jeonday: "Jeon, E.-Y., & Day, R. R. (2016). The effectiveness of ER on reading proficiency: A meta-analysis. Reading in a Foreign Language, 28(2), 246–265.",
    baills: "Baills, F., Suárez-González, N., González-Fuente, S., & Prieto, P. (2019). Observing and producing pitch gestures facilitates the learning of Mandarin Chinese tones and words. Studies in Second Language Acquisition, 41(1), 33–58.",
    hirosh: "Hirosh, Z., & Degani, T. (2018). Direct and indirect effects of multilingualism on novel language learning: An integrative review. Psychonomic Bulletin & Review, 25(3), 892–916.",
    hanaoka: "Hanaoka, O. (2007). Output, noticing, and learning: An investigation into the role of spontaneous attention to form in a four-stage writing task. Language Teaching Research, 11(4), 459–479.",
    lyster: "Lyster, R., & Ranta, L. (1997). Corrective feedback and learner uptake: Negotiation of form in communicative classrooms. Studies in Second Language Acquisition, 19(1), 37–66.",
    mackey: "Mackey, A., & Goo, J. (2007). Interaction research in SLA: A meta-analysis and research synthesis. In A. Mackey (Ed.), Conversational Interaction in Second Language Acquisition (pp. 407–452). Oxford University Press.",
    nation89: "Nation, P. (1989). Improving speaking fluency. System, 17(3), 377–384.",
    dejong: "de Jong, N., & Perfetti, C. A. (2011). Fluency training in the ESL classroom: An experimental study of fluency development and proceduralization. Language Learning, 61(2), 533–568.",
    shen: "Shen, H. H. (2005). An investigation of Chinese-character learning strategies among non-native speakers of Chinese. System, 33(1), 49–68.",
    taft: "Taft, M., & Chung, K. (1999). Using radicals in teaching Chinese characters to second language learners. Psychologia, 42(4), 243–251.",
    guan: "Guan, C. Q., Liu, Y., Chan, D. H. L., Ye, F., & Perfetti, C. A. (2011). Writing strengthens orthography and alphabetic-coding strengthens phonology in learning to read Chinese. Journal of Educational Psychology, 103(3), 509–522.",
    hamada: "Hamada, Y. (2016). Shadowing: Who benefits and how? Uncovering a booming EFL teaching technique for listening comprehension. Language Teaching Research, 20(1), 35–52.",
    kadota: "Kadota, S. (2019). Shadowing as a Practice in Second Language Acquisition: Connecting Inputs and Outputs. Routledge.",
    hardison: "Hardison, D. M. (2004). Generalization of computer-assisted prosody training: Quantitative and qualitative findings. Language Learning & Technology, 8(1), 34–52.",
    vandergrift: "Vandergrift, L., & Tafaghodtari, M. H. (2010). Teaching L2 learners how to listen does make a difference: An empirical study. Language Learning, 60(2), 470–497.",
    field: "Field, J. (2008). Listening in the Language Classroom. Cambridge University Press.",
    charles: "Charles, T., & Trenkic, D. (2015). Speech segmentation in a second language: The role of bi-modal input. In Y. Gambier, A. Caimi & C. Mariotti (Eds.), Subtitles and Language Learning (pp. 173–198). Peter Lang.",
    wang99: "Wang, Y., Spence, M. M., Jongman, A., & Sereno, J. A. (1999). Training American listeners to perceive Mandarin tones. Journal of the Acoustical Society of America, 106(6), 3649–3658.",
    wang03: "Wang, Y., Jongman, A., & Sereno, J. A. (2003). Acoustic and perceptual evaluation of Mandarin tone productions before and after perceptual training. Journal of the Acoustical Society of America, 113(2), 1033–1043.",
    logan: "Logan, J. S., Lively, S. E., & Pisoni, D. B. (1991). Training Japanese listeners to identify English /r/ and /l/: A first report. Journal of the Acoustical Society of America, 89(2), 874–886.",
    thomson: "Thomson, R. I. (2018). High variability [pronunciation] training (HVPT): A proven technique about which every language teacher and learner ought to know. Journal of Second Language Pronunciation, 4(2), 208–231.",
    cepeda: "Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. Psychological Bulletin, 132(3), 354–380.",
    karpicke: "Karpicke, J. D., & Roediger, H. L. (2008). The critical importance of retrieval for learning. Science, 319(5865), 966–968.",
    roediger: "Roediger, H. L., & Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. Psychological Science, 17(3), 249–255.",
    fsrs: "Ye, J., Su, J., & Cao, Y. (2022). A stochastic shortest path algorithm for optimizing spaced repetition scheduling. Proceedings of KDD '22, 4381–4390.",
    hu: "Hu, M., & Nation, I. S. P. (2000). Unknown vocabulary density and reading comprehension. Reading in a Foreign Language, 13(1), 403–430.",
    laufer: "Laufer, B., & Ravenhorst-Kalovski, G. C. (2010). Lexical threshold revisited: Lexical text coverage, learners' vocabulary size and reading comprehension. Reading in a Foreign Language, 22(1), 15–30.",
    nation: "Nation, I. S. P. (2013). Learning Vocabulary in Another Language (2nd ed.). Cambridge University Press.",
    ellis: "Ellis, R. (2003). Task-based Language Learning and Teaching. Oxford University Press.",
    wray: "Wray, A. (2002). Formulaic Language and the Lexicon. Cambridge University Press.",
    meara: "Meara, P., & Buxton, B. (1987). An alternative to multiple choice vocabulary tests. Language Testing, 4(2), 142–154.",
    pyin: "Mauch, M., & Dixon, S. (2014). pYIN: A fundamental frequency estimator using probabilistic threshold distributions. Proceedings of ICASSP 2014, 659–663.",
    chao: "Chao, Y. R. (1930). A system of tone-letters. Le Maître Phonétique, 45, 24–27.",
    mertens: "Mertens, P. (2004). The Prosogram: Semi-automatic transcription of prosody based on a tonal perception model. Proceedings of Speech Prosody 2004, 549–552.",
    webb09: "Webb, S. (2009). The effects of receptive and productive learning of word pairs on vocabulary knowledge. RELC Journal, 40(3), 360–376.",
    dong19: "Dong, H., Clayards, M., Brown, H., & Wonnacott, E. (2019). The effects of high versus low talker variability and individual aptitude on phonetic training of Mandarin lexical tones. PeerJ, 7, e7191.",
    zou22: "Zou, T., Caspers, J., & Chen, Y. (2022). Perception and production of Mandarin tones by Dutch learners: Tone 2 and Tone 3 are the most persistent confusion. Frontiers in Psychology, 13, 891756.",
    guan11: "Guan, C. Q., Liu, Y., Chan, D. H. L., Ye, F., & Perfetti, C. A. (2011). Writing strengthens orthography and alphabetic-coding strengthens phonology in learning to read Chinese. Journal of Educational Psychology, 103(3), 509–522.",
    lextale: "Lemhöfer, K., & Broersma, M. (2012). Introducing LexTALE: A quick and valid Lexical Test for Advanced Learners of English. Behavior Research Methods, 44(2), 325–343."
  };

  add("shadow", {
    en: {
      title: "Shadowing",
      what: "You listen to a sentence read by a natural Azure voice (the device voice without an Azure key; native recordings are switched off until there are good ones) and say it again at the same time or right after, copying the rhythm, tones and melody as closely as you can. Your recording is drawn as a pitch curve on top of the model's. With exact syllables on, each syllable is also measured (pitch movement, height, length) and the biggest difference is pointed out. Nothing is graded.",
      how: ["Listen once or twice without speaking. Look at the characters and pinyin if you need them.", "Speak along with the recording (true shadowing) or right after it (echo). Copy the whole melody, not single words.", "Record yourself and compare your pitch curve with the voice's. Look for the tones that go the wrong way.", "Practise one sentence or text for as long as you like: there is no grade and nothing is scheduled. In the studies, learners shadow the same material many times. In a list, move on with Next › when you are ready. What you record is kept in your shadowing history (Listen → Pronunciation).", "One tap on the big button runs a whole try: the voice, a beep, you speak, it stops when you go quiet, then you hear the voice and yourself. Hands-free repeats this until you tap again.", "The Text chip sets how much text you see. “Step by step” hides it until your first try, then shows characters and meaning, and pinyin after the second try. From HSK 3 pinyin is off by default. Tap the sentence to peek.", "✍ Trace (in the curve box): press on the curve and the model starts playing; draw its melody with your finger, high for high, low for low. With ↻ Loop on, the model plays again after a short pause until you turn it off, so you can trace again and again. Then say it yourself while moving your hand."],
      why: "Shadowing makes you process speech at native speed, so recognising sounds becomes faster and more automatic, and it links what you hear to what you say. Seeing your pitch next to the model's makes tone errors visible that are hard to hear in your own voice. Two cautions from the research: seeing pitch curves helped in some small studies but not in others, and better listening carries over to speaking only partly. So use the curve as a guide, record yourself often, and listen to the model and yourself side by side.",
      more: ["Steps and the focus list", "Four optional steps per sentence: listen twice without text, shadow with the text, without the text, and a cold take without hearing the voice first. The Focus tab collects what keeps coming back: syllables you mark as felt wrong, your native-checked test recordings, and tone pairs where your pitch curve often differs a lot from the voice (counted over many takes, never from one take). Each item opens a short drill of sentences with exactly that transition, for example a 3rd tone followed by a 2nd tone. Tones change each other in a row, so the pair is the unit to practise.", "Reading the pitch curve", "Pitch is measured with pYIN, gaps over voiceless sounds (sh, c, p) are filled in, and each voice is put on its own 1–5 scale (Chao's tone numbers: 5 = top of that voice's range, 1 = bottom), so a low male voice and your voice can be compared. “Shape” shows one simplified curve per syllable; “Curve” shows the whole curve, stretched syllable by syllable onto the voice's timing (faint parts are filled in); “Overlay” puts your curve on top of the voice's on its timeline, lined up sound by sound with DTW, and shades the gap between them so you see at once where you go higher, lower, earlier or later. Only the model voice and you are drawn: natural speech rarely matches textbook tone shapes, so the model to copy is the voice's own curve. While audio plays, a vertical line moves over the curve in step with it (white for the model voice, blue for you), at any speed. Tick “Syllables” for exact syllable boundaries from a model in the browser; otherwise they are estimated."]
    },
    zh: {
      title: "跟读（影子跟读）",
      what: "听一句由 Azure 自然语音朗读的句子（没有 Azure 密钥时用设备语音；在有好的母语录音之前，母语录音暂时关闭），同时或紧接着把它说出来，尽量模仿节奏、声调和语调。你的录音会画成音高曲线，叠在原声的曲线上。打开精确音节后，每个音节还会被测量（音高变化、高度、长度），并指出差别最大的地方。不打分。",
      how: ["先只听一两遍，不说话。需要的话看汉字和拼音。", "跟着录音一起说（影子跟读），或者在它后面马上说（回声跟读）。模仿整句的语调，而不是一个个字。", "录下自己，把你的音高曲线和示范的比较，找出方向不对的声调。", "同一句或同一篇想练多久就练多久：没有评分，也不安排复习。研究中学习者都是把同样的材料跟读很多遍。练一组句子时，准备好了就点“下一句 ›”。你的录音会保存在跟读记录里（听 → 发音）。", "点一下大按钮就完成一次练习：先播放声音，响一声后你开口说，你停下来录音就自动结束，然后播放声音和你的录音。打开“免手动”会一直重复，直到你再点一下。", "“文字”按钮决定显示多少文字。“逐步”在第一次跟读前隐藏文字，之后显示汉字和意思，第二次之后再显示拼音。HSK 3 以上默认不显示拼音。点一下句子可以临时查看。", "✍ 描画（曲线框里）：按住曲线，示范就开始播放；用手指画出它的旋律，高就往上，低就往下。打开“↻ 循环”后，示范会隔一会儿再播放，直到你关掉，这样可以反复描。然后边动手边自己说。"],
      why: "跟读让你用母语者的语速处理语音，辨音会变得更快、更自动化，同时把听到的和说出的联系起来。把自己的音高和原声放在一起看，能看到自己耳朵很难听出的声调错误。研究里有两点要注意：看音高曲线在一些小研究里有帮助，在另一些里没有；听力进步只能部分转移到口语。所以把曲线当作参考，多录音，把示范和自己放在一起听。",
      more: ["步骤和重点列表", "每句话有四个可选步骤：不看文字听两遍、看着文字跟读、不看文字跟读、先不听录音直接说。“重点”页收集反复出现的问题：你标为“感觉不对”的音节、母语者检查过的测试录音，以及你的音高曲线经常和录音差别很大的声调组合（根据多次录音统计，从不根据单次录音）。每一项都可以打开一组含有这个过渡的句子，例如第三声后接第二声。连读时声调会互相影响，所以要练的是两个音节的组合。", "怎么看音高曲线", "音高用 pYIN 测量，清辅音（sh、c、p）处的空缺会被补上，每个声音按自己的音域换算成 1–5 度（赵元任的五度标记：5 = 该声音的最高处，1 = 最低处），所以低沉的男声和你的声音也能比较。“形状”为每个音节画一条简化曲线；“曲线”显示完整曲线，按音节对齐到示范的节奏（浅色部分是补上的）；“叠加”把你的曲线叠在示范的曲线上，按示范的时间轴用 DTW 逐音对齐，并把两者之间的差距用阴影标出，一眼就能看出你哪里偏高、偏低、偏早或偏晚。图上只有原声和你：自然语流很少和教科书的声调形状一致，所以要模仿的是示范本身的曲线。播放时有一条竖线随声音在曲线上移动（白色是原声，蓝色是你），任何速度都同步。勾选“音节”会用浏览器里的模型得到准确的音节边界，否则边界是估计的。"]
    },
    refs: [
      { en: "Eight weeks of shadowing on a mobile device made learners easier to understand and more fluent.", zh: "用手机跟读八周后，学习者的话更容易听懂，也更流利。", cite: C.foote17 },
      { en: "Pronunciation teaching shows clear effects on specific sounds and tones, less on overall accent in free speech, which is why practice should move on to your own sentences.", zh: "发音教学对具体的音和声调效果明显，对自由说话时的整体口音效果较小，所以练习最后要用到自己的句子上。", cite: C.saito19 },
      { en: "Learners of Mandarin who compared their own pitch curves with native curves improved their tones.", zh: "把自己的音高曲线和母语者的曲线对比的汉语学习者，声调有了进步。", cite: C.chun15 },
      { en: "In Mandarin a tone is pulled by the tone before it and pushed by the one after, so tone pairs are practised as units.", zh: "普通话里一个声调会受前一个声调牵引、受后一个声调排斥，所以按声调组合来练。", cite: C.xu97 },
      { en: "Shadowing improved listening comprehension in a classroom study; the paper looks at which learners gain most.", zh: "一项课堂研究中，跟读提高了听力理解；文章还分析了哪些学习者收获最大。", cite: C.hamada },
      { en: "A book-length account of shadowing as training for fast sound processing and as a bridge between input and output.", zh: "一本专著，把跟读看作快速语音处理的训练，以及连接输入和输出的桥梁。", cite: C.kadota },
      { en: "Training with a visual display of pitch improved learners' intonation, and the gains carried over to new sentences.", zh: "借助音高可视化的训练改善了学习者的语调，进步也迁移到了新的句子上。", cite: C.hardison },
      { en: "The pitch tracker behind the curve: YIN candidates weighted by a distribution of thresholds, then the smoothest path, which avoids octave jumps.", zh: "曲线背后的音高算法：按阈值分布给 YIN 候选打分，再选最平滑的路径，避免八度跳跃。", cite: C.pyin },
      { en: "The five-level tone numbers (55, 35, 214, 51) behind the 1–5 scale.", zh: "五度标记（55、35、214、51），即 1–5 度刻度的来源。", cite: C.chao },
      { en: "Adult learners who learned characters with pinyin remembered the sound better, and those who wrote them by hand remembered the form better: always-visible pinyin helps sound, not the characters.", zh: "借助拼音学汉字的成人学习者更记得读音，手写的学习者更记得字形：一直显示拼音帮助的是读音，而不是汉字。", cite: C.guan11 },
      { en: "Simplifying pitch into one short line per syllable, as the Prosogram does, brings the curve closer to what listeners actually hear.", zh: "像 Prosogram 那样把音高简化为每个音节一条短线，更接近听者实际听到的。", cite: C.mertens },
      { en: "✍ Trace: learners who drew the pitch of words with their hand while listening learned tones and words better than those who only listened.", zh: "✍ 描画：边听边用手画出词的音高的学习者，声调和词学得比只听的人好。", cite: C.baills },
      { en: "Gestures that show pitch helped, but gestures that show meaning made tone learning worse, so Trace only draws the melody.", zh: "表示音高的手势有帮助，但表示意思的手势反而影响声调学习，所以“描画”只画旋律。", cite: C.morett15 },
      { en: "Perception training improves pronunciation too, but less than perception itself: listening alone is not enough, you also have to speak.", zh: "听辨训练也能改善发音，但不如对听辨本身的帮助大：只听不够，还得说。", cite: C.sakai18 },
      { en: "Synthetic voices are as easy to understand as human ones but sound less natural; native recordings were the model for pitch, but the ones in the app were not good enough, so Azure's neural voices are used for now; better recordings can be added again.", zh: "合成语音和真人一样容易听懂，但听起来不那么自然；原本用母语录音做音高示范，但应用里的录音质量不够好，所以暂时用 Azure 神经语音；以后可以再加入更好的录音。", cite: C.bione20 }
    ]
  }, ["skugga", "ova"]);

  add("listen", {
    en: {
      title: "Listen first, read later",
      what: "You hear a sentence without seeing the text. You decide how much you understood, and only then see the characters, pinyin and translation. Sentences you missed come back on a spaced schedule, and the hard ones can be sent to shadowing.",
      how: ["Listen as many times as you want. Try to catch words, then the meaning of the whole sentence.", "Before you reveal the text, guess what it said, even if only parts.", "Reveal and check: which words did you miss, and why? An unknown word, or a known word you did not recognise in speech?", "Rate honestly (Nothing / Parts / Most / All). Play it once more while reading, then once more without the text.", "Shadow the hard ones so the sounds stick.", "Or choose “Type what I hear (dictation)”: type the sentence in characters or pinyin with tone numbers. The app compares it syllable by syllable (right, wrong tone, same sound but another character, missed) and suggests the grade."],
      why: "When the text is always there, your eyes do the work and your ears never learn to cope alone. Listening first forces you to decode real speech; checking afterwards shows exactly where it broke down. Hearing it again while reading helps you split the sound stream into words, which is often the real problem for learners. Research on captions points the same way: text after listening helps, and for Chinese it helped learners in particular. How many words you already know decides how much you can follow by ear: research on listening puts the floor at about 90 % known words, adequate understanding at about 95 % and close to full understanding at about 98 %. So every sentence you get here has more than 90 % words you know, and the sentences of a session together aim at 98 % (Easy), 95 % (Medium, the default) or 90 % (Hard). A sentence with one new word in a familiar frame is where new words can be picked up from context. Known words are your reviewed or marked word-bank words plus every HSK word up to your level (or one level below; your choice under 我 → Settings); the box under each revealed sentence shows the share and lists the rest."
    },
    zh: {
      title: "先听后读",
      what: "先听一句话，看不到文字。你判断自己听懂了多少，然后才看到汉字、拼音和翻译。没听懂的句子会按间隔复习的时间表再出现，难的可以送去跟读。",
      how: ["想听几遍就听几遍。先抓词，再抓整句的意思。", "看文字之前，先猜一猜说了什么，哪怕只是一部分。", "显示文字并核对：漏了哪些词？为什么？是生词，还是认识但在口语里没听出来？", "诚实地打分（没听懂 / 部分 / 大部分 / 全部）。边看边再听一遍，然后不看文字再听一遍。", "把难的句子拿去跟读，让这些音记得更牢。", "也可以选“听写”：用汉字或带声调数字的拼音写下这句话。应用会逐个音节比较（正确、声调错、同音别字、漏掉），并建议打分。"],
      why: "如果文字一直都在，眼睛就替耳朵做了事，耳朵永远学不会独立应对。先听迫使你去解码真实的语音；之后核对能准确看到哪里卡住了。边读边再听能帮你把连续的语音切分成词，而这往往才是学习者真正的难点。关于字幕的研究也指向同一方向：先听后看文字有帮助，对学中文的人尤其有用。已经认识多少词，决定了你靠耳朵能听懂多少：听力研究表明，下限大约是认识 90% 的词，认识约 95% 能基本听懂，约 98% 接近完全听懂。所以这里的每句话里你认识的词都超过 90%，一组句子合计的目标是 98%（简单）、95%（中等，默认）或 90%（难）。熟悉的句子里只有一个生词，正是靠语境学会新词的机会。“认识的词”指词库里复习过或标记为认识的词，加上到你的级别为止的所有 HSK 词（也可以选到低一级为止，在“我 → 设置”里选）；揭示句子后下面的框会显示这个比例并列出其余的词。"
    },
    refs: [
      { en: "A metacognitive listening cycle (predict, listen, check, reflect, listen again) helped learners improve more than plain listening practice, especially weaker listeners.", zh: "元认知听力循环（预测、听、核对、反思、再听）比单纯的听力练习进步更大，尤其是听力较弱的学习者。", cite: C.vandergrift },
      { en: "Argues that listening lessons should train decoding of real speech, and use the text afterwards to find where understanding failed.", zh: "主张听力课应该训练对真实语音的解码，并在之后用文字找出理解出错的地方。", cite: C.field },
      { en: "Hearing speech while reading the same words helped learners segment the stream into words.", zh: "边听边看同样的文字，能帮助学习者把语流切分成词。", cite: C.charles },
      { en: "A meta-analysis of captioned video: captions gave large gains in listening comprehension and vocabulary.", zh: "字幕视频的元分析：字幕在听力理解和词汇上带来很大进步。", cite: C.montero13 },
      { en: "Captions helped learners of several languages, Chinese included; for Chinese, watching first without captions and then with them worked best.", zh: "字幕对学多种语言（包括中文）的人都有帮助；对中文来说，先不看字幕再看字幕效果最好。", cite: C.winke10 },
      { en: "Listening comprehension levels off at about 95 % known words, a lower bar than the 98 % needed for reading.", zh: "听力理解在认识约 95% 的词时趋于稳定，比阅读需要的 98% 低一些。", cite: C.vanzeeland },
      { en: "Listeners who knew at least 90 % of the words in a passage could understand it well; below about 80 % hardly anyone could.", zh: "认识文章里至少 90% 词的听者大多能听懂；低于约 80% 时几乎没人能听懂。", cite: C.bonk },
      { en: "Advanced learners needed about 98 % known words to understand spoken English well; vocabulary size explained much of the difference in listening scores.", zh: "高级学习者需要认识约 98% 的词才能很好地听懂英语口语；词汇量能解释听力成绩的大部分差异。", cite: C.staehr }
    ]
  }, ["lyssna"]);

  add("tonepairs", {
    en: {
      title: "Tone pairs",
      what: "Mandarin words are mostly two syllables, and a tone sounds different next to another tone than alone. Here are all 20 two-syllable tone combinations (1+1 to 4+neutral) with common words, read by the Azure voice (or the device voice without an Azure key). You can listen, shadow each pair, and take listening tests in rounds of 10.",
      how: ["Pick a pair and listen to several words with the same pattern until you can hum the melody.", "Shadow the words and say the pattern on its own (da-da) to feel it.", "Take the mixed listening test. After a round, practise the pairs you missed.", "Come back for short rounds over several days rather than one long session.", "“Many voices” (only while native recordings are switched on; off for now) plays two-syllable words inside real sentences from hundreds of native speakers. The word is blanked in the text; choose the tones you hear as they are said (after tone sandhi). Pairs you miss come back more often, and 2+3, 3+2 and 3+3 a little more often anyway."],
      why: "Learning tones as two-syllable patterns, with many different words, trains the shapes you actually hear in speech. Perception training of Mandarin tones has been shown to improve recognition, carry over to new words and voices, and even improve how learners pronounce tones. Tone 2 against tone 3 is the confusion that stays longest, also for advanced learners from Germanic languages, which is why 2+3, 3+2 and 3+3 come up a little more often in Many voices."
    },
    zh: {
      title: "声调组合",
      what: "普通话的词大多是两个音节，一个声调在别的声调旁边和单独读时听起来不一样。这里有全部 20 种双音节声调组合（1+1 到 4+轻声），配有常用词，由 Azure 语音朗读（没有 Azure 密钥时用设备语音）。你可以听、跟读每一组，并做每轮 10 题的听辨测试。",
      how: ["选一组，听几个同样模式的词，直到你能哼出它的旋律。", "跟读这些词，再单独说出这个模式（da-da）来体会它。", "做混合听辨测试。每轮结束后练习听错的组合。", "分几天做几轮短练习，而不是一次练很久。", "“多种声音”（只在母语录音打开时有；目前关闭）播放真实句子里的双音节词，说话人来自几百位母语者。文字里这个词是空着的，选出你听到的声调（变调之后的实际读音）。听错的组合会更常出现，2+3、3+2 和 3+3 本来也会多出现一些。"],
      why: "把声调当作双音节模式、用很多不同的词来学，练的正是你在口语里真正听到的形状。研究表明，普通话声调的听辨训练能提高识别率，能迁移到新词和新声音上，甚至能改善学习者的声调发音。二声和三声的混淆持续最久，母语是日耳曼语的高级学习者也是这样，所以在“多种声音”里 2+3、3+2 和 3+3 出现得稍多一些。"
    },
    refs: [
      { en: "Eight short training sessions improved American learners' tone identification by about 21 percentage points; the gain carried over to new words and speakers and was still there six months later.", zh: "八次短训练让美国学习者的声调识别提高了约 21 个百分点；进步迁移到新词和新说话人，六个月后依然保持。", cite: C.wang99 },
      { en: "The same perception-only training also made learners' own tone production better.", zh: "同样只练听辨的训练，也让学习者自己的声调发音变好了。", cite: C.wang03 },
      { en: "For learners with a Germanic first language (Dutch), Tone 2 versus Tone 3 was the most persistent confusion, for beginners and advanced learners alike.", zh: "对母语是日耳曼语（荷兰语）的学习者来说，二声和三声是最顽固的混淆，初学者和高级学习者都一样。", cite: C.zou22 },
      { en: "Many voices was not always better than a few: individual aptitude mattered too. So the app mixes the one-speaker word set with the many-voices sentences.", zh: "声音多并不总是比声音少更好：个人能力也有影响。所以应用把单一说话人的词和多种声音的句子结合起来。", cite: C.dong19 },
      { en: "A meta-analysis of 79 studies: training works when it combines many voices, many contexts (words, sentences) and feedback on every answer, which is how Many voices is built.", zh: "79 项研究的元分析：训练要同时有多种声音、多种语境（词、句子）和每次作答的反馈才有效，“多种声音”就是这样设计的。", cite: C.uchihara25 }
    ]
  }, ["tonpar"]);

  add("ear", {
    en: {
      title: "Ear training",
      what: "Short listening drills: pick the tone of single syllables (Tones), or tell apart syllables that differ in one sound, such as zh/j or an/ang (Minimal pairs). The app keeps track of which tones and sounds you mix up.",
      how: ["Listen, answer, and look at the right answer straight away.", "Replay the ones you got wrong and listen for the difference.", "Do a few minutes often. Your mix-ups appear under Pronunciation and the teacher can see them.", "Use a variety of words and voices (sentences, tone pairs) so you learn the sound, not one recording.", "Set your first language under 我 (Swedish, German or Spanish): Minimal pairs then pick the contrasts hardest for its speakers more often."],
      why: "You cannot reliably say a difference you cannot hear. Short drills with immediate feedback retrain your ear. Research on this kind of training finds that hearing many different words and voices is what makes the skill carry over to real speech."
    },
    zh: {
      title: "听辨训练",
      what: "简短的听力练习：判断单个音节的声调（声调），或者区分只有一个音不同的音节，比如 zh/j、an/ang（最小对立组）。应用会记录你混淆的声调和音。",
      how: ["听、作答，马上看正确答案。", "重听答错的，仔细听出差别。", "经常练几分钟。你的混淆会显示在“发音”页，老师也能看到。", "使用各种不同的词和声音（句子、声调组合），这样学到的是音本身，而不是某一段录音。", "在“我”里设置你的母语（瑞典语、德语或西班牙语）：最小对立对会更多地练这门语言的人最难分的音。"],
      why: "听不出的差别，就很难稳定地说出来。有即时反馈的短练习能重新训练你的耳朵。关于这类训练的研究发现，听很多不同的词和声音，才能让这种能力迁移到真实的口语中。"
    },
    refs: [
      { en: "Training with many words and many speakers (high-variability training) generalised to new words and voices.", zh: "使用大量词和多个说话人的训练（高变异性训练）能迁移到新词和新声音。", cite: C.logan },
      { en: "A review of decades of high-variability pronunciation training: it reliably improves perception and often production.", zh: "对几十年高变异性发音训练研究的综述：它能稳定提高听辨，也常常改善发音。", cite: C.thomson },
      { en: "Applied to Mandarin tones, this kind of training gave lasting gains.", zh: "用于普通话声调时，这类训练带来了持久的进步。", cite: C.wang99 },
      { en: "People who already know several languages learn a new one more easily, partly through awareness of how languages differ; this is why Settings has a first-language choice (Swedish, German, Spanish) that steers the minimal pairs and the pronunciation tips.", zh: "已经会几门语言的人学新语言更容易，部分原因是他们知道语言之间的差别；所以设置里可以选母语（瑞典语、德语、西班牙语），用来调整最小对立对和发音提示。", cite: C.hirosh },
      { en: "Perception training also improved pronunciation, though less than perception itself.", zh: "听辨训练也改善了发音，但不如对听辨本身的改善大。", cite: C.sakai18 }
    ]
  }, ["hor"]);

  add("library", {
    en: {
      title: "Shadow library",
      what: "All the sentences and phrases you can shadow: the sentence bank, phrases from scenes, words from your word bank with their example sentences, and texts you imported or generated.",
      how: ["Get words from your word bank, or import a file or pasted list.", "Tap Practice on any line to open it in the shadow player.", "Delete what you no longer need so the list stays useful."],
      why: "Shadowing works best on language you actually want to use. Practising whole phrases, not just single words, gives you ready-made chunks you can say fluently in real conversations."
    },
    zh: {
      title: "跟读素材库",
      what: "所有可以跟读的句子和短语：句子库、场景里的短语、词库中的词和例句，以及你导入或生成的文本。",
      how: ["从词库获取，或者导入文件、粘贴列表。", "点任意一行的“练习”，在跟读播放器里打开。", "删掉不再需要的，让列表保持有用。"],
      why: "跟读你真正想用的语言效果最好。练整句短语而不只是单词，能给你现成的语块，在真实对话里说得流利。"
    },
    refs: [{ en: "Much of fluent speech is made of prefabricated chunks that speakers store and retrieve whole.", zh: "流利的口语很大一部分由现成的语块构成，说话人整体储存、整体提取。", cite: C.wray }]
  }, ["bibliotek"]);

  add("pron", {
    en: {
      title: "Pronunciation progress",
      what: "An overview of your shadowing: how many recordings you have made, what you shadowed day by day, and your results in ear training (which tones and sounds you confuse).",
      how: ["Look for patterns: one tone or one sound that keeps going wrong.", "Go to Tone pairs or Ear training and drill exactly that.", "Shadow sentences that contain it, and compare pitch curves."],
      why: "Knowing your specific weak spots lets you spend your practice time where it matters. The numbers are from your drills (shadowing has no grades); the app does not judge your pronunciation automatically. Why no automatic score: speech-recognition feedback helps mostly single sounds, and all the studies are on English; no Mandarin tone scorer has been validated, and a wrong verdict is worse than none."
    },
    zh: {
      title: "发音进度",
      what: "跟读的总览：你录了多少次、每天跟读了什么，以及听辨训练的结果（你混淆的声调和音）。",
      how: ["找规律：某个声调或某个音总是出错。", "去“声调组合”或“听辨训练”专门练它。", "跟读含有这个音的句子，比较音高曲线。"],
      why: "知道自己的具体弱点，就能把练习时间花在最需要的地方。这些数字来自你的练习（跟读没有评分），应用不会自动评判你的发音。为什么没有自动评分：语音识别反馈主要对单个音有帮助，而且研究都是关于英语的；还没有经过验证的普通话声调评分，错误的判断比没有判断更糟。"
    },
    refs: [
      { en: "Speech-recognition feedback had a medium effect, large for single sounds and small for tones and melody; all 15 studies were on English.", zh: "语音识别反馈效果中等：对单个音大，对声调和语调小；15 项研究都是关于英语的。", cite: C.ngo24 }
    ]
  }, ["stat"]);

  add("review", {
    en: {
      title: "Review (spaced repetition)",
      what: "Flashcards for your word bank. You see a word, try to recall its sound and meaning, then turn the card and grade yourself. The FSRS algorithm schedules each card for the day you are likely to be about to forget it (aiming for 90 % recall).",
      how: ["Look at the word and really try to recall the pinyin, tones and meaning before you turn it. Say it aloud.", "Grade honestly: Again = could not recall, Hard = had to struggle, Good = recalled within about 3 seconds, Easy = use sparingly.", "Read the example sentence; tap words you do not know.", "Review a little every day. Missing days makes the pile grow.", "Once a word is well known, it also gets an English → Chinese card: you see the meaning, or a sentence with the word missing, and say or type the Chinese (characters or pinyin). Typed answers are checked, tones included. Turn it off on the start screen."],
      why: "Two of the best-supported findings in learning research: actively recalling something strengthens memory far more than re-reading it, and reviews spread out over time beat cramming. FSRS uses your own grades to estimate how well you remember each card, so you review less while remembering more."
    },
    zh: {
      title: "复习（间隔重复）",
      what: "词库的单词卡。看到一个词，先尝试回想读音和意思，然后翻卡给自己打分。FSRS 算法会把每张卡安排在你快要忘记的那一天（目标是 90% 记得）。",
      how: ["看到词后，翻卡之前认真回想拼音、声调和意思。说出声来。", "诚实打分：重来 = 想不起来，困难 = 很费劲，良好 = 大约 3 秒内想起，简单 = 少用。", "读例句，点不认识的词。", "每天复习一点。漏掉几天会让待复习的卡越积越多。", "一个词掌握得比较好以后，还会有一张“英文 → 中文”卡：看到意思，或者一句缺了这个词的句子，说出或写出中文（汉字或拼音）。写下的答案会被检查，包括声调。可以在开始页面关掉。"],
      why: "学习研究中证据最充分的两个发现：主动回忆比重读更能加强记忆；分散在不同时间的复习胜过临时突击。FSRS 根据你自己的打分估计你对每张卡的记忆程度，让你复习更少、记得更多。"
    },
    refs: [
      { en: "Practising retrieval (testing yourself) produced much better long-term memory than studying the material again.", zh: "练习提取（自我测试）带来的长期记忆远好于再学一遍。", cite: C.karpicke },
      { en: "A synthesis of hundreds of experiments: spaced practice beats massed practice, and the best gap grows with how long you want to remember.", zh: "对数百项实验的综合分析：分散练习胜过集中练习，最佳间隔随你想记住的时间而变长。", cite: C.cepeda },
      { en: "The memory model and scheduling method that FSRS is built on.", zh: "FSRS 所依据的记忆模型和排程方法。", cite: C.fsrs },
      { en: "Recognising a word and producing it are separate skills: practising from meaning to word built the ability to produce it, which recognition practice alone did less for.", zh: "认出一个词和说出一个词是两种不同的能力：从意思到词的练习培养了说出它的能力，而只练认读在这方面效果较差。", cite: C.webb09 },
      { en: "A meta-analysis of spacing in second-language learning: spacing has a medium-to-large effect, and short gaps that look fine on the same day lose on delayed tests.", zh: "第二语言学习中间隔练习的元分析：间隔有中到大的效果；当天看起来不错的短间隔，在延迟测试中会输。", cite: C.kimwebb22 },
      { en: "The best gap is a fraction of how long you want to remember: about 20–40 % of the delay for one week, 5–10 % for one year.", zh: "最佳间隔是你想记住的时间的一部分：记一周约 20–40%，记一年约 5–10%。", cite: C.cepeda08 }
    ]
  }, ["repetera"]);

  add("words", {
    en: {
      title: "Word bank",
      what: "All the words you are learning or know, with pinyin, meaning, HSK level and example sentences. Add words by typing or from a photo, and see your progress.",
      how: ["Add words you meet in real texts, scenes and listening, not only from lists.", "Tap a word to see details and example sentences, mark it ★ or send it to shadowing.", "Words you already know can be marked as known, one by one (I know this) or a whole HSK range at once, so they only come back as a check every couple of months.", "Check Progress now and then to see how your vocabulary grows.", "Progress ends with Trends (12 weeks: listening, dictation, tone pairs, typed recall, retention, speaking speed) and a monthly Voice diary: read the same passage and talk for a minute, then play the months side by side."],
      why: "Vocabulary size is one of the strongest predictors of how well you read and listen. Words met in context and then reviewed stick better than isolated list words. Progress shows skills over weeks rather than streaks or points: in the one independent study of a gamified app, time spent practising, not the game elements, went with learning."
    },
    zh: {
      title: "词库",
      what: "你在学或已经认识的所有词，带拼音、释义、HSK 等级和例句。可以打字或拍照添加，并查看进度。",
      how: ["多添加在真实文本、场景和听力中遇到的词，而不只是来自词表的词。", "点一个词查看详情和例句，标 ★ 或送去跟读。", "已经认识的词可以标为“已认识”：一个一个标（我认识这个词），或一次标一整段 HSK 等级；它们大约每两个月才出现一次做检查。", "不时看看“进度”，了解词汇量的增长。", "“进度”最后有“趋势”（12 周：听力、听写、声调组合、打字回忆、记住率、语速）和每月的“声音日记”：朗读同一段短文，再说一分钟，然后把几个月放在一起听。"],
      why: "词汇量是阅读和听力水平最强的预测因素之一。在语境中遇到、再加以复习的词，比孤立背词表记得更牢。“进度”显示几周来的能力变化，而不是连续天数或积分：在唯一一项对游戏化应用的独立研究中，与进步相关的是练习时间，而不是游戏元素。"
    },
    refs: [
      { en: "Readers needed to know about 98 % of the words in a text to understand it well without help.", zh: "读者需要认识文本中约 98% 的词，才能在没有帮助的情况下很好地理解。", cite: C.hu },
      { en: "Links vocabulary size to the share of a text you can understand.", zh: "把词汇量与能理解的文本比例联系起来。", cite: C.laufer },
      { en: "The standard reference on how vocabulary is learned, including learning from context and deliberate study.", zh: "关于词汇如何习得的经典著作，包括从语境中学习和刻意学习。", cite: C.nation },
      { en: "In an independent Duolingo study, learners liked the game elements, but time on task was what went with gains.", zh: "在一项独立的 Duolingo 研究中，学习者喜欢游戏元素，但与进步相关的是练习时间。", cite: C.loewen19 }
    ]
  }, ["ord", "lagg-till", "statistik"]);

  add("topic", {
    en: {
      title: "Quick topic",
      what: "Write what you are going to do or read about, and Claude writes words, example sentences and a short text on that topic at your level. You can shadow the text or add the words to Review.",
      how: ["Write a real upcoming situation or an interest (a trip, a meeting, a hobby).", "Choose the difficulty. Medium is at your level or slightly above.", "Read the text, tap unknown words, then listen to it read aloud.", "Add the words you want to keep, and shadow the text.", "Under the text, “Known words” shows how many of its words you know (from your word bank and level) and lists the rest. Below about 95 %, tap “Write it easier”."],
      why: "You learn most from texts you can mostly understand. When nearly every word is familiar you can guess the rest from context, and new words tied to a topic you care about are easier to remember."
    },
    zh: {
      title: "快速话题",
      what: "写下你要做的事或想读的话题，Claude 会按你的水平写出相关的词、例句和一篇短文。你可以跟读短文，或者把词加到复习里。",
      how: ["写一个即将发生的真实情境或兴趣（旅行、开会、爱好）。", "选择难度。“中”为你的水平或略高。", "阅读短文，点不认识的词，然后听朗读。", "添加想记住的词，并跟读短文。", "文本下面的“认识的词”显示你认识其中多少词（根据词库和水平），并列出其余的词。低于约 95% 时，点“写简单点”。"],
      why: "你从大部分都能看懂的文本中学到的最多。几乎每个词都熟悉时，就能从语境猜出其余的；和你关心的话题相关的新词也更容易记住。"
    },
    refs: [
      { en: "Readers needed to know about 98 % of the words in a text to understand it well without help.", zh: "读者需要认识文本中约 98% 的词，才能在没有帮助的情况下很好地理解。", cite: C.hu },
      { en: "Reading on your own needs about 98 % known words; about 95 % works only with support.", zh: "独立阅读需要认识约 98% 的词；约 95% 只有在有帮助时才行。", cite: C.laufer }
    ]
  }, ["amne"]);

  add("scenes", {
    en: {
      title: "Scenes",
      what: "A scene is a small course for one real situation (restaurant, taxi, bank, doctor…): key words, phrases you will say and hear, customs, a dialogue and a tip for trying it for real. Four steps: learn, customs, listen and speak, check yourself (8 of 10 to pass). The map shows your scenes as places.",
      how: ["Pick a situation you will actually be in, or one the map suggests.", "Learn the words and phrases and add them to Review and Shadow.", "Read the customs, then listen to the dialogue and shadow your lines.", "Take the quiz. When you pass, go and do it for real, then come back and note what happened.", "After the dialogue, “Talk with someone from the scene” is a role-play with a goal and hints before corrections. The quiz mixes in questions where you type the Chinese for an English prompt."],
      why: "Preparing for a concrete task gives a clear goal and makes you practise the exact language you will need. Set phrases are learned and used as whole chunks, and testing yourself at the end makes them stick."
    },
    zh: {
      title: "场景",
      what: "一个场景是针对一个真实情境（饭店、出租车、银行、看病……）的小课程：关键词、你要说和会听到的短语、习俗、一段对话，以及真实尝试的提示。四步：学习、习俗、听和说、自测（10 题对 8 题通过）。地图把你的场景显示为地点。",
      how: ["选一个你真的会遇到的情境，或者地图推荐的。", "学习词和短语，把它们加到复习和跟读里。", "读习俗，然后听对话并跟读你的台词。", "做测验。通过后去真实场景里试一试，回来记下发生了什么。", "对话之后，“和场景里的人聊天”是一个有目标的角色扮演，先给提示再纠正。测验里还有看英文、打出中文的题。"],
      why: "为具体任务做准备能给你清楚的目标，让你练习真正需要的语言。固定短语是作为整体语块来学和用的，最后的自测会让它们记得更牢。"
    },
    refs: [
      { en: "Task-based learning: practising language through real-world tasks with a clear outcome.", zh: "任务型学习：通过有明确结果的真实任务来练习语言。", cite: C.ellis },
      { en: "Fluent speakers rely heavily on stored phrases used as wholes.", zh: "流利的说话人大量依赖整体储存和使用的短语。", cite: C.wray },
      { en: "Taking a test on material improved long-term retention more than restudying it.", zh: "对材料进行测试比重新学习更能提高长期记忆。", cite: C.roediger },
      { en: "Learners who built their own answers learned the most from feedback, which is why the quiz also asks you to produce the Chinese.", zh: "自己组织答案的学习者从反馈中学到最多，所以测验也要求你说出中文。", cite: C.lystersaito }
    ]
  }, ["scenes", "scene", "karta"]);

  add("placement", {
    en: {
      title: "Placement test",
      what: "An adaptive test that estimates your level on the HSK scale. Each answer updates the estimate and the next question is chosen near it. Quick (about 3 minutes) uses vocabulary and listening; Deep (about 15 minutes) adds reading, grammar and tone pairs and gives a level per skill.",
      how: ["Answer honestly and do not look anything up. The level decides how hard everything else in the app is.", "In the yes/no vocabulary part, say Yes only if you know the word. Some words are made up, to catch guessing.", "On multiple-choice questions, answer from what you heard or read; a wild guess makes the estimate less precise.", "Afterwards, set up practice at your level and redo the test every few months."],
      why: "Practice works best a little above your current level. A yes/no vocabulary test with made-up words is a quick, well-studied way to estimate vocabulary size, and the fake words correct the score for over-claiming."
    },
    zh: {
      title: "分级测试",
      what: "一个自适应测试，在 HSK 等级上估计你的水平。每个回答都会更新估计，下一题会选在估计值附近。快速版（约 3 分钟）测词汇和听力；深入版（约 15 分钟）再加上阅读、语法和声调组合，给出每项技能的水平。",
      how: ["诚实作答，不要查。这个水平决定应用里其他内容的难度。", "在“认识/不认识”词汇部分，只有真认识才选“认识”。有些词是编造的，用来发现乱猜。", "选择题请根据听到或读到的作答；乱猜会让估计不准。", "测完后按你的水平设置练习，每隔几个月重测一次。"],
      why: "练习略高于当前水平时效果最好。带假词的“认识/不认识”词汇测试是一种快速、经过充分研究的估计词汇量的方法，假词能校正夸大认识的分数。"
    },
    refs: [
      { en: "Introduced the yes/no vocabulary test with made-up words to correct for guessing.", zh: "提出了带编造词的“认识/不认识”词汇测试，用来校正乱猜。", cite: C.meara },
      { en: "LexTALE: a 3-minute yes/no test with non-words that predicts overall proficiency well (for English; the same idea is used here for Chinese).", zh: "LexTALE：一个 3 分钟、带假词的“认识/不认识”测试，能很好地预测整体水平（针对英语；这里把同样的思路用于中文）。", cite: C.lextale }
    ]
  }, ["placement"]);

  add("idiom", {
    en: {
      title: "Idiom of the day",
      what: "One chengyu (four-character idiom) a day, with its meaning, the story behind it and example sentences.",
      how: ["Read the idiom and its story.", "Say it aloud a few times and read the examples.", "Add the ones you like to Review."],
      why: "Chengyu are common in writing, news and educated speech, and each one carries a piece of culture. They are best learned in context, a few at a time."
    },
    zh: {
      title: "每日成语",
      what: "每天一个成语，附有意思、背后的故事和例句。",
      how: ["读成语和它的故事。", "大声说几遍，读一读例句。", "把喜欢的加到复习里。"],
      why: "成语在书面语、新闻和正式口语中很常见，每一个都带着一段文化。最好在语境中学，每次学几个。"
    },
    note: { en: "No specific research behind this exercise; it is here for culture and reading.", zh: "这个练习没有特定的研究依据，主要是为了文化和阅读。" }
  }, ["idiom"]);
  add("write", {
    en: {
      title: "Write and rewrite",
      what: "Write a short text on your own, compare it with a model text Claude writes on the same task, pick up to three useful phrases from the model, then write your text again without looking.",
      how: ["Write first, without help. Gaps are fine: they show you what you are missing.", "Read the model and the notes on your text. Pick the phrases you wish you had used.", "Hide the model and rewrite your own text, using the phrases you picked.", "Shadow the model text afterwards if you like."],
      why: "When you try to say something and get stuck, you notice the gap. A model text right after that gives the missing pieces at the moment you are looking for them, and learners take far more from it than from a model shown first. Rewriting from memory turns noticing into use."
    },
    zh: {
      title: "写作和重写",
      what: "先自己写一段短文，然后和 Claude 就同一个任务写的范文比较，从范文中选最多三个有用的表达，再不看范文重写你的短文。",
      how: ["先写，不要查。写不出来没关系：这正说明你缺什么。", "读范文和对你短文的说明。选出你希望自己用过的表达。", "盖住范文，用你选的表达重写自己的短文。", "愿意的话，之后跟读范文。"],
      why: "想表达却卡住时，你会注意到自己的空白。紧接着看范文，正好在你寻找的时候给你缺的东西，学到的比先看范文多得多。凭记忆重写把注意到的变成会用的。"
    },
    refs: [
      { en: "In a write → compare with a model → rewrite task, learners noticed mostly the problems they had run into while writing, and used the model's solutions when they rewrote.", zh: "在“写 → 和范文比较 → 重写”的任务中，学习者主要注意到自己写作时遇到的问题，并在重写时用上了范文的解决办法。", cite: C.hanaoka }
    ]
  }, ["write"]);

  add("talk", {
    en: {
      title: "Talk with someone from the scene",
      what: "A short role-play in Chinese with a person from the scene, with a goal to reach (for example to change a reservation). When you make a mistake you first get a hint, so you can try to fix it yourself.",
      how: ["Read the goal, then answer the opener in Chinese.", "When a hint appears, edit your sentence and send it again before you look at the answer.", "Finish to get a short list of what went well and what to fix.", "Shadow the corrected sentences."],
      why: "Real conversation forces you to put words together under time pressure and to make yourself understood. Feedback that asks you to correct yourself (a prompt) helps more than simply hearing the right form (a recast), because you do the retrieval. AI chat partners show gains in studies, but the studies are short and often poorly controlled, so judge this by whether you actually say more Chinese."
    },
    zh: {
      title: "和场景里的人对话",
      what: "用中文和场景里的一个人进行简短的角色扮演，要完成一个目标（比如改订位）。说错时先给你提示，让你自己改。",
      how: ["读目标，然后用中文回答开场白。", "出现提示时，先改你的句子再发一次，再看答案。", "结束后得到一份简短的反馈：哪里好，哪里要改。", "跟读改正后的句子。"],
      why: "真实对话逼你在时间压力下组织句子，并让别人听懂。让你自己改正的反馈（提示）比只听到正确说法（重述）更有用，因为是你自己去提取。研究显示 AI 聊天伙伴有效果，但这些研究时间短，对照往往不严，所以要看你是不是真的说了更多中文。"
    },
    refs: [
      { en: "Conversation with feedback improved grammar and vocabulary, and the effect held on delayed tests.", zh: "带反馈的对话提高了语法和词汇，效果在延迟测试中也保持。", cite: C.mackey },
      { en: "Prompts that let the learner self-correct led to more repair than recasts.", zh: "让学习者自我纠正的提示比重述带来更多修正。", cite: C.lyster },
      { en: "A meta-analysis of feedback in classrooms: prompts beat recasts, most clearly in free production.", zh: "课堂反馈的元分析：提示比重述有效，在自由表达中最明显。", cite: C.lystersaito },
      { en: "The effects of corrective feedback are medium-sized and last over time.", zh: "纠正性反馈的效果中等，而且能持续。", cite: C.li10 }
    ]
  }, []);

  add("fluency", {
    en: {
      title: "Speak freely",
      what: "Two fluency exercises with no model voice and no pronunciation verdicts: 4/3/2 (tell the same thing in 4, then 3, then 2 minutes) and Retell (hear a short story, retell it twice). The app measures speaking time, pauses and an estimate of syllables per second from the microphone level.",
      how: ["Pick a topic you know well, so the challenge is speed, not content.", "Keep talking until the time runs out; go around words you do not know instead of stopping.", "In each new round, say the same things faster and with fewer pauses.", "Compare your rounds in the table and listen to the first and the last."],
      why: "Fluency is a separate skill from knowing words: it grows when you use what you know under time pressure. Repeating the same content with less time made speech faster and smoother, and the gain carried over to new topics."
    },
    zh: {
      title: "自由说",
      what: "两个流利度练习，没有示范声音，也不评判发音：4/3/2（同样的内容先说 4 分钟，再 3 分钟，再 2 分钟）和复述（听一个小故事，复述两遍）。应用根据麦克风音量测量说话时间、停顿和每秒音节的估计。",
      how: ["选一个你熟悉的话题，这样挑战在速度，不在内容。", "一直说到时间结束；不会的词就绕过去，不要停下来。", "每一轮把同样的内容说得更快、停顿更少。", "在表格里比较各轮，听听第一轮和最后一轮。"],
      why: "流利是一种和词汇量不同的能力：在时间压力下使用已会的语言，它才会增长。用更短的时间重复同样的内容让说话更快更顺，而且这种进步能迁移到新话题上。"
    },
    refs: [
      { en: "Described the 4/3/2 activity: speech got faster and had fewer hesitations from round to round.", zh: "提出 4/3/2 活动：一轮比一轮说得快、犹豫少。", cite: C.nation89 },
      { en: "With 4/3/2 practice, learners' fluency improved and carried over to new topics, but only when the content was repeated.", zh: "用 4/3/2 练习后，学习者的流利度提高并迁移到新话题，但只在内容重复时才有效。", cite: C.dejong }
    ],
    note: { en: "The speed is estimated from loudness peaks without speech recognition and can be off by about 20 %. Compare your own rounds rather than a fixed number.", zh: "语速是在没有语音识别的情况下根据音量峰值估计的，可能有约 20% 的误差。请和自己的几轮比较，而不是和固定数字比较。" }
  }, ["fluency"]);

  add("hanzi", {
    en: {
      title: "Character parts",
      what: "Under a word, open Character parts to see what each character is built from: a meaning part and a sound part for most characters, with a short hint. ✍ Write shows the stroke order and lets you trace the character or write it from memory.",
      how: ["Look at the meaning part (red) and the sound part (blue).", "Check if the sound part sounds like the character; often it does, or rhymes.", "If you want to write by hand: watch the stroke order, trace, then write from memory."],
      why: "About 80 % of characters combine a meaning part and a sound part. Learners who are taught these parts remember characters better and can guess at new ones. Writing by hand helps character recognition, but typing pinyin is what most adult learners use every day, so writing is optional here."
    },
    zh: {
      title: "汉字部件",
      what: "在一个词下面打开“汉字部件”，看每个字由什么组成：大多数字有形旁和声旁，还有简短提示。✍ 写 显示笔顺，可以描写或默写。",
      how: ["看形旁（红色）和声旁（蓝色）。", "看看声旁读音是否和这个字一样；常常一样或押韵。", "想手写的话：先看笔顺，再描写，最后默写。"],
      why: "大约 80% 的汉字由形旁和声旁组成。学过这些部件的学习者记字更好，也能猜新字。手写有助于认字，但大多数成年学习者每天用的是拼音输入，所以这里手写是可选的。"
    },
    refs: [
      { en: "Learners taught the radicals of characters remembered new characters better.", zh: "学过偏旁的学习者对新字记得更好。", cite: C.taft },
      { en: "Learners rated strategies that use a character's parts and sound as among the most useful.", zh: "学习者认为利用部件和读音的策略最有用。", cite: C.shen },
      { en: "Handwriting strengthened character recognition; pinyin typing strengthened sound.", zh: "手写加强了字形认知；拼音输入加强了语音。", cite: C.guan },
      { en: "Handwriting gave better later word recognition and meaning accuracy than pinyin typing or reading alone.", zh: "手写比拼音输入或只读，带来更好的词语认读和意思准确度。", cite: C.cao13 }
    ],
    note: { en: "Character data: Make Me a Hanzi (LGPL / Arphic Public License). Stroke tool: Hanzi Writer (MIT).", zh: "汉字数据：Make Me a Hanzi（LGPL / Arphic 公共许可证）。笔画工具：Hanzi Writer（MIT）。" }
  }, []);
  add("stories", {
    en: {
      title: "Stories",
      what: "Easy story series in episodes, written by Claude for the words you know (aim: about 98 % known words) and checked against your word bank. Each episode: hear it first without the text, then read it with tap-to-look-up. The app counts the characters you read.",
      how: ["Pick a genre and, if you like, one topic for the whole series: the same words then come back in every episode.", "Play the episode and follow the story without the text. It is fine to miss words.", "Read it. Tap only the words that stop you; guess the rest from context.", "Tap “I have read it” and go on to the next episode. Many easy episodes beat one hard text."],
      why: "Reading a lot of easy, interesting text (extensive reading) builds vocabulary and reading speed; the gains are largest for adults. It only works when almost every word is known, which is why each episode is measured and rewritten when it has too many new words."
    },
    zh: {
      title: "故事",
      what: "Claude 按你认识的词写的分集简单故事（目标：约 98% 的词认识），并用你的词库检查。每一集先不看文字听，再读，点词可以查。应用会统计你读了多少字。",
      how: ["选一个类型，愿意的话给整个系列定一个话题：这样每集都会出现同样的词。", "播放这一集，不看文字跟着故事听。漏掉一些词没关系。", "读一遍。只点那些让你读不下去的词；其他的根据上下文猜。", "点“我读完了”，接着读下一集。多读几集简单的胜过读一篇难的。"],
      why: "大量阅读简单有趣的文字（泛读）能增加词汇量、提高阅读速度；对成年人效果最大。但只有几乎所有的词都认识时才有效，所以每一集都会测量，生词太多就重写。"
    },
    refs: [
      { en: "A meta-analysis of extensive reading studies: reading proficiency improved, most for adults and with longer programmes.", zh: "泛读研究的元分析：阅读能力提高，成年人和较长的项目效果最大。", cite: C.jeonday },
      { en: "Comfortable reading needs about 98 % known words.", zh: "轻松阅读需要认识约 98% 的词。", cite: C.laufer }
    ]
  }, ["stories"]);
  add("teacher", {
    en: {
      title: "Teacher",
      what: "Claude as your teacher, with tools: it can read your profile, activity, results, word bank and scenes, suggest changes (you approve them), and remember notes about you. Practice mode (checkbox above the input) makes it answer in Chinese and give a hint before it corrects you.",
      how: ["Ask about anything: a word, a grammar point, what to practise this week, how the app works.", "Turn on Practice mode to chat in Chinese. When a hint comes, try to fix your sentence yourself before asking for the answer.", "Approve or decline the changes it suggests (new words, weekly targets); you can undo them."],
      why: "Feedback that makes you correct yourself (a prompt) helps more than being handed the right form (a recast), and the effect lasts. Language models are good at sentence-level corrections and model sentences but weaker on text structure and on what fits a situation, so treat style advice with care."
    },
    zh: {
      title: "老师",
      what: "Claude 作为你的老师，带有工具：它可以查看你的资料、活动、成绩、词库和场景，提出修改建议（由你批准），并记住关于你的笔记。练习模式（输入框上方的勾选框）让它用中文回答，并在纠正前先给提示。",
      how: ["什么都可以问：一个词、一个语法点、这周练什么、应用怎么用。", "打开练习模式用中文聊天。出现提示时，先自己改句子，再要答案。", "批准或拒绝它提出的修改（新词、每周目标）；可以撤销。"],
      why: "让你自己改正的反馈（提示）比直接给出正确形式（重述）更有用，效果也更持久。语言模型擅长句子层面的纠正和例句，但在篇章结构和是否符合场合方面较弱，所以对文风建议要谨慎。"
    },
    refs: [
      { en: "Prompts beat recasts, most clearly when learners build their own answers.", zh: "提示比重述有效，在学习者自己组织答案时最明显。", cite: C.lystersaito },
      { en: "Corrective feedback has medium-sized effects that last over time.", zh: "纠正性反馈的效果中等，而且能持续。", cite: C.li10 }
    ]
  }, ["teacher"]);
})();
