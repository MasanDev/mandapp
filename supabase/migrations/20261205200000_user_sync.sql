-- Mandapp: the learner's own data on the account, so it follows them to new devices (core/sync.js).
-- One row per document: a word (w:<id>), the profile, a day of the review log (log:<day>:<device>), the activity counters
-- of one device (act:<device>), a phrase in the Shadow library (si:<id>), an exercise store (kv:/sk:<name>) or a setting
-- (ls:<name>). The app decides what a document is; the server only stores JSON and keeps the newest version.
-- Never synced: API keys, the sign-in session, voice recordings and other audio, cached voices, the sentence bank.
-- Conflicts: last writer wins per document, by the time the change was made on the device (client_ts). Append-only data
-- (log, activity) is written per device, so two devices never overwrite each other there.
-- Deleted with the account (on delete cascade).

create sequence if not exists public.user_data_rev;

create table if not exists public.user_data (
  user_id    uuid not null references auth.users (id) on delete cascade,
  key        text not null check (length(key) between 1 and 200),
  value      jsonb,                                   -- null when deleted
  deleted    boolean not null default false,
  client_ts  bigint not null default 0,               -- ms since 1970 when the device made the change
  device     text check (length(device) <= 64),       -- random id per browser (not tied to the person)
  rev        bigint not null default nextval('public.user_data_rev'),   -- order of changes, for "what is new since"
  updated_at timestamptz not null default now(),
  primary key (user_id, key),
  constraint user_data_value_size check (value is null or pg_column_size(value) <= 1048576)
);
create index if not exists user_data_user_rev on public.user_data (user_id, rev);
comment on table public.user_data is 'The learner''s own app data (words, reviews, progress, settings), one JSON document per row. Written through sync_push, read through sync_pull. No keys, recordings or audio.';

alter table public.user_data enable row level security;
-- the learner can see and remove their own rows directly; writes go through sync_push (newest wins, limits)
drop policy if exists "own data read" on public.user_data;
create policy "own data read" on public.user_data for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own data delete" on public.user_data;
create policy "own data delete" on public.user_data for delete to authenticated using (user_id = (select auth.uid()));

-- Limits in the settings table (Supabase Studio → settings)
insert into public.settings (key, value, note) values
  ('sync_max_docs', '40000', 'Most synced documents (words, phrases, log days, settings) per account'),
  ('sync_max_batch', '500', 'Most documents in one sync_push call')
on conflict (key) do nothing;

-- Push changed documents: p_rows = [{ key, value, deleted, ts }]. A row is only written when it is at least as new as
-- the stored one. Returns { rev, applied, stale: [keys the server has a newer version of] }.
create or replace function public.sync_push(p_device text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r jsonb; k text; n_applied int := 0; stale text[] := '{}'; done boolean; ins boolean; max_rev bigint := 0; cur_rev bigint;
  n_docs int;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be an array' using errcode = '22023'; end if;
  if jsonb_array_length(p_rows) > public.setting_num('sync_max_batch') then raise exception 'too many rows in one call' using errcode = '54000'; end if;
  -- one push at a time per account, so rev numbers of one account become visible in order (sync_pull never skips one)
  perform pg_advisory_xact_lock(hashtextextended('user_data:' || uid::text, 0));
  select count(*) into n_docs from public.user_data where user_id = uid;

  for r in select * from jsonb_array_elements(p_rows) loop
    k := r->>'key';
    if k is null or length(k) = 0 or length(k) > 200 then continue; end if;
    if n_docs >= public.setting_num('sync_max_docs') and not exists (select 1 from public.user_data where user_id = uid and key = k) then
      raise exception 'too many documents on this account' using errcode = '54000';
    end if;
    insert into public.user_data as d (user_id, key, value, deleted, client_ts, device)
    values (uid, k,
      case when coalesce((r->>'deleted')::boolean, false) then null else r->'value' end,
      coalesce((r->>'deleted')::boolean, false),
      coalesce((r->>'ts')::bigint, 0), left(p_device, 64))
    on conflict (user_id, key) do update
      set value = excluded.value, deleted = excluded.deleted, client_ts = excluded.client_ts, device = excluded.device,
          rev = nextval('public.user_data_rev'), updated_at = now()
      where excluded.client_ts >= d.client_ts
    returning true, d.rev, (d.xmax = 0) into done, cur_rev, ins;
    if done then
      n_applied := n_applied + 1; max_rev := greatest(max_rev, cur_rev);
      if ins then n_docs := n_docs + 1; end if;
    else
      stale := stale || k;
    end if;
    done := null;
  end loop;
  return jsonb_build_object('rev', max_rev, 'applied', n_applied, 'stale', to_jsonb(stale));
end $$;

-- What changed since p_since (a rev from an earlier pull), oldest first, without this device's own writes.
-- Returns { rows: [{ key, value, deleted, ts, device, rev }], rev: the highest rev seen, more: true when there is more }.
create or replace function public.sync_pull(p_since bigint default 0, p_device text default null, p_limit int default 1000) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); lim int := least(greatest(coalesce(p_limit, 1000), 1), 2000);
  rows jsonb; top bigint; n int;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  with page as (
    select key, value, deleted, client_ts, device, rev from public.user_data
    where user_id = uid and rev > coalesce(p_since, 0) order by rev limit lim
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'value', value, 'deleted', deleted, 'ts', client_ts, 'device', device, 'rev', rev) order by rev)
           filter (where p_device is null or device is distinct from p_device), '[]'::jsonb),
         max(rev), count(*)
    into rows, top, n from page;
  return jsonb_build_object('rows', rows, 'rev', coalesce(top, coalesce(p_since, 0)), 'more', n >= lim);
end $$;

revoke all on function public.sync_push(text, jsonb) from public, anon;
revoke all on function public.sync_pull(bigint, text, int) from public, anon;
grant execute on function public.sync_push(text, jsonb) to authenticated;
grant execute on function public.sync_pull(bigint, text, int) to authenticated;
