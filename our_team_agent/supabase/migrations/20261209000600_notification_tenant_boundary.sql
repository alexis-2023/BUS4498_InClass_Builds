alter table public.delivery_notifications add column if not exists business_id uuid references public.businesses(id);
update public.delivery_notifications n
set business_id = o.business_id
from public.delivery_orders o
where n.order_id = o.id and n.business_id is null;

create or replace function public.set_delivery_notification_business()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select business_id into strict new.business_id from public.delivery_orders where id = new.order_id;
  return new;
end;
$$;

drop trigger if exists delivery_notification_business on public.delivery_notifications;
create trigger delivery_notification_business
before insert or update on public.delivery_notifications
for each row execute function public.set_delivery_notification_business();

alter table public.delivery_notifications alter column business_id set not null;
create index if not exists delivery_notifications_business_idx on public.delivery_notifications(business_id, status, created_at desc);
comment on column public.delivery_notifications.business_id is 'Tenant boundary for drafts and Resend delivery notifications.';
