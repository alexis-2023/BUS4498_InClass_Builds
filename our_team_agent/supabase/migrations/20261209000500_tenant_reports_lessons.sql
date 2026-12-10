alter table public.customer_lessons add column if not exists business_id uuid references public.businesses(id);
alter table public.problem_reports add column if not exists business_id uuid references public.businesses(id);
do $$
declare demo_business uuid;
begin
  select id into demo_business from public.businesses where slug = 'demo-feed-store' limit 1;
  update public.customer_lessons set business_id = demo_business where business_id is null;
  update public.problem_reports set business_id = demo_business where business_id is null;
end $$;
alter table public.customer_lessons alter column business_id set not null;
alter table public.problem_reports alter column business_id set not null;
create index if not exists customer_lessons_business_idx on public.customer_lessons(business_id, active, expires_at);
create index if not exists problem_reports_business_idx on public.problem_reports(business_id, reviewed, created_at desc);
comment on column public.customer_lessons.business_id is 'Tenant boundary for reviewer-created lessons; customer text never writes lessons.';
comment on column public.problem_reports.business_id is 'Tenant boundary for confidential customer problem reports.';
