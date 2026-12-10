-- Keep deployments safe if an earlier draft migration used gmail_message_id.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_inquiries'
      and column_name = 'gmail_message_id'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_inquiries'
      and column_name = 'email_provider_id'
  ) then
    alter table public.customer_inquiries rename column gmail_message_id to email_provider_id;
  elsif not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_inquiries'
      and column_name = 'email_provider_id'
  ) then
    alter table public.customer_inquiries add column email_provider_id text not null default '';
  end if;
end $$;
