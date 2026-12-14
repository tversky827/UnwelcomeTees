#!/usr/bin/env bash
# Resets mutable app data between E2E runs (keeps schema, seeded collections, settings, pricing rules)
# and restarts the Stripe/Printify test doubles with empty state.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=unwelcome_e2e
LOGS=${LOGS:-/tmp/uw-e2e-logs}; mkdir -p "$LOGS"
su postgres -c "psql -v ON_ERROR_STOP=1 -q -d $DB" <<'SQL'
truncate analytics_events, app_logs, webhook_events, fulfillment_jobs, order_events, shipments, order_items, orders,
  reviews, product_collections, product_images, product_variants, products, product_templates, designs,
  discount_codes, referral_codes, newsletter_subscribers restart identity cascade;
alter sequence if exists order_number_seq restart with 1001;
update store_settings set auto_submit_orders = false;
delete from auth.users;
delete from storage.objects where bucket_id = 'designs';
SQL
pkill -f "e2e/fake-printify.mjs" || true
pkill -f "e2e/fake-stripe.mjs" || true
sleep 0.5
APP_URL=http://localhost:3000 nohup node e2e/fake-printify.mjs > "$LOGS/printify.log" 2>&1 &
APP_URL=http://localhost:3000 nohup node e2e/fake-stripe.mjs > "$LOGS/stripe.log" 2>&1 &
pgrep -f "e2e/gateway.mjs" > /dev/null || nohup node e2e/gateway.mjs > "$LOGS/gateway.log" 2>&1 &
sleep 1
echo "reset done"
