-- Replace the active Mustang Feed & Supply catalog without deleting history.
-- Mineral Block remains as an inactive historical row; new tenants can keep their own catalogs.
begin;

alter table public.catalog_products add column if not exists unit_label text not null default 'unit';
alter table public.catalog_products add column if not exists image_url text not null default '';

do $$
declare
  demo_business uuid;
begin
  select id into demo_business from public.businesses where slug = 'demo-feed-store' limit 1;
  if demo_business is null then
    raise exception 'demo-feed-store business is missing';
  end if;

  update public.catalog_products
  set active = false, available = false, updated_at = now()
  where business_id = demo_business
    and sku in ('COF-12', 'MUG-01', 'TEA-06', 'GIFT-01', 'MIN-01');

  update public.catalog_products
  set name = 'All-Purpose Feed',
      description = 'A 50 lb bag of all-purpose livestock feed.',
      price_cents = 2400,
      unit_label = '50 lb bag',
      image_url = '/assets/products/all-purpose-feed.svg',
      available = true,
      active = true,
      updated_at = now()
  where business_id = demo_business and sku = 'FEED-50';

  update public.catalog_products
  set name = 'Pine Bedding',
      description = 'A compressed bag of pine bedding.',
      price_cents = 1800,
      unit_label = 'bag',
      image_url = '/assets/products/pine-bedding.svg',
      available = true,
      active = true,
      updated_at = now()
  where business_id = demo_business and sku = 'BED-20';

  insert into public.catalog_products
    (business_id, sku, name, description, price_cents, unit_label, image_url, available, active)
  values
    (demo_business, 'ALF-20', 'Alfalfa Hay Bale', 'A compact bale of alfalfa hay.', 2000, 'bale', '/assets/products/alfalfa-hay-bale.svg', true, true)
  on conflict (business_id, sku) do update set
    name = excluded.name,
    description = excluded.description,
    price_cents = excluded.price_cents,
    unit_label = excluded.unit_label,
    image_url = excluded.image_url,
    available = excluded.available,
    active = excluded.active,
    updated_at = now();
end $$;

create index if not exists catalog_products_business_active_name_idx
  on public.catalog_products(business_id, active, name);

commit;
