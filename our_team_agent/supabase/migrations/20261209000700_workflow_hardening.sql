-- Hardening for approval gates, tenant keys, delivery zones, and route context.
alter table public.delivery_orders add column if not exists instructions_reviewed_by uuid references auth.users(id);
alter table public.delivery_orders add column if not exists instructions_reviewed_at timestamptz;

alter table public.customer_inquiries drop constraint if exists customer_inquiries_request_id_key;
alter table public.customer_inquiries add constraint customer_inquiries_business_request_key unique (business_id, request_id);
alter table public.delivery_orders drop constraint if exists delivery_orders_request_id_key;
alter table public.delivery_orders add constraint delivery_orders_business_request_key unique (business_id, request_id);

create table if not exists public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  center_lat numeric not null check (center_lat between -90 and 90),
  center_lng numeric not null check (center_lng between -180 and 180),
  radius_meters integer not null check (radius_meters > 0),
  delivery_fee_cents integer not null default 800 check (delivery_fee_cents >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

update public.businesses
set warehouse_lat = coalesce(warehouse_lat, 35.2828), warehouse_lng = coalesce(warehouse_lng, -120.6596)
where slug = 'demo-feed-store';

insert into public.delivery_zones (business_id, name, center_lat, center_lng, radius_meters, delivery_fee_cents)
select id, 'Demo local delivery zone', warehouse_lat, warehouse_lng, 80467, 800
from public.businesses
where slug = 'demo-feed-store' and warehouse_lat is not null and warehouse_lng is not null
on conflict (business_id, name) do nothing;

alter table public.delivery_zones enable row level security;
revoke all on public.delivery_zones from anon, authenticated;
grant select, insert, update, delete on public.delivery_zones to service_role;

create or replace function public.seed_agent_settings_for_business()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.agent_settings (business_id, key, label, kind, value, reason)
  values
    (new.id, 'paused', 'Stop the assistant before it calls AI or changes records', 'switch', 'false'::jsonb, 'Starts active for the tenant'),
    (new.id, 'memory_retention_days', 'Days to retain customer interaction memory', 'number', '90'::jsonb, 'Fixed plan limit')
  on conflict (business_id, key) do nothing;
  return new;
end;
$$;

drop trigger if exists seed_agent_settings on public.businesses;
create trigger seed_agent_settings
after insert on public.businesses
for each row execute function public.seed_agent_settings_for_business();

revoke execute on function public.seed_agent_settings_for_business() from public, anon, authenticated;
revoke execute on function public.set_delivery_notification_business() from public, anon, authenticated;

comment on table public.delivery_zones is 'Deterministic delivery areas and fees for each business; Google coordinates are checked against these zones.';
