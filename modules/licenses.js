/* Sources and licences (#licenses, linked from 我 → Settings → About). Every data file, library, font and service the
   published app uses, with its licence. Keep this list in step with the repo: a new data file or library = a new row here.
   Developer-mode tools (core/dev.js) are listed separately because they are not part of the published app. */
(function () {
  "use strict";
  const DATA = [
    { name: "CC-CEDICT", what: "Dictionary: pinyin and English meanings (cedict.txt), also the word lists in Tone pairs (audio/tonpar.json).", by: "MDBG and contributors", lic: "CC BY-SA 4.0", url: "https://cc-cedict.org/wiki/", licUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
    { name: "HSK vocabulary lists", what: "Which HSK level (1–6) each word belongs to (hsk.json), used for levels, known words and the placement test.", by: "Based on the HSK 2.0 vocabulary published by Chinese Testing International", lic: "Word lists used as reference data", url: "https://www.chinesetest.cn/" },
    { name: "Make Me a Hanzi", what: "Character parts: meaning and sound component of each character (hanzi-parts.json, cut down from dictionary.txt).", by: "Shaunak Kishore and contributors", lic: "GNU LGPL (dictionary data)", url: "https://github.com/skishore/makemeahanzi", licUrl: "https://github.com/skishore/makemeahanzi/blob/master/COPYING" },
    { name: "Hanzi Writer data", what: "Stroke order graphics in ✍ Write, loaded from jsDelivr when first used.", by: "David Chanin, from Make Me a Hanzi graphics (Arphic Technology fonts)", lic: "Arphic Public License", url: "https://github.com/chanind/hanzi-writer-data", licUrl: "https://github.com/chanind/hanzi-writer-data/blob/master/ARPHICPL.TXT" },
    { name: "Sentence bank (temporary)", what: "Everyday sentences in the sentence bank, Listen first and Shadow: Free ST Chinese Mandarin Corpus (audio/stcmds.json, audio/rost.json, CC BY-NC-ND 4.0), AISHELL-3 transcripts (audio/aishell.json, Apache 2.0) and 83 Tatoeba sentences (audio/tatoeba.json, CC BY-NC 4.0, author per sentence). Text only, no recordings. These will be replaced by Mandapp's own sentence bank before the public launch.", by: "Surfingtech (OpenSLR 38) · Beijing Shell Shell Technology (OpenSLR 93) · Tatoeba contributors", lic: "CC BY-NC-ND 4.0 · Apache 2.0 · CC BY-NC 4.0", url: "https://openslr.org/38/" }
  ];
  const CODE = [
    { name: "ts-fsrs", what: "Spaced repetition scheduling (FSRS).", lic: "MIT", url: "https://github.com/open-spaced-repetition/ts-fsrs" },
    { name: "Hanzi Writer", what: "Stroke order animation and writing practice.", lic: "MIT", url: "https://github.com/chanind/hanzi-writer" },
    { name: "Microsoft Speech SDK for JavaScript", what: "Fallback for the Azure voice (loaded from jsDelivr only when needed).", lic: "MIT", url: "https://github.com/microsoft/cognitive-services-speech-sdk-js" },
    { name: "Fonts", what: "Bricolage Grotesque, Figtree, JetBrains Mono, Noto Sans SC and Noto Serif SC, served by Google Fonts.", lic: "SIL Open Font License 1.1", url: "https://fonts.google.com/" }
  ];
  const SERVICES = [
    { name: "Anthropic Claude", what: "Generated texts, sentences, scenes and the teacher, through your Mandapp account (or with your own key)." },
    { name: "Alibaba Cloud Model Studio (Qwen)", what: "Optional text model and Chinese voices, with your own key." },
    { name: "Microsoft Azure AI Speech", what: "Chinese voices, through your Mandapp account (or with your own key)." },
    { name: "Supabase (EU, Frankfurt)", what: "Accounts, sign-in by e-mail code and the AI quota, in the published app only." },
    { name: "PostHog (EU)", what: "Anonymous usage statistics without cookies, in the published app only." },
    { name: "Cloudflare Pages", what: "Hosting of the published app." }
  ];
  const DEV = [
    { name: "Syllable model", what: "Exact syllable boundaries in Shadow (align.js). Built from snu-nia-12/wav2vec2-large-xlsr-53_nia12_phone-pinyin_chinese, which has no stated licence, so the model files are not published." },
    { name: "onnxruntime-web", what: "Runs the syllable model (vendor/ort, MIT)." },
    { name: "modern-screenshot", what: "Screenshots in tester feedback (vendor/modern-screenshot, MIT)." }
  ];

  function render(el, qs, ctx) {
    const h = ctx.h, t = window.t;
    const link = (url, text) => url ? h("a", { href: url, target: "_blank", rel: "noopener" }, text) : text;
    const row = x => h("div", { class: "card stack", style: "gap:4px" },
      h("b", null, link(x.url, x.name)),
      h("div", { class: "note" }, t(x.what)),
      x.by ? h("div", { class: "small" }, x.by) : null,
      x.lic ? h("div", { class: "small" }, h("span", { class: "tag" }, x.licUrl ? link(x.licUrl, x.lic) : x.lic)) : null);
    el.replaceChildren(h("div", { class: "stack" },
      h("div", { class: "note" }, "Mandapp is built on open data and open source. Thank you to everyone behind these projects."),
      h("h3", null, "Data"), ...DATA.map(row),
      h("h3", null, "Code and fonts"), ...CODE.map(row),
      h("h3", null, "Services"), h("div", { class: "note" }, "Used only when you add a key for them. Their own terms apply to what they generate."), ...SERVICES.map(row),
      window.MANDAPP_DEV ? h("h3", null, "Developer mode only") : null,
      ...(window.MANDAPP_DEV ? DEV.map(row) : []),
      h("div", { class: "note" }, "Native recordings are not included at the moment. Words and sentences are read by the AI voice you choose, or by your device's voice.")));
  }

  Mandapp.modules.register({ id: "licenses", views: [{ id: "licenses", title: "Sources and licences", render }] });
  I18N.add("zh", {
    "Sources and licences": "来源与许可", "About": "关于",
    "Mandapp is built on open data and open source. Thank you to everyone behind these projects.": "Mandapp 基于开放数据和开源软件。感谢这些项目背后的每一个人。",
    "Data": "数据", "Code and fonts": "代码与字体", "Services": "服务", "Developer mode only": "仅限开发者模式",
    "Used only when you add a key for them. Their own terms apply to what they generate.": "只有在你添加相应密钥时才会使用。它们生成的内容适用其各自的条款。",
    "Native recordings are not included at the moment. Words and sentences are read by the AI voice you choose, or by your device's voice.": "目前不包含真人录音。词语和句子由你选择的 AI 语音或设备语音朗读。"
  });
})();
