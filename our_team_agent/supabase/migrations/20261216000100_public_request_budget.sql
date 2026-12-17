-- Service-role-only fixed-window budgets for public RouteWise requests.
create table if not exists public.routewise_request_budget (
  bucket text primary key,
  window_started_at timestamptz not null,
  hits integer not null check (hits > 0)
);

alter table public.routewise_request_budget enable row level security;
revoke all on public.routewise_request_budget from public, anon, authenticated;

create or replace function public.routewise_take_request(
  request_bucket text, window_seconds integer, max_hits integer
) returns boolean
language sql
security definer
set search_path = ''
as $$
  with used as (
    insert into public.routewise_request_budget as budget (bucket, window_started_at, hits)
    values (request_bucket, statement_timestamp(), 1)
    on conflict (bucket) do update set
      window_started_at = case
        when budget.window_started_at <= statement_timestamp() - make_interval(secs => window_seconds)
        then statement_timestamp() else budget.window_started_at end,
      hits = case
        when budget.window_started_at <= statement_timestamp() - make_interval(secs => window_seconds)
        then 1 else least(budget.hits + 1, max_hits + 1) end
    returning hits
  )
  select hits <= max_hits from used;
$$;

revoke all on function public.routewise_take_request(text, integer, integer) from public, anon, authenticated;
grant execute on function public.routewise_take_request(text, integer, integer) to service_role;
