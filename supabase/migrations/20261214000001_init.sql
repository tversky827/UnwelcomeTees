-- =============================================================================
-- UNWELCOME — initial schema
-- Postgres 15+/Supabase. All money values are integer cents (USD by default).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.product_status as enum ('draft', 'active', 'archived');
create type public.design_status as enum ('draft', 'ready', 'archived');
create type public.order_status as enum (
  'pending_payment', 'paid', 'fulfilling', 'partially_shipped', 'shipped',
  'delivered', 'cancelled', 'refunded', 'payment_failed', 'expired'
);
create type public.payment_status as enum ('unpaid', 'paid', 'partially_refunded', 'refunded', 'failed');
create type public.fulfillment_status as enum (
  'unfulfilled',        -- not yet paid / nothing to do
  'queued',             -- paid, waiting for provider order creation
  'submitting',         -- worker currently creating the provider order (lock)
  'awaiting_approval',  -- provider order created, held for manual approval
  'submitted',          -- sent to production at provider
  'in_production',
  'partially_shipped',
  'shipped',
  'delivered',
  'on_hold',            -- provider put the order on hold / needs attention
  'failed',             -- exhausted retries or permanent error
  'cancelled'
);
create type public.job_status as enum ('pending', 'running', 'succeeded', 'failed', 'dead');

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Profiles & roles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'customer' check (role in ('customer', 'admin')),
  stripe_customer_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', null))
  on conflict (id) do nothing;
  -- Link historical guest orders placed with the same email.
  update public.orders set user_id = new.id
   where user_id is null and lower(email) = lower(new.email);
  return new;
end $$;

-- Customers may not promote themselves.
create or replace function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role
     and coalesce(auth.role(), '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'not allowed to change role';
  end if;
  return new;
end $$;
create trigger profiles_protect_role before update on public.profiles
  for each row execute function public.protect_profile_role();

-- -----------------------------------------------------------------------------
-- Store settings (single row) & pricing rules
-- -----------------------------------------------------------------------------
create table public.store_settings (
  id smallint primary key default 1 check (id = 1),
  store_name text not null default 'UNWELCOME',
  support_email text,
  currency text not null default 'usd',
  stripe_fee_percent numeric(5,3) not null default 2.9,
  stripe_fee_fixed_cents integer not null default 30,
  -- customer_pays: charge provider shipping rates; free: business absorbs shipping;
  -- flat: charge flat_shipping_cents (business absorbs the difference);
  -- free_over_threshold: customer_pays below threshold, free above.
  shipping_mode text not null default 'customer_pays'
    check (shipping_mode in ('customer_pays', 'free', 'flat', 'free_over_threshold')),
  flat_shipping_cents integer not null default 0,
  free_shipping_threshold_cents integer not null default 7500,
  shipping_countries text[] not null default array['US'],
  auto_submit_orders boolean not null default false,
  default_discount_buffer_percent numeric(5,2) not null default 0,
  announcement text default 'Not for everyone. Thankfully.',
  instagram_url text,
  tiktok_url text,
  x_url text,
  reddit_url text,
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (1);
create trigger store_settings_updated_at before update on public.store_settings
  for each row execute function public.set_updated_at();

create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  product_type text not null unique,
  label text not null,
  target_profit_cents integer not null check (target_profit_cents >= 0),
  min_price_cents integer not null default 0,
  rounding text not null default '99' check (rounding in ('99', '00', '50', 'none')),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
create trigger pricing_rules_updated_at before update on public.pricing_rules
  for each row execute function public.set_updated_at();

insert into public.pricing_rules (product_type, label, target_profit_cents, min_price_cents, sort_order) values
  ('tshirt',         'T-Shirts',          1200, 2499, 1),
  ('premium_tshirt', 'Premium T-Shirts',  1400, 2999, 2),
  ('long_sleeve',    'Long Sleeves',      1400, 3299, 3),
  ('sweatshirt',     'Sweatshirts',       1800, 4299, 4),
  ('hoodie',         'Hoodies',           2000, 4999, 5),
  ('hat',            'Hats',              1200, 2799, 6),
  ('accessory',      'Accessories',        800, 1499, 7),
  ('other',          'Other',             1000, 1999, 8);

-- -----------------------------------------------------------------------------
-- Collections
-- -----------------------------------------------------------------------------
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  tagline text,
  description text,
  cover_image_url text,
  accent_color text,
  seo_title text,
  seo_description text,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  is_featured boolean not null default false,
  is_limited boolean not null default false,
  drop_starts_at timestamptz,
  drop_ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index collections_sort_idx on public.collections (sort_order);
create trigger collections_updated_at before update on public.collections
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Design library
-- -----------------------------------------------------------------------------
create table public.designs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  storage_path text not null unique,          -- path in private "designs" bucket
  preview_path text,                          -- optional downscaled preview
  mime_type text not null default 'image/png',
  width integer,
  height integer,
  file_size bigint,
  has_transparency boolean,
  category text,
  tags text[] not null default '{}',
  status public.design_status not null default 'ready',
  is_featured boolean not null default false,
  -- Uploaded image ids per fulfillment provider, e.g. {"printify": "5e16d66791287a0006e522b2"}
  provider_image_ids jsonb not null default '{}'::jsonb,
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index designs_status_idx on public.designs (status, created_at desc);
create index designs_tags_idx on public.designs using gin (tags);
create trigger designs_updated_at before update on public.designs
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Product templates (reusable "blank" configurations for Quick Publish)
-- -----------------------------------------------------------------------------
create table public.product_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  product_type text not null default 'tshirt',
  provider text not null default 'printify',
  blueprint_id integer not null,
  print_provider_id integer not null,
  blueprint_title text,
  print_provider_title text,
  brand text,
  model text,
  print_position text not null default 'front',
  placement jsonb not null default '{"x":0.5,"y":0.42,"scale":0.85,"angle":0}'::jsonb,
  colors text[] not null default '{}',
  sizes text[] not null default '{}',
  default_collection_ids uuid[] not null default '{}',
  target_profit_cents integer,                -- overrides pricing rule when set
  preview_image_url text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger product_templates_updated_at before update on public.product_templates
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Products
-- -----------------------------------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  description text,
  product_type text not null default 'tshirt',
  status public.product_status not null default 'draft',
  provider text not null default 'printify',
  provider_shop_id text,
  provider_product_id text,
  blueprint_id integer,
  print_provider_id integer,
  design_id uuid references public.designs (id) on delete set null,
  template_id uuid references public.product_templates (id) on delete set null,
  print_position text default 'front',
  placement jsonb,
  price_cents integer not null default 0,              -- lowest enabled variant price (display)
  compare_at_price_cents integer,
  -- Shipping rates per destination group, from the provider, in cents:
  -- {"US": {"first_item": 475, "additional_item": 240}, "REST_OF_THE_WORLD": {...}}
  shipping_profile jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  is_featured boolean not null default false,
  is_limited boolean not null default false,
  limited_until timestamptz,
  seo_title text,
  seo_description text,
  size_chart jsonb,                                    -- [{size, width_in, length_in, ...}]
  sync_error text,
  last_synced_at timestamptz,
  published_at timestamptz,
  archived_at timestamptz,
  search tsvector generated always as (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index products_provider_product_uidx on public.products (provider, provider_product_id)
  where provider_product_id is not null;
create index products_status_idx on public.products (status, published_at desc);
create index products_design_idx on public.products (design_id);
create index products_search_idx on public.products using gin (search);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  provider_variant_id bigint not null,
  sku text,
  title text not null,
  color text,
  color_hex text,
  size text,
  price_cents integer not null check (price_cents >= 0),
  cost_cents integer not null default 0,              -- provider production cost
  is_enabled boolean not null default true,
  is_available boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (product_id, provider_variant_id)
);
create index product_variants_product_idx on public.product_variants (product_id);
create trigger product_variants_updated_at before update on public.product_variants
  for each row execute function public.set_updated_at();

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  src text not null,
  position text,
  color text,
  provider_variant_ids bigint[] not null default '{}',
  is_default boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, sort_order);

create table public.product_collections (
  product_id uuid not null references public.products (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  sort_order integer not null default 0,
  primary key (product_id, collection_id)
);
create index product_collections_collection_idx on public.product_collections (collection_id, sort_order);

-- -----------------------------------------------------------------------------
-- Reviews
-- -----------------------------------------------------------------------------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  author_name text not null,
  rating smallint not null check (rating between 1 and 5),
  title text,
  body text not null check (char_length(body) between 1 and 4000),
  verified_purchase boolean not null default false,
  is_approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index reviews_product_idx on public.reviews (product_id, is_approved, created_at desc);

-- -----------------------------------------------------------------------------
-- Marketing: discount codes, referral codes, newsletter
-- -----------------------------------------------------------------------------
create table public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,40}$'),
  description text,
  kind text not null check (kind in ('percent', 'fixed')),
  value integer not null check (value > 0),          -- percent (1-100) or cents
  min_subtotal_cents integer not null default 0,
  max_redemptions integer,
  times_redeemed integer not null default 0,
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  stripe_coupon_id text,
  stripe_promotion_code_id text,
  created_at timestamptz not null default now(),
  constraint discount_percent_range check (kind <> 'percent' or value between 1 and 100)
);

create table public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]{2,40}$'),
  name text not null,
  email text,
  commission_percent numeric(5,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  source text,
  referral_code text,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Orders
-- -----------------------------------------------------------------------------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number bigint not null unique default nextval('public.order_number_seq'),
  user_id uuid references auth.users (id) on delete set null,
  email text,
  customer_name text,
  phone text,
  status public.order_status not null default 'pending_payment',
  payment_status public.payment_status not null default 'unpaid',
  fulfillment_status public.fulfillment_status not null default 'unfulfilled',
  currency text not null default 'usd',
  subtotal_cents integer not null default 0,
  discount_cents integer not null default 0,
  shipping_cents integer not null default 0,
  tax_cents integer not null default 0,
  total_cents integer not null default 0,
  refunded_cents integer not null default 0,
  -- cost side
  estimated_production_cents integer not null default 0,
  estimated_shipping_cost_cents integer not null default 0,
  actual_production_cents integer,
  actual_shipping_cost_cents integer,
  stripe_fee_cents integer,
  profit_cents integer,                               -- recomputed whenever money fields change
  -- payment refs
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text unique,
  stripe_customer_id text,
  discount_code text,
  referral_code text,
  shipping_address jsonb,
  shipping_method text default 'standard',
  -- fulfillment refs
  provider text not null default 'printify',
  provider_order_id text,
  provider_status text,
  hold_for_approval boolean,                          -- snapshot of auto_submit setting at payment time
  approved_at timestamptz,
  submitted_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  paid_at timestamptz,
  fulfillment_error text,
  notes text,
  attribution jsonb not null default '{}'::jsonb,     -- utm/referrer captured client side
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index orders_provider_order_uidx on public.orders (provider, provider_order_id)
  where provider_order_id is not null;
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_email_idx on public.orders (lower(email));
create index orders_paid_idx on public.orders (paid_at desc) where paid_at is not null;
create index orders_fulfillment_idx on public.orders (fulfillment_status);
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  design_id uuid references public.designs (id) on delete set null,
  collection_id uuid references public.collections (id) on delete set null,
  provider_product_id text not null,
  provider_variant_id bigint not null,
  title text not null,
  variant_title text,
  image_url text,
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null,
  unit_cost_cents integer not null default 0,
  discount_cents integer not null default 0,          -- allocated share of order discount
  total_cents integer not null,                       -- unit_price * qty - discount
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create index order_items_design_idx on public.order_items (design_id);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  carrier text,
  tracking_number text not null,
  tracking_url text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  notified_at timestamptz,
  delivered_notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, tracking_number)
);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  type text not null,
  message text,
  data jsonb,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

-- -----------------------------------------------------------------------------
-- Background jobs, webhooks, logs
-- -----------------------------------------------------------------------------
create table public.fulfillment_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('create_order', 'send_to_production', 'cancel_order', 'sync_order')),
  status public.job_status not null default 'pending',
  attempts integer not null default 0,
  max_attempts integer not null default 8,
  next_run_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Only one live job of each kind per order (duplicate-prevention).
create unique index fulfillment_jobs_live_uidx on public.fulfillment_jobs (order_id, kind)
  where status in ('pending', 'running', 'failed');
create index fulfillment_jobs_due_idx on public.fulfillment_jobs (next_run_at)
  where status in ('pending', 'failed');
create trigger fulfillment_jobs_updated_at before update on public.fulfillment_jobs
  for each row execute function public.set_updated_at();

create table public.webhook_events (
  id bigint generated always as identity primary key,
  source text not null check (source in ('stripe', 'printify')),
  event_id text not null,
  type text not null,
  payload jsonb not null,
  processed_at timestamptz,
  error text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  unique (source, event_id)
);

create table public.app_logs (
  id bigint generated always as identity primary key,
  level text not null check (level in ('debug', 'info', 'warn', 'error')),
  scope text not null,
  message text not null,
  context jsonb,
  created_at timestamptz not null default now()
);
create index app_logs_created_idx on public.app_logs (created_at desc);
create index app_logs_level_idx on public.app_logs (level, created_at desc);

-- -----------------------------------------------------------------------------
-- Analytics events (first-party)
-- -----------------------------------------------------------------------------
create table public.analytics_events (
  id bigint generated always as identity primary key,
  event_type text not null check (event_type in (
    'page_view', 'product_view', 'add_to_cart', 'begin_checkout', 'purchase', 'share', 'newsletter_signup'
  )),
  session_id text,
  user_id uuid,
  product_id uuid references public.products (id) on delete set null,
  design_id uuid references public.designs (id) on delete set null,
  collection_id uuid references public.collections (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  quantity integer,
  value_cents integer,
  path text,
  referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  referral_code text,
  created_at timestamptz not null default now()
);
create index analytics_events_type_time_idx on public.analytics_events (event_type, created_at desc);
create index analytics_events_product_idx on public.analytics_events (product_id, event_type);

-- profiles trigger needs orders to exist
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
