-- HSK levels move from HSK 2.0 (1–6, 7 = above 6) to HSK 3.0, the 2025 exam syllabus (hsk.json; see
-- tools/hsk/build_hsk.py): 1–6, 7 = HSK 7–9 (one vocabulary band in the syllabus), 8 = words outside the lists.
-- After this migration, re-upload the bank (tools/bank/bank.py retag-bank, then upload) so every row has the new tag.
alter table public.bank_sentences drop constraint if exists bank_sentences_hsk_check;
alter table public.bank_sentences add constraint bank_sentences_hsk_check check (hsk between 1 and 8);
comment on column public.bank_sentences.hsk is 'lowest HSK 3.0 level (2025 syllabus) where every word is known; 7 = HSK 7–9, 8 = outside the lists';
comment on column public.bank_words.hsk is 'HSK 3.0 level (2025 syllabus); 7 = HSK 7–9';
