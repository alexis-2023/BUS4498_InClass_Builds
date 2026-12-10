-- Make the additive delivery tables genuinely tenant-ready without deleting data.
alter table public.agent_settings drop constraint if exists agent_settings_pkey;
alter table public.agent_settings alter column business_id set not null;
alter table public.agent_settings add primary key (business_id, key);

alter table public.customer_memory drop constraint if exists customer_memory_pkey;
alter table public.customer_memory alter column business_id set not null;
alter table public.customer_memory add primary key (business_id, customer_email);

alter table public.catalog_products drop constraint if exists catalog_products_sku_key;
alter table public.catalog_products alter column business_id set not null;
alter table public.catalog_products add constraint catalog_products_business_sku_key unique (business_id, sku);

comment on constraint agent_settings_pkey on public.agent_settings is 'Each tenant has its own pause and retention settings.';
comment on constraint customer_memory_pkey on public.customer_memory is 'Customer memory is isolated by tenant and email.';
comment on constraint catalog_products_business_sku_key on public.catalog_products is 'Product SKUs are unique within a tenant.';
