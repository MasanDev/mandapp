# Mandapp

A personal app for learning Chinese. The UI is in English or Simplified Chinese (switch under Settings, or in the placement test).

- **`index.html`** is the app, with four tabs: **Shadow** (start screen: today's session, the shadow player, Listen first (listening comprehension on longer native sentences), tone pairs, ear training, library, pronunciation), **Topic** (phrases, dialogue and a text to read for a situation, where every word and line can be regenerated with ↻), **Review** (word cards with FSRS) and **Words** (word bank, add by typing or photo, progress). Data is stored locally in the browser (IndexedDB). The Claude features call the Anthropic API directly from the browser with your own API key, which is added under Settings and only stored in the browser (localStorage). Without a key everything except the Claude features works.
- **`core/i18n.js`** is the language layer. Code and HTML are written in English; `t("English text", {vars})` translates, and a DOM observer translates static and generated text whose whole content matches a key. **`lang/zh.js`** holds the Chinese strings.
- **`core/modules.js`** is the module registry and the activity log. Tabs, routing and cards on the start screen are built from the registry, so a new exercise is one file in `modules/` plus one `<script>` tag. See **[docs/MODULES.md](docs/MODULES.md)**.
- **`modules/placement.js`** is the placement test: study time, focus, goal and interests, then adaptive tests for vocabulary, listening, reading and tones. The result sets the learner's level in the profile.
- **`modules/week.js`**, **`modules/teacher.js`**, **`modules/idiom.js`** make the start screen: this week's exercises with status (from the activity log and your time/focus), a short comment from the teacher when something is new (Claude, at most once a day), and an idiom of the day (Claude picks seven per week; a built-in list without a key).
- **`skugga.js`** is the shadowing part (recording against native audio, pitch curves (no automatic judgement of pronunciation), loop mode, today's session with sentence repetition, tone pairs, sentence bank and ear training). It is loaded by `index.html`. `skugga.html` only redirects old links to `index.html`.
- **`align.js`** splits the pitch curves syllable by syllable. It runs a speech recognition model in the browser with onnxruntime-web (`vendor/ort/`, MIT). The model is in `models/` in two parts (116 MB, downloaded once and cached by the service worker). It comes from [snu-nia-12/wav2vec2-large-xlsr-53_nia12_phone-pinyin_chinese](https://huggingface.co/snu-nia-12/wav2vec2-large-xlsr-53_nia12_phone-pinyin_chinese), shrunk to 8 layers (see `tools/ml/`). No judgement of pronunciation is shown.
- `artifact/` is the older version that runs as a Claude artifact (left as is; export words from there and import them in `index.html`).
- `plan.html` is the original plan.

`analysis.js` is shared between the shadow part and the main app.
