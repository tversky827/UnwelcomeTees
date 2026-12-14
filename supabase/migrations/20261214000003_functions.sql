-- =============================================================================
-- Business logic in SQL: profit computation, idempotent job queue helpers,
-- and reporting functions used by the admin analytics dashboards.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Order profit is always derived, never hand-edited.
--   profit = (total - tax - refunded)
--          - production cost (actual if known, else estimated)
--          - shipping cost paid to provider (actual if known, else estimated)
--          - payment processing fee (actual if known, else estimated from settings)
-- -----------------------------------------------------------------------------
create or replace function public.compute_order_profit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s public.store_settings;
  fee integer;
begin
  if new.payment_status = 'unpaid' or new.payment_status = 'failed' then
    new.profit_cents := null;
    return new;
  end if;
  select * into s from public.store_settings where id = 1;
  fee := coalesce(
    new.stripe_fee_cents,
    round(new.total_cents * coalesce(s.stripe_fee_percent, 2.9) / 100.0)::int + coalesce(s.stripe_fee_fixed_cents, 30)
  );
  new.profit_cents :=
      (new.total_cents - new.tax_cents - new.refunded_cents)
    - coalesce(new.actual_production_cents, new.estimated_production_cents)
    - coalesce(new.actual_shipping_cost_cents, new.estimated_shipping_cost_cents)
    - fee;
  -- If the provider order was cancelled before production, no production cost is incurred.
  if new.fulfillment_status = 'cancelled' and new.submitted_at is null then
    new.profit_cents := (new.total_cents - new.tax_cents - new.refunded_cents) - fee;
  end if;
  return new;
end $$;

create trigger orders_compute_profit before insert or update on public.orders
  for each row execute function public.compute_order_profit();

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------
create or replace function public.assert_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'admin only' using errcode = '42501';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Job queue: atomically claim due jobs (SKIP LOCKED so concurrent cron
-- invocations never process the same job twice).
-- -----------------------------------------------------------------------------
create or replace function public.claim_fulfillment_jobs(p_limit integer default 10)
returns setof public.fulfillment_jobs
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  -- Recover jobs whose worker died mid-run (locked > 10 minutes).
  update public.fulfillment_jobs
     set status = 'failed', locked_at = null, last_error = coalesce(last_error, 'worker timeout')
   where status = 'running' and locked_at < now() - interval '10 minutes';

  return query
  update public.fulfillment_jobs j
     set status = 'running', locked_at = now(), attempts = j.attempts + 1
   where j.id in (
     select id from public.fulfillment_jobs
      where status in ('pending', 'failed') and next_run_at <= now()
      order by next_run_at
      limit p_limit
      for update skip locked
   )
  returning j.*;
end $$;

-- Atomically move an order into 'submitting' so only one worker ever creates
-- the provider order. Returns true if the caller won the lock.
create or replace function public.lock_order_for_submission(p_order_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public.assert_admin();
  update public.orders
     set fulfillment_status = 'submitting'
   where id = p_order_id
     and payment_status = 'paid'
     and provider_order_id is null
     and fulfillment_status in ('queued', 'failed');
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function public.increment_discount_redemption(p_code text)
returns void language sql security definer set search_path = public as $$
  update public.discount_codes set times_redeemed = times_redeemed + 1 where code = upper(p_code);
$$;

-- -----------------------------------------------------------------------------
-- Public: best sellers (only exposes ids & unit counts of active products)
-- -----------------------------------------------------------------------------
create or replace function public.best_selling_products(p_limit integer default 8, p_days integer default 90)
returns table (product_id uuid, units bigint)
language sql stable security definer set search_path = public as $$
  select oi.product_id, sum(oi.quantity)::bigint as units
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    join public.products p on p.id = oi.product_id
   where o.paid_at >= now() - make_interval(days => p_days)
     and o.payment_status in ('paid', 'partially_refunded')
     and p.status = 'active'
   group by oi.product_id
   order by units desc
   limit p_limit;
$$;

create or replace function public.product_rating_summary(p_product_id uuid)
returns table (avg_rating numeric, review_count bigint)
language sql stable security definer set search_path = public as $$
  select round(avg(rating)::numeric, 2), count(*)
    from public.reviews where product_id = p_product_id and is_approved;
$$;

-- -----------------------------------------------------------------------------
-- Reporting (admin only). "Recognized" orders = paid at some point.
-- -----------------------------------------------------------------------------
create or replace function public.report_overview(p_from timestamptz, p_to timestamptz)
returns table (
  revenue_cents bigint, gross_sales_cents bigint, refunds_cents bigint, orders bigint, units bigint,
  profit_cents bigint, aov_cents bigint, customers bigint, repeat_customers bigint
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return query
  with o as (
    select * from public.orders
     where paid_at >= p_from and paid_at < p_to
       and payment_status in ('paid', 'partially_refunded', 'refunded')
  ), cust as (
    select lower(email) as e, count(*) as n
      from public.orders
     where paid_at is not null and payment_status in ('paid', 'partially_refunded', 'refunded')
       and lower(email) in (select lower(email) from o)
     group by lower(email)
  )
  select
    coalesce(sum(o.total_cents - o.tax_cents - o.refunded_cents), 0)::bigint,
    coalesce(sum(o.total_cents - o.tax_cents), 0)::bigint,
    coalesce(sum(o.refunded_cents), 0)::bigint,
    count(*)::bigint,
    coalesce((select sum(oi.quantity) from public.order_items oi where oi.order_id in (select id from o)), 0)::bigint,
    coalesce(sum(o.profit_cents), 0)::bigint,
    case when count(*) = 0 then 0 else (sum(o.total_cents - o.tax_cents) / count(*))::bigint end,
    (select count(*) from cust)::bigint,
    (select count(*) from cust where n > 1)::bigint
  from o;
end $$;

create or replace function public.report_daily(p_from timestamptz, p_to timestamptz)
returns table (day date, revenue_cents bigint, orders bigint, profit_cents bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return query
  select d::date,
         coalesce(sum(o.total_cents - o.tax_cents - o.refunded_cents), 0)::bigint,
         count(o.id)::bigint,
         coalesce(sum(o.profit_cents), 0)::bigint
    from generate_series(date_trunc('day', p_from), date_trunc('day', p_to - interval '1 second'), interval '1 day') d
    left join public.orders o
      on date_trunc('day', o.paid_at) = d
     and o.payment_status in ('paid', 'partially_refunded', 'refunded')
   group by d
   order by d;
end $$;

-- Per-item profit estimate: line revenue - production cost - processing fee share.
-- (Shipping is accounted at order level.)
create or replace function public.report_products(p_from timestamptz, p_to timestamptz)
returns table (
  product_id uuid, title text, slug text, design_id uuid, product_type text, status public.product_status,
  views bigint, add_to_carts bigint, units bigint, orders bigint,
  revenue_cents bigint, profit_cents bigint, conversion_rate numeric
)
language plpgsql stable security definer set search_path = public as $$
declare fee_pct numeric;
begin
  perform public.assert_admin();
  select stripe_fee_percent into fee_pct from public.store_settings where id = 1;
  return query
  with ev as (
    select e.product_id,
           count(*) filter (where e.event_type = 'product_view') as views,
           count(*) filter (where e.event_type = 'add_to_cart') as atc
      from public.analytics_events e
     where e.created_at >= p_from and e.created_at < p_to and e.product_id is not null
     group by e.product_id
  ), sales as (
    select oi.product_id,
           sum(oi.quantity) as units,
           count(distinct oi.order_id) as orders,
           sum(oi.total_cents) as revenue,
           sum(oi.total_cents - oi.unit_cost_cents * oi.quantity - round(oi.total_cents * fee_pct / 100.0)) as profit
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
     where o.paid_at >= p_from and o.paid_at < p_to
       and o.payment_status in ('paid', 'partially_refunded')
     group by oi.product_id
  )
  select p.id, p.title, p.slug, p.design_id, p.product_type, p.status,
         coalesce(ev.views, 0)::bigint, coalesce(ev.atc, 0)::bigint,
         coalesce(sales.units, 0)::bigint, coalesce(sales.orders, 0)::bigint,
         coalesce(sales.revenue, 0)::bigint, coalesce(sales.profit, 0)::bigint,
         case when coalesce(ev.views, 0) = 0 then 0
              else round(coalesce(sales.orders, 0)::numeric / ev.views * 100, 2) end
    from public.products p
    left join ev on ev.product_id = p.id
    left join sales on sales.product_id = p.id
   where p.status <> 'draft' or sales.product_id is not null
   order by coalesce(sales.revenue, 0) desc, coalesce(ev.views, 0) desc;
end $$;

create or replace function public.report_designs(p_from timestamptz, p_to timestamptz)
returns table (
  design_id uuid, title text, products bigint, views bigint, add_to_carts bigint,
  units bigint, revenue_cents bigint, profit_cents bigint, conversion_rate numeric
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return query
  select d.id, d.title,
         count(distinct r.product_id)::bigint,
         coalesce(sum(r.views), 0)::bigint, coalesce(sum(r.add_to_carts), 0)::bigint,
         coalesce(sum(r.units), 0)::bigint, coalesce(sum(r.revenue_cents), 0)::bigint,
         coalesce(sum(r.profit_cents), 0)::bigint,
         case when coalesce(sum(r.views), 0) = 0 then 0
              else round(sum(r.orders)::numeric / sum(r.views) * 100, 2) end
    from public.designs d
    left join public.report_products(p_from, p_to) r on r.design_id = d.id
   where d.status <> 'archived' or r.units > 0
   group by d.id, d.title
   order by coalesce(sum(r.profit_cents), 0) desc, coalesce(sum(r.views), 0) desc;
end $$;

create or replace function public.report_collections(p_from timestamptz, p_to timestamptz)
returns table (
  collection_id uuid, title text, slug text, products bigint, views bigint,
  units bigint, revenue_cents bigint, profit_cents bigint
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return query
  select c.id, c.title, c.slug,
         count(distinct pc.product_id)::bigint,
         coalesce(sum(r.views), 0)::bigint,
         coalesce(sum(r.units), 0)::bigint,
         coalesce(sum(r.revenue_cents), 0)::bigint,
         coalesce(sum(r.profit_cents), 0)::bigint
    from public.collections c
    left join public.product_collections pc on pc.collection_id = c.id
    left join public.report_products(p_from, p_to) r on r.product_id = pc.product_id
   group by c.id, c.title, c.slug
   order by coalesce(sum(r.revenue_cents), 0) desc;
end $$;

create or replace function public.report_funnel(p_from timestamptz, p_to timestamptz)
returns table (event_type text, events bigint, sessions bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return query
  select e.event_type, count(*)::bigint, count(distinct e.session_id)::bigint
    from public.analytics_events e
   where e.created_at >= p_from and e.created_at < p_to
   group by e.event_type;
end $$;

create or replace function public.report_referrals(p_from timestamptz, p_to timestamptz)
returns table (code text, orders bigint, revenue_cents bigint, profit_cents bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return query
  select coalesce(o.referral_code, o.attribution ->> 'utm_source', '(direct)'),
         count(*)::bigint,
         sum(o.total_cents - o.tax_cents - o.refunded_cents)::bigint,
         coalesce(sum(o.profit_cents), 0)::bigint
    from public.orders o
   where o.paid_at >= p_from and o.paid_at < p_to
     and o.payment_status in ('paid', 'partially_refunded', 'refunded')
   group by 1
   order by 3 desc;
end $$;

-- Lock reporting/queue functions to authenticated + service role.
revoke all on function public.claim_fulfillment_jobs(integer) from public, anon;
revoke all on function public.lock_order_for_submission(uuid) from public, anon;
revoke all on function public.increment_discount_redemption(text) from public, anon, authenticated;
revoke all on function public.report_overview(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_daily(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_products(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_designs(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_collections(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_funnel(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_referrals(timestamptz, timestamptz) from public, anon;
