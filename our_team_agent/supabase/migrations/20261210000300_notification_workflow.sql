alter table public.delivery_notifications
  drop constraint if exists delivery_notifications_status_check;

alter table public.delivery_notifications
  add constraint delivery_notifications_status_check
  check (status in ('drafted', 'approved', 'queued', 'sent', 'failed', 'rejected'));

alter table public.delivery_notifications add column if not exists provider_response text not null default '';
alter table public.delivery_notifications add column if not exists rejection_reason text not null default '';
alter table public.delivery_notifications add column if not exists rejected_by uuid references auth.users(id);
alter table public.delivery_notifications add column if not exists rejected_at timestamptz;
