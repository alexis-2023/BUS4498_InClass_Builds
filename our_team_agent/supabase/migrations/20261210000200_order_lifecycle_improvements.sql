-- Additive lifecycle and history support for employee-reviewed orders.
-- Historical orders are retained; active work is removed by status/stop updates only.

alter table public.delivery_orders drop constraint if exists delivery_orders_status_check;
alter table public.delivery_orders add constraint delivery_orders_status_check
  check (status in ('pending','approved','scheduled','out_for_delivery','delivered','cancelled','declined','held'));

alter table public.delivery_orders add column if not exists decline_reason text not null default '';
alter table public.delivery_orders add column if not exists cancellation_reason text not null default '';
alter table public.delivery_orders add column if not exists reschedule_reason text not null default '';
alter table public.delivery_orders add column if not exists status_changed_by uuid references auth.users(id);
alter table public.delivery_orders add column if not exists status_changed_at timestamptz;

alter table public.delivery_notifications drop constraint if exists delivery_notifications_kind_check;
alter table public.delivery_notifications add constraint delivery_notifications_kind_check
  check (kind in ('order_received','approved','declined','cancelled','scheduled','rescheduled','out_for_delivery','delivered'));
alter table public.delivery_notifications add column if not exists failure_message text not null default '';
alter table public.delivery_notifications add column if not exists attempt_count integer not null default 0;

alter table public.delivery_routes add column if not exists planned_departure_at timestamptz;
alter table public.problem_reports add column if not exists order_id uuid references public.delivery_orders(id) on delete set null;

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  order_id uuid not null references public.delivery_orders(id) on delete cascade,
  from_status text not null default '',
  to_status text not null,
  reason text not null default '',
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists order_status_history_business_order_idx
  on public.order_status_history(business_id, order_id, created_at desc);

alter table public.order_status_history enable row level security;
revoke all on public.order_status_history from anon, authenticated;
grant select, insert, update, delete on public.order_status_history to service_role;

comment on table public.order_status_history is 'Immutable-style employee lifecycle audit trail scoped to a tenant order.';
