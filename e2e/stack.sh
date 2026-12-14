#!/usr/bin/env bash
# Local Supabase-compatible stack for end-to-end tests:
#   Postgres (system, :5432) + GoTrue (:9999) + PostgREST (:3001) + Storage API (:5000) + gateway (:54321)
# Requires: local Postgres superuser access (psql as postgres) and Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=unwelcome_e2e
SECRET="e2e-super-secret-jwt-token-with-at-least-32-characters"
KEYS=$(node -e 'import("./e2e/jwt.mjs").then(m=>console.log(m.ANON_KEY+" "+m.SERVICE_KEY))')
ANON=${KEYS% *}; SERVICE=${KEYS#* }
PSQL="psql -v ON_ERROR_STOP=1 -q"
as_pg() { su postgres -c "$*"; }

docker rm -f uw-gotrue uw-postgrest uw-storage >/dev/null 2>&1 || true
as_pg "dropdb --if-exists --force $DB" ; as_pg "createdb $DB"
as_pg "$PSQL -d $DB" <<'SQL'
do $$ begin
  if not exists (select from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
  if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
  if not exists (select from pg_roles where rolname='authenticator') then create role authenticator noinherit login password 'postgres'; end if;
  if not exists (select from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin noinherit createrole login password 'postgres'; end if;
  if not exists (select from pg_roles where rolname='supabase_storage_admin') then create role supabase_storage_admin noinherit createrole login password 'postgres'; end if;
end $$;
alter role authenticator password 'postgres';
alter role supabase_storage_admin set search_path = storage, public;
alter role supabase_auth_admin set search_path = auth;
alter database unwelcome_e2e set search_path = "$user", public, storage;
grant anon, authenticated, service_role to authenticator;
grant anon, authenticated, service_role to supabase_storage_admin;
create schema auth authorization supabase_auth_admin;
create schema storage authorization supabase_storage_admin;
create extension if not exists pgcrypto;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role, postgres;
grant all on database unwelcome_e2e to supabase_auth_admin, supabase_storage_admin;
SQL

docker run -d --name uw-gotrue --network host \
  -e GOTRUE_API_HOST=127.0.0.1 -e PORT=9999 -e API_EXTERNAL_URL=http://localhost:54321/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:postgres@127.0.0.1:5432/$DB?search_path=auth" \
  -e GOTRUE_SITE_URL=http://localhost:3000 -e GOTRUE_URI_ALLOW_LIST="http://localhost:3000/**" \
  -e GOTRUE_JWT_SECRET="$SECRET" -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_DISABLE_SIGNUP=false -e GOTRUE_SMTP_ADMIN_EMAIL=admin@example.com \
  supabase/gotrue:v2.177.0 >/dev/null

for i in $(seq 1 60); do as_pg "psql -tAq -d $DB -c \"select to_regclass('auth.users') is not null and to_regprocedure('auth.uid()') is not null\"" | grep -q t && break; sleep 1; done
echo "gotrue migrated"

docker run -d --name uw-storage --network host \
  -e ANON_KEY="$ANON" -e SERVICE_KEY="$SERVICE" -e AUTH_JWT_SECRET="$SECRET" -e PGRST_JWT_SECRET="$SECRET" \
  -e "DATABASE_URL=postgres://supabase_storage_admin:postgres@127.0.0.1:5432/$DB" -e DB_INSTALL_ROLES=false \
  -e STORAGE_BACKEND=file -e FILE_STORAGE_BACKEND_PATH=/tmp/storage -e TENANT_ID=stub -e REGION=local -e GLOBAL_S3_BUCKET=stub \
  -e FILE_SIZE_LIMIT=104857600 -e SERVER_PORT=5000 -e PORT=5000 -e ENABLE_IMAGE_TRANSFORMATION=false \
  supabase/storage-api:v1.25.7 >/dev/null
for i in $(seq 1 60); do as_pg "psql -tAq -d $DB -c \"select to_regclass('storage.objects') is not null and exists(select 1 from information_schema.columns where table_schema='storage' and table_name='objects' and column_name='user_metadata')\"" | grep -q t && break; sleep 1; done
sleep 2
as_pg "$PSQL -d $DB -c 'grant usage on schema storage to anon, authenticated, service_role; grant all on all tables in schema storage to anon, authenticated, service_role; grant all on all sequences in schema storage to anon, authenticated, service_role; grant all on all functions in schema storage to anon, authenticated, service_role;'"
echo "storage migrated"

for f in supabase/migrations/*.sql supabase/seed.sql; do as_pg "$PSQL -d $DB -f $PWD/$f"; done
as_pg "$PSQL -d $DB -c 'grant all on all tables in schema public to anon, authenticated, service_role; grant all on all sequences in schema public to anon, authenticated, service_role; grant execute on all functions in schema public to authenticated, service_role;'"
echo "app migrations applied"

docker run -d --name uw-postgrest --network host \
  -e "PGRST_DB_URI=postgres://authenticator:postgres@127.0.0.1:5432/$DB" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET="$SECRET" -e PGRST_SERVER_PORT=3001 -e PGRST_DB_USE_LEGACY_GUCS=false \
  postgrest/postgrest:v12.2.12 >/dev/null
for i in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:3001/ -H "apikey: $ANON" && break; sleep 1; done
echo "postgrest up"
echo "ANON=$ANON"
echo "SERVICE=$SERVICE"
