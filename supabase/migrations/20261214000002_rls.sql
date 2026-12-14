-- =============================================================================
-- Row-level security.
-- Server code that must bypass RLS (webhooks, jobs, verified-admin routes) uses
-- the service-role key, which is never exposed to the browser.
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.store_settings enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.collections enable row level security;
alter table public.designs enable row level security;
alter table public.product_templates enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_images enable row level security;
alter table public.product_collections enable row level security;
alter table public.reviews enable row level security;
alter table public.discount_codes enable row level security;
alter table public.referral_codes enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.shipments enable row level security;
alter table public.order_events enable row level security;
alter table public.fulfillment_jobs enable row level security;
alter table public.webhook_events enable row level security;
alter table public.app_logs enable row level security;
alter table public.analytics_events enable row level security;

-- Admin: full access everywhere -------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','store_settings','pricing_rules','collections','designs','product_templates',
    'products','product_variants','product_images','product_collections','reviews',
    'discount_codes','referral_codes','newsletter_subscribers','orders','order_items',
    'shipments','order_events','fulfillment_jobs','webhook_events','app_logs','analytics_events'
  ] loop
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t || '_admin_all', t);
  end loop;
end $$;

-- Profiles: users see & edit their own row (role change blocked by trigger) ------
create policy profiles_self_select on public.profiles for select to authenticated
  using (id = auth.uid());
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Public storefront reads -------------------------------------------------------
create policy store_settings_public_read on public.store_settings for select
  to anon, authenticated using (true);

create policy collections_public_read on public.collections for select
  to anon, authenticated using (is_published);

create policy products_public_read on public.products for select
  to anon, authenticated using (status = 'active');

create policy product_variants_public_read on public.product_variants for select
  to anon, authenticated using (
    exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
  );

create policy product_images_public_read on public.product_images for select
  to anon, authenticated using (
    exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
  );

create policy product_collections_public_read on public.product_collections for select
  to anon, authenticated using (
    exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
  );

create policy reviews_public_read on public.reviews for select
  to anon, authenticated using (is_approved);
create policy reviews_own_read on public.reviews for select to authenticated
  using (user_id = auth.uid());
create policy reviews_insert_own on public.reviews for insert to authenticated
  with check (user_id = auth.uid() and is_approved = false);

-- Customer order history ---------------------------------------------------------
create policy orders_own_read on public.orders for select to authenticated
  using (user_id = auth.uid());
create policy order_items_own_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy shipments_own_read on public.shipments for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

-- Everything else (designs, templates, pricing, jobs, logs, webhooks, discount &
-- referral codes, newsletter, analytics) is admin/service-role only.

-- =============================================================================
-- Storage buckets
-- =============================================================================
insert into storage.buckets (id, name, public)
values ('designs', 'designs', false), ('public-assets', 'public-assets', true)
on conflict (id) do nothing;

create policy "designs admin read" on storage.objects for select to authenticated
  using (bucket_id = 'designs' and public.is_admin());
create policy "designs admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'designs' and public.is_admin());
create policy "designs admin update" on storage.objects for update to authenticated
  using (bucket_id = 'designs' and public.is_admin());
create policy "designs admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'designs' and public.is_admin());

create policy "public assets read" on storage.objects for select
  to anon, authenticated using (bucket_id = 'public-assets');
create policy "public assets admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-assets' and public.is_admin());
create policy "public assets admin update" on storage.objects for update to authenticated
  using (bucket_id = 'public-assets' and public.is_admin());
create policy "public assets admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'public-assets' and public.is_admin());
