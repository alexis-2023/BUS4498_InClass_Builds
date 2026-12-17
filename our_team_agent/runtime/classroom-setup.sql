-- Run in the existing project's SQL Editor after creating a dedicated Auth user.
-- Replace the placeholder with that user's Auth UUID. Never use a personal employee UUID.
begin;
do $$
declare
  classroom_user uuid := '00000000-0000-0000-0000-000000000000';
  source_tenant uuid;
  classroom_tenant uuid;
begin
  if classroom_user = '00000000-0000-0000-0000-000000000000'
     or not exists (select 1 from auth.users where id = classroom_user)
     or exists (select 1 from public.reviewers where user_id = classroom_user)
     or exists (select 1 from public.business_members where user_id = classroom_user) then
    raise exception 'Use a newly created dedicated classroom Auth user.';
  end if;

  select id into strict source_tenant from public.businesses where slug = 'demo-feed-store';
  insert into public.businesses (slug, name, industry, warehouse_address, warehouse_lat, warehouse_lng)
  select 'routewise-classroom', name, industry, warehouse_address, warehouse_lat, warehouse_lng
    from public.businesses where id = source_tenant
  returning id into classroom_tenant;

  insert into public.catalog_products
    (business_id, sku, name, description, price_cents, available, active, unit_label, image_url)
  select classroom_tenant, sku, name, description, price_cents, available, active, unit_label, image_url
  from public.catalog_products where business_id = source_tenant
    and sku in ('ALF-20','FEED-50','BED-20','MIN-01');
  if (select count(*) from public.catalog_products where business_id = classroom_tenant and active and available) <> 3 then
    raise exception 'Expected three active, available classroom products.';
  end if;

  insert into public.delivery_zones
    (business_id, name, center_lat, center_lng, radius_meters, delivery_fee_cents, active)
  select classroom_tenant, name, center_lat, center_lng, radius_meters, delivery_fee_cents, active
  from public.delivery_zones where business_id = source_tenant and active;
  if not found then
    raise exception 'The source tenant has no active delivery zone.';
  end if;

  insert into public.reviewers (user_id, display_name, active)
    values (classroom_user, 'Classroom reviewer', true);
  insert into public.business_members (business_id, user_id, role)
    values (classroom_tenant, classroom_user, 'employee');
end
$$;
commit;
