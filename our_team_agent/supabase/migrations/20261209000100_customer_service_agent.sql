create extension if not exists pgcrypto;

create table if not exists public.agent_settings (
  key text primary key,
  label text not null,
  kind text not null check (kind in ('switch','number')),
  value jsonb not null,
  reason text not null default '',
  changed_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

insert into public.agent_settings (key, label, kind, value, reason)
values
  ('paused', 'Stop the assistant before it calls AI or changes records', 'switch', 'false'::jsonb, 'Starts active for the demo'),
  ('memory_retention_days', 'Days to retain customer interaction memory', 'number', '90'::jsonb, 'Fixed plan limit')
on conflict (key) do nothing;

create table if not exists public.reviewers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.catalog_products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique check (char_length(btrim(sku)) between 1 and 40),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  description text not null default '',
  price_cents integer not null check (price_cents >= 0),
  available boolean not null default true,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.catalog_products (sku, name, description, price_cents, available, active)
values
  ('COF-12', 'House coffee beans, 12 oz', 'A medium roast house blend.', 1400, true, true),
  ('MUG-01', 'Ceramic travel mug', 'A reusable 12 oz ceramic mug.', 2200, true, true),
  ('TEA-06', 'Citrus tea sampler', 'Six individually wrapped citrus tea sachets.', 1800, true, true),
  ('GIFT-01', 'Small gift bundle', 'Coffee, tea, and a mug in a gift box.', 3500, false, true)
on conflict (sku) do nothing;

create table if not exists public.customer_memory (
  customer_email text primary key check (position('@' in customer_email) > 1),
  customer_name text not null default '',
  preferences jsonb not null default '{}'::jsonb,
  interaction_count integer not null default 0 check (interaction_count >= 0),
  last_question text not null default '',
  last_response text not null default '',
  last_inquiry_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_inquiries (
  id uuid primary key default gen_random_uuid(),
  request_id text not null unique,
  created_at timestamptz not null default now(),
  customer_name text not null default '',
  customer_email text not null check (position('@' in customer_email) > 1),
  question text not null check (char_length(question) between 1 and 2000),
  order_request boolean not null default false,
  status text not null default 'drafted' check (status in ('drafted','held','approved','rejected','sent','paused')),
  response_draft text not null default '',
  reasons text[] not null default '{}'::text[],
  looked_at jsonb not null default '[]'::jsonb,
  model text not null default '',
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  ms integer not null default 0,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  rejection_reason text not null default '',
  sent_at timestamptz,
  email_provider_id text not null default ''
);

create table if not exists public.customer_lessons (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  learned_from uuid not null references public.customer_inquiries(id) on delete restrict,
  outcome text not null check (outcome in ('rejected','corrected','check_failed')),
  topic text not null default '',
  lesson text not null check (char_length(btrim(lesson)) between 1 and 280),
  active boolean not null default true,
  expires_at timestamptz,
  unique (learned_from, outcome)
);

create table if not exists public.problem_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  inquiry_id uuid references public.customer_inquiries(id) on delete set null,
  reporter_email text not null default '',
  note text not null check (char_length(btrim(note)) between 1 and 1000),
  reviewed boolean not null default false,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz
);

alter table public.agent_settings enable row level security;
alter table public.reviewers enable row level security;
alter table public.catalog_products enable row level security;
alter table public.customer_memory enable row level security;
alter table public.customer_inquiries enable row level security;
alter table public.customer_lessons enable row level security;
alter table public.problem_reports enable row level security;

revoke all on public.agent_settings, public.reviewers, public.catalog_products,
  public.customer_memory, public.customer_inquiries, public.customer_lessons,
  public.problem_reports from anon, authenticated;

grant select, insert, update, delete on public.agent_settings, public.reviewers,
  public.catalog_products, public.customer_memory, public.customer_inquiries,
  public.customer_lessons, public.problem_reports to service_role;

comment on table public.catalog_products is 'Approved products and prices that the agent may read; business owners update these rows.';
comment on table public.customer_inquiries is 'One customer request and the assistant decision; only the Edge Function and reviewers may access it.';
comment on table public.customer_memory is 'Short-lived interaction memory keyed by customer email; the agent writes and rereads it for later sessions.';
comment on table public.customer_lessons is 'Cautious lessons created from a trusted reviewer outcome; inactive or expired lessons are ignored.';
comment on table public.agent_settings is 'Pause switch and fixed retention setting read at the start of every run.';
comment on table public.problem_reports is 'Blame-free reports for reviewer follow-up; a report never changes a decision by itself.';
