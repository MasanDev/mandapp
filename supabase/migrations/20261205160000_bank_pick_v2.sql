-- The app now gets its example sentences from the server instead of downloading the whole bank (2026-12-05).
-- bank_pick v2: adds p_word (sentences containing a word, for "New sentence containing a word" and links from word cards)
-- and p_exclude (sentences the app already holds but has not shown yet), and returns only what the app needs (no embedding).
-- bank_mark_seen ignores ids that are not in the bank (old local sentences), so one stray id cannot fail the whole call.

drop function if exists public.bank_pick(int, int, text[], extensions.vector, int);

create or replace function public.bank_pick(
  p_max_hsk  int,
  p_min_hsk  int default 1,
  p_topics   text[] default null,
  p_word     text default null,
  p_exclude  text[] default null,
  p_query    extensions.vector(384) default null,
  p_limit    int default 50
) returns table (id text, zh text, pinyin text, en text, hsk smallint, words text[], patterns text[], focus text, topics text[], register text)
language sql volatile security invoker set search_path = public, extensions as $$
  select s.id, s.zh, s.pinyin, s.en, s.hsk, s.words, s.patterns, s.focus, s.topics, s.register
  from public.bank_sentences s
  where s.status = 'ok' and s.hsk between p_min_hsk and p_max_hsk
    and (p_topics is null or s.topics && p_topics)
    and (p_word is null or strpos(s.zh, p_word) > 0)
    and (p_exclude is null or not (s.id = any (p_exclude)))
    and not exists (select 1 from public.bank_seen x where x.user_id = auth.uid() and x.sentence_id = s.id)
  order by case when p_query is null then random() else 0 end,
           case when p_query is null then 0 else s.embedding <=> p_query end
  limit least(greatest(p_limit, 1), 300);
$$;

create or replace function public.bank_mark_seen(p_ids text[])
returns void language sql security invoker set search_path = public as $$
  insert into public.bank_seen (user_id, sentence_id)
  select auth.uid(), x from unnest(p_ids) x
  where auth.uid() is not null and exists (select 1 from public.bank_sentences s where s.id = x)
  on conflict do nothing;
$$;

revoke all on function public.bank_pick(int, int, text[], text, text[], extensions.vector, int) from public, anon;
grant execute on function public.bank_pick(int, int, text[], text, text[], extensions.vector, int) to authenticated;
grant execute on function public.bank_mark_seen(text[]) to authenticated;
