#!/usr/bin/env bash
# Applies all migrations to a throwaway local Postgres DB and runs SQL tests.
# Usage: DATABASE_URL=postgres://postgres@localhost/postgres npm run test:db
set -euo pipefail
ADMIN_URL="${DATABASE_URL:-postgres://postgres@localhost:5432/postgres}"
DB="unwelcome_test_$$"
psql "$ADMIN_URL" -qc "create database $DB"
trap 'psql "$ADMIN_URL" -qc "drop database if exists $DB"' EXIT
URL="${ADMIN_URL%/*}/$DB"
for f in supabase/tests/supabase_shim.sql supabase/migrations/*.sql supabase/seed.sql; do
  psql "$URL" -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null
done
psql "$URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/db_test.sql | tail -1
