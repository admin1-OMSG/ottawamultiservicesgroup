-- First-party, consented visits. No event history or user-level attributes.
-- Only a bounded integer counter is writable, and only through a no-argument RPC.
create schema omsg_visit;
revoke all on schema omsg_visit from public, anon, authenticated;
grant usage on schema omsg_visit to anon, authenticated;

create table public.omsg_daily_visits (
  day date primary key,
  visits integer not null default 0 check (visits between 0 and 2000),
  limited boolean not null default false,
  window_minute integer not null default 0,
  window_count smallint not null default 0 check (window_count between 0 and 12)
);
alter table public.omsg_daily_visits enable row level security;
revoke all on public.omsg_daily_visits from public, anon, authenticated;
grant select (day, visits, limited) on public.omsg_daily_visits to authenticated;
create policy "Active admins can read daily visit totals"
on public.omsg_daily_visits for select to authenticated
using (exists (select 1 from public.admin_users a where a.id = (select auth.uid()) and a.is_active));

-- Mark the first (partial) day. Do not backfill zeros before deployment.
insert into public.omsg_daily_visits(day) values ((now() at time zone 'America/Toronto')::date);

-- Keep the privileged operation in an unexposed schema. Reject calls outside
-- the production site, automation agents, prefetches and signed-in admins.
create function omsg_visit.count_active()
returns void language plpgsql security definer set search_path = '' as $$
declare
  h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  agent text := coalesce(h->>'user-agent', '');
  local_day date := (now() at time zone 'America/Toronto')::date;
  minute_num integer := floor(extract(epoch from now()) / 60)::integer;
begin
  if current_setting('request.method', true) is distinct from 'POST'
     or coalesce(h->>'origin', '') not in ('https://ottawamultiservicesgroup.com','https://www.ottawamultiservicesgroup.com')
     or coalesce(h->>'sec-fetch-mode', 'cors') <> 'cors'
     or coalesce(h->>'purpose', h->>'sec-purpose', '') ~* 'prefetch|prerender'
     or coalesce(h->>'dnt', '') = '1' or coalesce(h->>'sec-gpc', '') = '1'
     or agent !~* 'Mozilla/|Chrome/|Safari/|Firefox/'
     or agent ~* 'bot|spider|crawler|scrapy|headless|selenium|playwright|puppeteer|lighthouse|pagespeed|facebookexternalhit|googleother|google-inspectiontool|preview|monitoring|chatgpt-user|perplexity-user|anthropic-ai|archive[.]org'
     or exists (select 1 from public.admin_users a where a.id = auth.uid() and a.is_active)
  then return; end if;

  -- Serialize increments. Never store an IP, user agent, session key or path.
  insert into public.omsg_daily_visits as d (day, visits, window_minute, window_count)
    values (local_day, 1, minute_num, 1)
    on conflict(day) do update set
      visits = case when d.visits >= 2000 or (d.window_minute >= minute_num and d.window_count >= 12)
                    then d.visits else d.visits + 1 end,
      limited = d.limited or d.visits >= 2000 or (d.window_minute >= minute_num and d.window_count >= 12),
      window_count = case when d.window_minute < minute_num then 1 else least(12, d.window_count + 1) end,
      window_minute = greatest(d.window_minute, minute_num)
    where not d.limited or (d.visits < 2000 and (d.window_minute < minute_num or d.window_count < 12));
end;
$$;
revoke all on function omsg_visit.count_active() from public, anon, authenticated;
grant execute on function omsg_visit.count_active() to anon, authenticated;

create function public.omsg_record_visit()
returns void language sql security invoker set search_path = '' as $$
  select omsg_visit.count_active();
$$;
revoke all on function public.omsg_record_visit() from public, anon, authenticated;
grant execute on function public.omsg_record_visit() to anon, authenticated;
