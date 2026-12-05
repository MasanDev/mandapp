-- Retention promised in privacy.html ("How long we keep it"):
--   * the salted IP hash in ai_usage is only needed for today's per-IP quota: cleared after 30 days
--   * AI usage rows are kept 13 months (monthly quota, cost history), then deleted
-- Runs every night with pg_cron. Change the policy text and this file together.

create extension if not exists pg_cron with schema pg_catalog;

create or replace function admin.prune_usage() returns void
language sql security definer set search_path = public as $$
  update public.ai_usage set ip_hash = null where ip_hash is not null and at < now() - interval '30 days';
  delete from public.ai_usage where at < now() - interval '13 months';
  delete from public.service_daily where day < (now() - interval '13 months')::date;
$$;
revoke all on function admin.prune_usage() from public;

-- same job name = the schedule is replaced, so re-running the migration is safe
select cron.schedule('mandapp-prune-usage', '17 3 * * *', 'select admin.prune_usage()');
