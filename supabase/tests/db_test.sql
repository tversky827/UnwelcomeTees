-- Database behaviour tests. Run with: npm run test:db  (needs local Postgres)
\set ON_ERROR_STOP 1
begin;
set local request.jwt.claim.role = 'service_role';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'buyer@example.com');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';

insert into public.products (id, slug, title, status, provider_product_id, price_cents)
values ('10000000-0000-0000-0000-000000000001', 'live-tee', 'Live Tee', 'active', 'p1', 2999),
       ('10000000-0000-0000-0000-000000000002', 'draft-tee', 'Draft Tee', 'draft', 'p2', 2999);

-- Profit trigger: 2 tees, 59.98 total, cost 2*11.50 + 4.75 shipping, fee 2.9%+30c
insert into public.orders (id, email, payment_status, status, fulfillment_status, subtotal_cents, shipping_cents, total_cents,
                           estimated_production_cents, estimated_shipping_cost_cents, paid_at)
values ('20000000-0000-0000-0000-000000000001', 'buyer@example.com', 'paid', 'paid', 'queued', 5998, 475, 6473, 2300, 475, now());
do $$ declare p int; begin
  select profit_cents into p from public.orders where id = '20000000-0000-0000-0000-000000000001';
  -- 6473 - 0 - 0 - 2300 - 475 - (round(6473*0.029)=188 + 30) = 3480
  if p <> 3480 then raise exception 'profit expected 3480 got %', p; end if;
end $$;

-- Lock for submission is exclusive
do $$ begin
  if not public.lock_order_for_submission('20000000-0000-0000-0000-000000000001') then raise exception 'first lock should win'; end if;
  if public.lock_order_for_submission('20000000-0000-0000-0000-000000000001') then raise exception 'second lock should lose'; end if;
end $$;

-- Duplicate live job prevented
insert into public.fulfillment_jobs (order_id, kind) values ('20000000-0000-0000-0000-000000000001', 'create_order');
do $$ begin
  begin
    insert into public.fulfillment_jobs (order_id, kind) values ('20000000-0000-0000-0000-000000000001', 'create_order');
    raise exception 'duplicate job allowed';
  exception when unique_violation then null; end;
end $$;
do $$ declare n int; begin
  select count(*) into n from public.claim_fulfillment_jobs(10);
  if n <> 1 then raise exception 'expected 1 claimed job, got %', n; end if;
  select count(*) into n from public.claim_fulfillment_jobs(10);
  if n <> 0 then raise exception 'job claimed twice'; end if;
end $$;

-- Reports execute
select * from public.report_overview(now() - interval '1 day', now() + interval '1 day');
select count(*) from public.report_daily(now() - interval '7 day', now());
select count(*) from public.report_products(now() - interval '7 day', now() + interval '1 day');
select count(*) from public.report_designs(now() - interval '7 day', now());
select count(*) from public.report_collections(now() - interval '7 day', now());

-- RLS: anon sees only active products and no orders
reset request.jwt.claim.role;
set local role anon;
do $$ declare n int; begin
  select count(*) into n from public.products;
  if n <> 1 then raise exception 'anon should see 1 product, saw %', n; end if;
  select count(*) into n from public.orders;
  if n <> 0 then raise exception 'anon must not see orders'; end if;
  begin
    perform public.report_overview(now() - interval '1 day', now());
    raise exception 'anon ran admin report';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- RLS: customer sees own order (linked by email on signup trigger), cannot self-promote
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ declare n int; begin
  select count(*) into n from public.orders;
  if n <> 0 then raise exception 'order was created after signup so it is not linked; saw %', n; end if;
  begin
    update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000c';
    raise exception 'self promotion allowed';
  exception when raise_exception then
    if sqlerrm = 'self promotion allowed' then raise; end if;
  end;
end $$;
reset role;

-- Admin sees everything via RLS
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ declare n int; begin
  select count(*) into n from public.products;
  if n <> 2 then raise exception 'admin should see 2 products, saw %', n; end if;
end $$;
reset role;

\echo 'ALL DB TESTS PASSED'
rollback;
