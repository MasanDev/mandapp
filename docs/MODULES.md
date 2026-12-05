# Modules

Every part of Mandapp registers itself with `Mandapp.modules` (`core/modules.js`). The tab bar, the router and the cards on
the Home start screen are built from that registry. The built-in parts (Shadow, Topic, Review, Words) are registered at the
end of the main script in `index.html`; new parts live in their own file.

## Adding an exercise

1. Create `modules/<name>.js`.
2. Add `<script src="modules/<name>.js"></script>` at the end of `index.html` (after the main script).
3. Add the file to `FILES` in `sw.js` and bump the cache version `C`.

```js
(function () {
  "use strict";
  Mandapp.modules.register({
    id: "idiom",                                     // unique id
    tab: { label: "Idiom", icon: "成", order: 50 },   // optional: own tab in the bottom bar (order: Home 5, Shadow 10, Scenes 20, Review 30, Words 40; the teacher is a corner button and the scene map a 图 button in the header, not tabs)
    views: [{                                         // pages, opened with #<view id>
      id: "idiom", title: "Idiom of the day",
      tab: "idiom",                                   // which tab is highlighted (default: the module's own tab, if any)
      focus: false,                                   // true hides the header (full-screen exercise)
      render(el, qs, ctx) { el.replaceChildren(ctx.h("p", null, "Hello")); }   // el = <section id="v-idiom">, created on first use
    }],
    home: { order: 20, label: "Idiom of the day", render(el, ctx) { /* append a card to el, or return false to show nothing */ } },   // label: name in Customize Home
    activities: [{ type: "idiom", label: "Learn an idiom", unit: "idioms", href: "#idiom", perDay: () => 1, group: "ord" }],   // counted per day, for weekly goals; group = the Home bar (tab) it sits under: skugga, listen, scenes or ord (built-in types are mapped in modules/week.js)
    init(ctx) { /* runs once when storage is ready */ }
  });
  I18N.add("zh", { "Idiom": "成语", "Idiom of the day": "每日成语", "Hello": "你好" });   // the module's own strings
})();
```

`render` runs every time the view is shown (also after a language change), so it should draw from state, not append.

## The context object (`ctx`, also `Mandapp.app`)

| Name | What it is |
|---|---|
| `h(tag, attrs, ...children)` | creates an element (`class`, `onclick`, `style` … as attributes) |
| `$(selector)`, `toast(text)`, `openSheet(contentElement)`, `closeSheet()` | UI helpers |
| `profile()`, `saveProfile(p)` | the learner profile: `level`, `placement`, `minutesPerDay`, `daysPerWeek`, `focus`, `goals`, `goalDate`, `interests` (free text, device only), `interestIds` (see `Mandapp.interests`), `newPerDay` |
| `addWords(list, card?)` | bulk add `[{ hanzi, extra }]` without a toast per word; `card` can transform the new card (e.g. known) |
| `words()` | all word cards (`hanzi`, `pinyin`, `en`, `card` (FSRS), `hsk` …) |
| `hsk()` | `{ word: HSK level 1–6 }` |
| `loadDict()`, `lookup(w)`, `bestEntry(w)`, `cleanDefs(defs)` | CC-CEDICT dictionary |
| `segment(text)`, `pinyinNode(p)`, `pinyinText(p)`, `zhText(text, target?, pinyin?)` | Chinese text helpers; `zhText` draws pinyin above each character and makes words tappable |
| `Ruby.text(zh, pinyin?, { mode, onWord, tones })` (global, core/ruby.js) | Chinese with pinyin above each character, tone colours, tap to show when hidden. Use it wherever a module shows pinyin; never put pinyin on a separate line |
| `speak(text)`, `speakBtn(text)` | read aloud with the device voice |
| `hasClaude()`, `claude(prompt, { modelTier })` | Claude with the learner's key; answers JSON. `modelTier`: `quick`, `default`, `complex` |
| `claudeCall(body, tier)`, `models` | a raw Messages API request (for tool use): you pass `model`, `system`, `tools`, `messages` …, it returns the response JSON and throws `{ code }` like `claude`. See `modules/teacher-chat.js` for a tool loop |
| `sampleMsg(error)` | a readable error message for a failed Claude call |
| `profileSummary()`, `explainIn()` | text to put in prompts: the learner, and the language explanations should be in |
| `kv` | a small IndexedDB key/value store: `await kv.get(key)`, `await kv.set(key, value)` (prefix keys with the module id) |
| `dayKey()`, `fmtIvl(ms)` | dates |
| `SK()` | the shadow part: `sentences()` (the sentence bank: native recordings when a pack has `native: true`, otherwise text items read by Azure), `audio(item)` (Blob, or null without native audio or an Azure key: fall back to `ctx.speak`), `sayWord(zh)` (a word: AI voice or device voice; a native source can be plugged in with `WORD_SOURCE` in skugga.js), `nativeOn()`, `whenReady()`, `startTopic(words, title)`, `shadowTexts(lines, { title, source })` (shadow any Chinese lines `[{ zh, pinyin?, sv?, voice?, style? }]`, read by Azure), `show(view)` |
| `Mandapp.difficulty` | difficulty of generated Chinese: `prompt(area)` (a sentence for the prompt), `picker(area)` (the Easy/Medium/Hard control), `base()` (HSK level from the placement test); areas `shadow`, `listen`, `topic`, `scene` |
| `Mandapp.interests` | the learner's interests (fixed list = `bank_interests`): `ids()`, `summary()` (for prompts), `order(items)` / `pick(items)` (lean a list of sentences with `topics` towards the interests), `suggest(ids, by)` (shown on Home for a yes/no), `picker(set, onChange)` |
| `Mandapp.voice` | Azure read-aloud: `speak(text, o)`, `blob(text, o)` (mp3 Blob), `on()` |

## Exercise info (the i button)

`modules/info.js` puts a small round **i** button right of the page title on every view that has an info entry, and opens an
overlay with what the exercise is, how to do it, why it helps and the research behind it. A new exercise adds its own entry:

```js
Mandapp.info.add("idiom", {
  en: { title: "Idiom of the day", what: "…", how: ["step", "step"], why: "…" },
  zh: { title: "每日成语", what: "…", how: ["…"], why: "…" },
  refs: [{ en: "what the study found", zh: "…", cite: "Author, A. (Year). Title. Journal, vol(issue), pages." }],   // only real, checked works
  note: { en: "optional footnote", zh: "…" }
}, ["idiom"]);   // view ids whose header shows the button
```

`Mandapp.info.button(key)` returns the same button for use inside a view (e.g. a focus view without the header);
`Mandapp.info.open(key)` opens the overlay.

## Activity log

`Mandapp.activity.record(type, n = 1)` counts what the learner did today (stored in localStorage, kept 400 days).
`Mandapp.activity.thisWeek()` returns `{ type: count }` for the current week (Monday–Sunday), `since(date)` for any period
and `all()` the whole log. The built-in types are `shadow`, `listen`, `tonepairs`, `readText`, `review` and `newWord`.
The built-in types are joined by `idiom`.

## Weekly plan

The "This week" card (`modules/week.js`) turns the learner's minutes per day, days per week and focus into weekly targets for
every activity type that declares one of:

- `perMin` + `weight`: items per minute and a share of the study time (doubled when one of its `focus` tags is in the learner's focus);
- `perDay(profile)`: a fixed amount per study day (new words, the idiom).

`href` is where the row links. The plan is fixed for the week once made; `Mandapp.week.reset()` rebuilds it (the placement test calls it).

## Start screen order

The start screen is the Home tab (`#hem`, the default view). It shows only the modules' home cards, sorted by `home.order`: teacher's comment 0, placement prompt 0.5, this week 1, current scene 1.5, idiom of the day 2. Today's shadow session stays on the Shadow tab.

## Language

Write all text in English. Text passed to `h()` or written in HTML is translated automatically when the whole text node is a
key in the dictionary. Text built from parts needs a template: `t("Added {w}", { w })`, and plurals `t.n("{n} word", "{n} words", n)`.
Add the Chinese strings with `I18N.add("zh", {...})`. `I18N.lang()` is the current language, and the `langchange` event fires
when it changes. Elements with `data-noi18n` are never translated (use it for user content).

## Teacher tools

The Teacher tab (`modules/teacher-chat.js`) sends every tool in `Mandapp.teacherTools` to Claude. A module can add its own:

```js
Mandapp.teacherTools.register({ name: "get_idioms", description: "…", input_schema: { type: "object", properties: {}, additionalProperties: false },
  run(input, ctx) { return { … }; } });                                   // read tool: runs at once

Mandapp.teacherTools.register({ name: "add_words", write: true, description: "…", input_schema: { … },
  describe(input, ctx) { return "Add 3 words: …"; },                     // text on the approval card (built locally)
  async apply(input, ctx) { return { result: { … }, undo: { … } }; },    // runs only after the learner presses Approve
  async revert(undo, ctx) { … } });                                       // the Undo button
```

Write tools never run without approval, should check their input themselves (limits, ranges), and must not delete
anything the learner made. The built-in write tools are in `modules/teacher-write.js`.

## Results

`modules/results.js` gives the teacher `get_results`: how the learner did in each exercise, weakest first, with app links
(tone pairs per pair and mix-ups, single tones and sound contrasts, shadowing and Listen-first ratings, word review). The shadow part supplies
its numbers through `SK().results()`. A new exercise that keeps scores can add its own read tool the same way.
`#hor?q=31` practises tone pair 3+1 in Tone pairs (the old `#tonpar` page was merged into `#hor`; `#tonpar` links are redirected).

## Memory

`Mandapp.memory` (`modules/memory.js`) holds short notes about the learner: `list()`, `add(text, source)`, `remove(id)`,
`summary()`. The summary is part of `ctx.profileSummary()`, so every prompt that uses it sees the notes.

## Level

`Mandapp.level` (modules/level.js) reads the level from the profile: `get()` → `{ band, theta, label }` (band 0 = beginner, θ from the placement test, e.g. 4.4), `sentenceBand(zh)` (HSK band covering 90 % of the words) and `fits(zh, [lo, hi])`. Use it instead of parsing `profile.level` when picking or generating content.
