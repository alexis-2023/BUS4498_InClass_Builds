-- Delivery SaaS extension for the solo BUS 4498 demo.
-- This migration is additive: it preserves the earlier customer-service tables.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(btrim(slug)) between 1 and 80),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  industry text not null default 'feed_store',
  warehouse_address text not null default '',
  warehouse_lat numeric,
  warehouse_lng numeric,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.businesses (slug, name, industry, warehouse_address)
values ('demo-feed-store', 'Mustang Feed & Supply', 'feed_store', '1 Demo Warehouse Way, San Luis Obispo, CA')
on conflict (slug) do nothing;

insert into public.catalog_products (sku, name, description, price_cents, available, active)
values
  ('FEED-50', 'All-purpose feed', 'A 50 lb bag of all-purpose livestock feed.', 2400, true, true),
  ('MIN-01', 'Mineral block', 'A livestock mineral supplement block.', 1200, true, true),
  ('BED-20', 'Pine bedding', 'A compressed bag of pine bedding.', 1800, true, true)
on conflict (sku) do nothing;

create table if not exists public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'employee' check (role in ('owner','employee')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

alter table public.catalog_products add column if not exists business_id uuid references public.businesses(id);
alter table public.agent_settings add column if not exists business_id uuid references public.businesses(id);
alter table public.customer_memory add column if not exists business_id uuid references public.businesses(id);
alter table public.customer_inquiries add column if not exists business_id uuid references public.businesses(id);
alter table public.customer_inquiries add column if not exists delivery_address text not null default '';
alter table public.customer_inquiries add column if not exists delivery_lat numeric;
alter table public.customer_inquiries add column if not exists delivery_lng numeric;
alter table public.customer_inquiries add column if not exists delivery_instructions text not null default '';
alter table public.customer_inquiries add column if not exists order_items jsonb not null default '[]'::jsonb;
alter table public.customer_inquiries add column if not exists delivery_access_note text not null default '';

do $$
declare demo_business uuid;
begin
  select id into demo_business from public.businesses where slug = 'demo-feed-store' limit 1;
  update public.catalog_products set business_id = demo_business where business_id is null;
  update public.agent_settings set business_id = demo_business where business_id is null;
  update public.customer_memory set business_id = demo_business where business_id is null;
  update public.customer_inquiries set business_id = demo_business where business_id is null;
end $$;

create index if not exists catalog_products_business_idx on public.catalog_products(business_id, active);
create index if not exists agent_settings_business_idx on public.agent_settings(business_id, key);
create index if not exists customer_memory_business_idx on public.customer_memory(business_id, customer_email);
create index if not exists customer_inquiries_business_idx on public.customer_inquiries(business_id, status, created_at desc);

create table if not exists public.delivery_routes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  route_date date not null,
  status text not null default 'planned' check (status in ('planned','in_progress','completed','cancelled')),
  assigned_to uuid references auth.users(id),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create table if not exists public.delivery_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  inquiry_id uuid references public.customer_inquiries(id) on delete set null,
  customer_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  request_id text not null unique,
  customer_name text not null,
  customer_email text not null,
  delivery_address text not null,
  delivery_lat numeric,
  delivery_lng numeric,
  order_items jsonb not null default '[]'::jsonb,
  placement_instructions jsonb not null default '[]'::jsonb,
  access_note text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','scheduled','out_for_delivery','delivered','cancelled','held')),
  delivery_date date,
  subtotal_cents integer not null default 0 check (subtotal_cents >= 0),
  delivery_fee_cents integer not null default 0 check (delivery_fee_cents >= 0),
  total_cents integer not null default 0 check (total_cents >= 0),
  route_id uuid references public.delivery_routes(id) on delete restrict,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.route_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.delivery_routes(id) on delete cascade,
  order_id uuid not null unique references public.delivery_orders(id) on delete restrict,
  stop_number integer not null check (stop_number > 0),
  status text not null default 'scheduled' check (status in ('scheduled','out_for_delivery','delivered','skipped')),
  distance_meters integer,
  duration_seconds integer,
  eta_at timestamptz,
  actual_arrival_at timestamptz,
  created_at timestamptz not null default now(),
  unique (route_id, stop_number)
);

create table if not exists public.delivery_access_secrets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.delivery_orders(id) on delete cascade,
  access_code text not null,
  instructions text not null default '',
  expires_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.delivery_proofs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.delivery_orders(id) on delete cascade,
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png')),
  note text not null default '',
  uploaded_by uuid not null references auth.users(id),
  customer_visible boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.delivery_notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.delivery_orders(id) on delete cascade,
  kind text not null check (kind in ('order_received','scheduled','out_for_delivery','delivered')),
  status text not null default 'drafted' check (status in ('drafted','approved','sent','failed')),
  subject text not null,
  body text not null,
  provider_id text not null default '',
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, kind)
);

alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.delivery_routes enable row level security;
alter table public.delivery_orders enable row level security;
alter table public.route_stops enable row level security;
alter table public.delivery_access_secrets enable row level security;
alter table public.delivery_proofs enable row level security;
alter table public.delivery_notifications enable row level security;

revoke all on public.businesses, public.business_members, public.delivery_routes,
  public.delivery_orders, public.route_stops, public.delivery_access_secrets,
  public.delivery_proofs, public.delivery_notifications from anon, authenticated;

grant select, insert, update, delete on public.businesses, public.business_members,
  public.delivery_routes, public.delivery_orders, public.route_stops,
  public.delivery_access_secrets, public.delivery_proofs, public.delivery_notifications
to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('delivery-proofs', 'delivery-proofs', false, 5242880, array['image/jpeg','image/png']::text[])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

comment on table public.businesses is 'One tenant business; the demo seeds a fictional feed store.';
comment on table public.business_members is 'Employees and owners allowed to manage one business.';
comment on table public.delivery_orders is 'A customer delivery order with structured placement instructions and status.';
comment on table public.delivery_routes is 'An employee-managed delivery route for a business and date.';
comment on table public.route_stops is 'The ordered stops on a route, including route distance, duration, and ETA.';
comment on table public.delivery_access_secrets is 'Restricted delivery access codes, separate from AI memory and customer messages.';
comment on table public.delivery_proofs is 'Private delivery photos stored in the delivery-proofs bucket.';
comment on table public.delivery_notifications is 'Drafted and approved customer notifications sent through Resend.';
