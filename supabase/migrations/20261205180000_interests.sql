-- Interests: aggregates for deciding what to generate next, and a guard on what the app may store.
-- The tables (bank_interests, user_interests) are in 20261205100000_content_bank.sql. The app (modules/interests.js) mirrors
-- the learner's confirmed interests and open suggestions there; the optional free text stays on the device.
-- Only aggregates leave the database for AI work (tools/bank): counts per interest, never user ids or e-mail addresses.

-- at most 8 confirmed interests per learner (the app allows 8) and at most 6 open suggestions
create or replace function public.user_interests_limit() returns trigger
language plpgsql security invoker set search_path = public as $$
declare n int; cap int := case when new.confirmed then 8 else 6 end;
begin
  select count(*) into n from public.user_interests
    where user_id = new.user_id and confirmed = new.confirmed and interest_id <> new.interest_id;
  if n >= cap then
    raise exception 'too many interests' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists user_interests_limit on public.user_interests;
create trigger user_interests_limit before insert or update on public.user_interests
  for each row execute function public.user_interests_limit();

-- learners per interest (confirmed) next to how many sentences the bank has on it: the weekly Batch run fills the topics
-- with many learners and few sentences first. Read by the service role (Supabase Studio, tools/bank/bank.py demand).
create or replace view public.interest_demand as
  select i.id as interest, i.en,
         count(distinct u.user_id) filter (where u.confirmed) as learners,
         count(distinct u.user_id) filter (where not u.confirmed) as suggested_only,
         coalesce((select sum(b.sentences) from public.bank_supply b where b.topic = i.id), 0) as sentences
  from public.bank_interests i
  left join public.user_interests u on u.interest_id = i.id
  group by i.id, i.en, i.sort
  order by learners desc, i.sort;
revoke all on public.interest_demand from anon, authenticated;
comment on view public.interest_demand is 'Aggregates only: learners per interest and sentences per interest. Service role / admin.';
