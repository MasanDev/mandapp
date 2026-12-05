-- Mandapp content bank: shared sentences (generated once with Claude via Batch, checked, tagged), word notes,
-- characters, the fixed interest list, each learner's interests and which sentences each learner has already seen.
-- Accounts (public.profiles, quota) live in 20261205090000_accounts_quota.sql (backend thread).
-- Everything in the bank is public content: anyone may read rows with status 'ok'; only the service role writes.
-- Per-learner tables (bank_seen, user_interests) belong to the learner: RLS user_id = auth.uid(), deleted with the account.

create extension if not exists vector with schema extensions;

-- ------------------------------------------------------------------ sentences
create table if not exists public.bank_sentences (
  id          text primary key,                    -- 's' + first 12 hex of sha1(zh): stable across imports
  zh          text not null unique,
  pinyin      text not null,                       -- numbered, written tones ('wo3 hai2 mei2 chi1 ne5'); app applies sandhi
  en          text not null,
  hsk         smallint not null check (hsk between 1 and 7),   -- lowest HSK 2.0 level where every word is known; 7 = above 6
  target      smallint,                            -- level the sentence was written for
  chars       smallint not null default 0,         -- Han characters
  words       text[] not null default '{}',        -- segmented words (CC-CEDICT + HSK)
  patterns    text[] not null default '{}',        -- grammar pattern ids from modules/grammar-patterns.js (regex, may over-match)
  focus       text,                                -- the pattern the sentence was written to show (reliable)
  topics      text[] not null default '{}',        -- bank_interests.id
  register    text not null default 'neutral' check (register in ('spoken', 'neutral', 'written')),
  status      text not null default 'ok' check (status in ('ok', 'hidden', 'rejected')),
  check_note  jsonb,                               -- the second model's verdict (natural 1–5, problems, note)
  source      text not null default 'batch' check (source in ('batch', 'rewrite', 'manual')),
  run         text,                                -- generation run (tools/bank/runs/<run>)
  audio_path  text,                                -- Storage path once the shared audio exists
  embedding   extensions.vector(384),              -- gte-small on English + topics (supabase/functions/bank-embed)
  created_at  timestamptz not null default now()
);
create index if not exists bank_sentences_hsk on public.bank_sentences (hsk) where status = 'ok';
create index if not exists bank_sentences_words on public.bank_sentences using gin (words);
create index if not exists bank_sentences_patterns on public.bank_sentences using gin (patterns);
create index if not exists bank_sentences_topics on public.bank_sentences using gin (topics);
create index if not exists bank_sentences_embedding on public.bank_sentences using hnsw (embedding extensions.vector_cosine_ops);

-- ------------------------------------------------------------------ word notes (ordförklaringar) and characters
create table if not exists public.bank_words (
  word        text primary key,
  hsk         smallint,
  pinyin      text,
  en          text,
  note        jsonb,            -- { meaning, usage, confusables: [{word, diff}], examples: [sentence id] }
  updated_at  timestamptz not null default now()
);
create table if not exists public.bank_chars (
  char        text primary key,
  parts       jsonb,            -- components (Make Me a Hanzi decomposition)
  mnemonic    text,
  updated_at  timestamptz not null default now()
);

-- ------------------------------------------------------------------ interests
create table if not exists public.bank_interests (
  id    text primary key,       -- tools/bank/topics.py
  en    text not null,
  zh    text not null,
  sort  smallint not null default 0
);
insert into public.bank_interests (id, en, zh, sort) values
  ('daily','Daily life','日常生活',1), ('food','Food & cooking','美食',2), ('travel','Travel','旅行',3),
  ('transport','Getting around','交通',4), ('work','Work & office','工作',5), ('business','Business','商务',6),
  ('tech','Tech & IT','科技',7), ('study','School & studying','学习',8), ('sports','Sports & fitness','运动',9),
  ('football','Football','足球',10), ('music','Music','音乐',11), ('film','Film & TV','影视',12),
  ('books','Books & reading','阅读',13), ('shopping','Shopping','购物',14), ('money','Money','理财',15),
  ('family','Family & friends','家人朋友',16), ('social','Social life','社交',17), ('nature','Nature & weather','自然天气',18),
  ('pets','Pets & animals','宠物',19), ('culture','Chinese culture','中国文化',20), ('games','Games & hobbies','游戏爱好',21),
  ('city','Living in China','在中国生活',22), ('news','News & society','新闻社会',23), ('science','Science & environment','科学环境',24)
on conflict (id) do update set en = excluded.en, zh = excluded.zh, sort = excluded.sort;

-- the learner's interests (personal data: visible, editable and deleted with the account; only aggregates go to AI)
create table if not exists public.user_interests (
  user_id     uuid not null references auth.users (id) on delete cascade,
  interest_id text not null references public.bank_interests (id) on delete cascade,
  confirmed   boolean not null default true,        -- suggested by the app = false until the learner confirms
  created_at  timestamptz not null default now(),
  primary key (user_id, interest_id)
);

-- sentences a learner has been given (förbrukade): never offered again as new. Saved/hard sentences come back through
-- the learner's own review (FSRS), not through this table.
create table if not exists public.bank_seen (
  user_id     uuid not null references auth.users (id) on delete cascade,
  sentence_id text not null references public.bank_sentences (id) on delete cascade,
  seen_at     timestamptz not null default now(),
  primary key (user_id, sentence_id)
);
create index if not exists bank_seen_user_time on public.bank_seen (user_id, seen_at desc);

-- ------------------------------------------------------------------ row level security
alter table public.bank_sentences enable row level security;
alter table public.bank_words enable row level security;
alter table public.bank_chars enable row level security;
alter table public.bank_interests enable row level security;
alter table public.user_interests enable row level security;
alter table public.bank_seen enable row level security;

drop policy if exists "bank sentences readable" on public.bank_sentences;
create policy "bank sentences readable" on public.bank_sentences for select using (status = 'ok');
drop policy if exists "bank words readable" on public.bank_words;
create policy "bank words readable" on public.bank_words for select using (true);
drop policy if exists "bank chars readable" on public.bank_chars;
create policy "bank chars readable" on public.bank_chars for select using (true);
drop policy if exists "interests readable" on public.bank_interests;
create policy "interests readable" on public.bank_interests for select using (true);

drop policy if exists "own interests" on public.user_interests;
create policy "own interests" on public.user_interests for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own seen" on public.bank_seen;
create policy "own seen" on public.bank_seen for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ------------------------------------------------------------------ picking sentences for a learner
-- New sentences for the signed-in learner: status ok, at most p_max_hsk, not seen before, optionally on the given topics,
-- nearest to p_query (an embedding of the learner's interests/goal/current scene) or random. The app then keeps those
-- with > 90 % known words (Mandapp.coverage.listenOk) and marks the ones it shows with bank_mark_seen.
create or replace function public.bank_pick(
  p_max_hsk  int,
  p_min_hsk  int default 1,
  p_topics   text[] default null,
  p_query    extensions.vector(384) default null,
  p_limit    int default 50
) returns setof public.bank_sentences
language sql stable security invoker set search_path = public, extensions as $$
  select s.* from public.bank_sentences s
  where s.status = 'ok' and s.hsk between p_min_hsk and p_max_hsk
    and (p_topics is null or s.topics && p_topics)
    and not exists (select 1 from public.bank_seen x where x.user_id = auth.uid() and x.sentence_id = s.id)
  order by case when p_query is null then random() else 0 end,
           case when p_query is null then 0 else s.embedding <=> p_query end
  limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.bank_mark_seen(p_ids text[])
returns void language sql security invoker set search_path = public as $$
  insert into public.bank_seen (user_id, sentence_id)
  select auth.uid(), unnest(p_ids) where auth.uid() is not null
  on conflict do nothing;
$$;

-- Demand per interest × level for the weekly Batch run: how many sentences exist, and how many learners with that
-- interest at that level. Aggregates only (no user ids), read by the service role from tools/bank (bank.py demand).
create or replace view public.bank_supply as
  select t as topic, s.hsk, count(*) as sentences
  from public.bank_sentences s, unnest(s.topics) t
  where s.status = 'ok'
  group by t, s.hsk;
revoke all on public.bank_supply from anon, authenticated;

grant execute on function public.bank_pick(int, int, text[], extensions.vector, int) to authenticated;
grant execute on function public.bank_mark_seen(text[]) to authenticated;
