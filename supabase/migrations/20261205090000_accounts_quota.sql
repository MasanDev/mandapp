-- Mandapp: accounts, AI quota and abuse protection.
-- Every AI call from the app goes through the Edge Functions ai and tts (supabase/functions), which call quota_check()
-- before Claude/Azure and log_usage() after. The keys to Claude and Azure live only as Edge Function secrets.
-- Privacy: we store the e-mail (in auth.users), an anonymous user id, the plan, and per call: model, tokens, cost and a
-- salted hash of the IP address. No names, no prompts, no answers, no voice recordings.

-- ---------- settings: limits Mattias can change in Supabase Studio (Table editor → settings) ----------
create table public.settings (
  key text primary key,
  value jsonb not null,
  note text,
  updated_at timestamptz not null default now()
);
insert into public.settings (key, value, note) values
  ('free_daily_usd',        '0.04',  'AI cost per free account and day (UTC), in USD'),
  ('free_monthly_usd',      '0.30',  'AI cost per free account and calendar month, in USD (the plan aims at ≤ 0.25 per active user)'),
  ('ambassador_multiplier', '4',     'Ambassadors get this many times the free quota'),
  ('global_monthly_cap_usd','150',   'Total AI cost per month for all free/ambassador accounts; at the cap the free AI pauses until next month'),
  ('global_daily_cap_usd',  '12',    'Total AI cost per day for all free/ambassador accounts (stops a sudden spike)'),
  ('ip_daily_usd',          '0.15',  'AI cost per IP address and day across all accounts (stops making new accounts for more quota)'),
  ('calls_per_minute',      '12',    'AI calls per account and minute'),
  ('max_tokens',            '8000',  'Highest max_tokens a free/ambassador call may ask for'),
  ('tts_max_chars',         '600',   'Longest text one read-aloud call may send'),
  ('ai_paused',             'false', 'true = all AI for free/ambassador accounts is off (emergency switch)');

-- ---------- profiles: one row per account ----------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'ambassador', 'plus', 'owner')),
  quota_multiplier numeric,              -- null = the plan's default; set e.g. 2 to give one account double quota
  blocked boolean not null default false,
  blocked_reason text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
comment on table public.profiles is 'One row per account. plan: free | ambassador | plus | owner (owner = Mattias: no quota). blocked = no AI.';

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- ai_usage: one row per AI call ----------
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('text', 'tts')),
  model text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  chars int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  pooled boolean not null default true,  -- counts against the global cap (free/ambassador); false for owner/plus
  ip_hash text,
  status int
);
create index ai_usage_user_at on public.ai_usage (user_id, at desc);
create index ai_usage_ip_at on public.ai_usage (ip_hash, at desc);
create index ai_usage_at on public.ai_usage (at desc);

-- running totals for the whole service, so the global caps are one row lookup
create table public.service_daily (
  day date primary key,
  cost_usd numeric(12, 6) not null default 0,
  pooled_cost_usd numeric(12, 6) not null default 0,
  calls int not null default 0
);

alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.ai_usage enable row level security;
alter table public.service_daily enable row level security;
-- signed-in users can read their own profile; everything else only through the functions below (or service_role)
create policy "own profile" on public.profiles for select to authenticated using (user_id = (select auth.uid()));

-- ---------- helpers ----------
create function public.setting_num(k text) returns numeric
language sql stable security definer set search_path = '' as $$
  select (value #>> '{}')::numeric from public.settings where key = k
$$;

-- What a user may still spend. p_ip_hash is null when the app only asks for the meter.
create function public.quota_status(p_user uuid, p_ip_hash text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pr public.profiles;
  mult numeric; day_lim numeric; mon_lim numeric;
  day_used numeric; mon_used numeric; ip_used numeric := 0; per_min int;
  g_day numeric; g_mon numeric;
  reason text := null;
  t0 timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  m0 timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
begin
  select * into pr from public.profiles where user_id = p_user;
  if not found then
    insert into public.profiles (user_id) values (p_user) on conflict do nothing;
    select * into pr from public.profiles where user_id = p_user;
  end if;
  mult := coalesce(pr.quota_multiplier, case pr.plan when 'ambassador' then public.setting_num('ambassador_multiplier') else 1 end);
  day_lim := public.setting_num('free_daily_usd') * mult;
  mon_lim := public.setting_num('free_monthly_usd') * mult;
  select coalesce(sum(cost_usd), 0) into day_used from public.ai_usage where user_id = p_user and at >= t0;
  select coalesce(sum(cost_usd), 0) into mon_used from public.ai_usage where user_id = p_user and at >= m0;
  select count(*) into per_min from public.ai_usage where user_id = p_user and at >= now() - interval '1 minute';
  if p_ip_hash is not null then
    select coalesce(sum(cost_usd), 0) into ip_used from public.ai_usage where ip_hash = p_ip_hash and at >= t0 and pooled;
  end if;
  select coalesce(sum(pooled_cost_usd) filter (where day = (now() at time zone 'utc')::date), 0),
         coalesce(sum(pooled_cost_usd), 0)
    into g_day, g_mon from public.service_daily where day >= (m0 at time zone 'utc')::date;

  if pr.blocked then reason := 'blocked';
  elsif pr.plan in ('owner', 'plus') then reason := null;   -- not limited by the free quota (plus gets its own quota later)
  elsif (select value = 'true'::jsonb from public.settings where key = 'ai_paused') then reason := 'paused';
  elsif per_min >= public.setting_num('calls_per_minute') then reason := 'rate';
  elsif day_used >= day_lim then reason := 'user_day';
  elsif mon_used >= mon_lim then reason := 'user_month';
  elsif p_ip_hash is not null and ip_used >= public.setting_num('ip_daily_usd') * greatest(mult, 1) then reason := 'ip_day';
  elsif g_day >= public.setting_num('global_daily_cap_usd') then reason := 'global_day';
  elsif g_mon >= public.setting_num('global_monthly_cap_usd') then reason := 'global_month';
  end if;

  return jsonb_build_object(
    'ok', reason is null, 'reason', reason, 'plan', pr.plan,
    'pooled', pr.plan not in ('owner', 'plus'),
    'day_used', round(day_used, 6), 'day_limit', case when pr.plan in ('owner', 'plus') then null else day_lim end,
    'month_used', round(mon_used, 6), 'month_limit', case when pr.plan in ('owner', 'plus') then null else mon_lim end,
    'max_tokens', public.setting_num('max_tokens'), 'tts_max_chars', public.setting_num('tts_max_chars'),
    'resets_day', t0 + interval '1 day', 'resets_month', m0 + interval '1 month');
end $$;

-- Called by the Edge Functions after each AI call.
create function public.log_usage(p_user uuid, p_kind text, p_model text, p_in int, p_out int, p_cache_read int, p_cache_write int,
  p_chars int, p_cost numeric, p_pooled boolean, p_ip_hash text, p_status int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ai_usage (user_id, kind, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, chars, cost_usd, pooled, ip_hash, status)
  values (p_user, p_kind, p_model, coalesce(p_in, 0), coalesce(p_out, 0), coalesce(p_cache_read, 0), coalesce(p_cache_write, 0), coalesce(p_chars, 0), coalesce(p_cost, 0), p_pooled, p_ip_hash, p_status);
  insert into public.service_daily (day, cost_usd, pooled_cost_usd, calls)
  values ((now() at time zone 'utc')::date, coalesce(p_cost, 0), case when p_pooled then coalesce(p_cost, 0) else 0 end, 1)
  on conflict (day) do update set cost_usd = public.service_daily.cost_usd + excluded.cost_usd,
    pooled_cost_usd = public.service_daily.pooled_cost_usd + excluded.pooled_cost_usd, calls = public.service_daily.calls + 1;
  update public.profiles set last_seen_at = now() where user_id = p_user;
end $$;

-- The app's quota meter: the signed-in user's own status (no IP).
create function public.my_quota() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.quota_status((select auth.uid()), null)
$$;

revoke all on function public.setting_num(text), public.quota_status(uuid, text), public.log_usage(uuid, text, text, int, int, int, int, int, numeric, boolean, text, int), public.my_quota(), public.handle_new_user() from public, anon, authenticated;
grant execute on function public.quota_status(uuid, text), public.log_usage(uuid, text, text, int, int, int, int, int, numeric, boolean, text, int), public.setting_num(text) to service_role;
grant execute on function public.my_quota() to authenticated;

-- ---------- admin views for Supabase Studio (schema admin is not exposed through the API) ----------
create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;
create view admin.users as
  select p.user_id, u.email, p.plan, p.quota_multiplier, p.blocked, p.blocked_reason, p.created_at, p.last_seen_at,
    coalesce((select sum(cost_usd) from public.ai_usage a where a.user_id = p.user_id and a.at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'), 0) as cost_today_usd,
    coalesce((select sum(cost_usd) from public.ai_usage a where a.user_id = p.user_id and a.at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'), 0) as cost_month_usd,
    (select count(*) from public.ai_usage a where a.user_id = p.user_id) as calls_total
  from public.profiles p join auth.users u on u.id = p.user_id;
create view admin.daily as
  select d.day, d.cost_usd, d.pooled_cost_usd, d.calls,
    (select count(distinct user_id) from public.ai_usage a where a.at >= d.day and a.at < d.day + 1) as active_ai_users
  from public.service_daily d order by d.day desc;
create view admin.month as
  select date_trunc('month', day)::date as month, sum(cost_usd) as cost_usd, sum(pooled_cost_usd) as pooled_cost_usd,
    public.setting_num('global_monthly_cap_usd') as cap_usd, sum(calls) as calls
  from public.service_daily group by 1 order by 1 desc;
