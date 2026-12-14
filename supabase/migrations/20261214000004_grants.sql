-- =============================================================================
-- Explicit API role privileges.
-- Newer Supabase projects no longer auto-grant the API roles (anon,
-- authenticated, service_role) access to new tables/functions in `public`.
-- Grant exactly what the app needs. Row Level Security (migration 2) still
-- decides which ROWS each role can see or change; these grants only allow the
-- roles to reach the tables at all. Safe to re-run.
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- Server (service role key, server-only): full access.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Signed-in users: RLS limits them to their own rows (orders, profile, reviews).
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Anonymous visitors: read-only; RLS limits to active products, published collections, etc.
grant select on all tables in schema public to anon;

-- Functions used by RLS policies / storefront.
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.assert_admin() to authenticated;
grant execute on function public.best_selling_products(integer, integer) to anon, authenticated;
grant execute on function public.product_rating_summary(uuid) to anon, authenticated;
-- Admin reports check assert_admin() internally.
grant execute on function public.report_overview(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_daily(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_products(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_designs(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_collections(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_funnel(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_referrals(timestamptz, timestamptz) to authenticated;

-- Future tables/sequences/functions created by migrations get the same server access.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
