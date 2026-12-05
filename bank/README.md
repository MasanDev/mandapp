# Mandapp sentence bank

`sentences.json` is Mandapp's own sentence bank: every sentence in the sentence bank, Listen first, Shadow (Explore,
today's session), the placement test and the word cards' "Shadow N sentences with …" link comes from here. It replaced
the ST-CMDS, AISHELL-3 and Tatoeba sentences on 2026-12-05, whose licences did not allow commercial use.

## Format

One object per sentence, sorted by HSK level:

| key | meaning |
|---|---|
| `id` | `s` + first 12 hex digits of sha1(zh); stable, also the id in Supabase (`bank_sentences.id`) |
| `zh`, `en` | sentence and English translation |
| `pinyin` | numbered pinyin with **written** tones (`yi1`, `bu4`); the app applies tone sandhi itself |
| `hsk` | lowest HSK 3.0 level (2025 syllabus, `hsk.json`) at which every word is known (same rule as `modules/coverage.js`); 7 = HSK 7–9, 8 = words outside the lists. Until 2026-12-05 this was the HSK 2.0 level; `bank.py retag-bank` recomputed every tag locally |
| `w` | words (dictionary segmentation, CC-CEDICT + HSK) |
| `p` | grammar pattern ids from `modules/grammar-patterns.js` found by their regex (can over-match) |
| `focus` | the pattern the sentence was written to show (reliable) |
| `t` | topic ids (`tools/bank/topics.py`, also `bank_interests` in Supabase) |
| `r` | register: `spoken`, `neutral` or `written` |
| `run` | the generation run |

`hidden.json` (optional) lists ids to leave out, for sentences found to be bad after the fact.

## How it is made

`tools/bank/bank.py` (see the docstring at the top):

1. `plan` picks level × topic × five target HSK words (least covered first) × one grammar pattern per request.
2. `run` sends the requests to **Claude Sonnet 5.5** through the Message Batches API (half price), 10 sentences each,
   with structured output. Pinyin, words, level and patterns are computed locally, never by the AI.
3. Every sentence is checked by **Claude Haiku 5.5** (batch, 25 per request): grammar, naturalness, translation,
   pinyin in context, level, safety, vagueness. Accepted = no problem (or only a translation the checker corrected),
   naturalness ≥ 4 of 5, and the computed level at most one above the level it was written for.
4. `export` merges every run's accepted sentences into `bank/sentences.json`; `upload` upserts them into Supabase.
5. `retag-bank` recomputes the level tags (and words and patterns) of the whole bank after `hsk.json` or the grammar
   patterns change, without any AI call.

The script needs `ANTHROPIC_API_KEY` (or `ant auth login`), never a key in the repo. Run state is kept in
`tools/bank/runs/<run>/` (git-ignored), so a run can be resumed without paying twice.

## On the server

`supabase/migrations/20261205100000_content_bank.sql`: `bank_sentences` (with a 384-dimension `embedding`, filled by
`supabase/functions/bank-embed`), `bank_words`, `bank_chars`, `bank_interests`, the learner's `user_interests` and
`bank_seen` (sentences already given to a learner, never offered again as new), and the functions `bank_pick` (new
sentences for the signed-in learner, by level, topics and closeness to their interests) and `bank_mark_seen`.

While the bank is small the app loads `sentences.json` as a static pack (`SENT_PACKS` in `skugga.js`). Once it grows
past a few thousand sentences the app should ask `bank_pick` instead of loading the whole file.

## On the server (published app)

The published app (with a backend) does not load this file. It asks Supabase for a few hundred sentences at a time with
`bank_pick` (level, interests, a word, not seen before) and reports shown ones with `bank_mark_seen`, so a learner never gets
the same new sentence twice. The Cloudflare build leaves `bank/` out (tools/write-config.mjs). The personal copy still loads it.

The sentences reach Supabase as a migration, because the cloud session cannot reach Supabase directly:
`python3 tools/bank/bank.py sql --out supabase/migrations/<timestamp>_bank_seed.sql` after `export`. Use a new file name for
each new export (applied migrations do not run again); the insert is an upsert. `bank.py upload` does the same with a service key.
