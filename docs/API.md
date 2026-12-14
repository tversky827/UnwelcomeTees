# API reference

All routes live under `src/app/api` (plus `src/app/auth/*`).

- **Responses:** JSON. Errors come back as `{ "error": string, "details"?: any }` with the matching HTTP status: 400 for validation errors (zod issues in `details`), 401/403 for auth, 404, 409 for conflicts, 502 for a provider error, 503 when an integration isn't configured.
- **Admin routes:** require a signed-in user whose `profiles.role = 'admin'`. The Supabase session cookie is checked on every request, and RLS enforces the same rule again in the database.
- **Money:** all amounts are **integer cents** (USD).

## Public

| Method | Path | Body / Query | Notes |
|---|---|---|---|
| POST | `/api/checkout` | `{ lines: [{ variantId, quantity }], discountCode?, sessionId? }` | Reprices every line on the server and creates a pending order and a Stripe Checkout Session. Returns `{ url, orderId }`. Returns **409** if an item is unavailable. Rate-limited |
| POST | `/api/discount` | `{ code, subtotalCents }` | Previews a code: `{ code, kind, value, amountCents, description }`. 404 if the code is invalid or expired |
| POST | `/api/newsletter` | `{ email, source? }` | Idempotent upsert. Rate-limited |
| POST | `/api/reviews` | `{ productId, rating 1-5, title?, body, authorName }` | Must be signed in. Reviews are stored as pending moderation, and the verified-buyer flag is set automatically |
| POST | `/api/events` | `{ type, sessionId, productId?, path?, value? … }` | First-party analytics beacon. Always returns 204 |
| GET | `/auth/callback?code&next` | – | Supabase auth code exchange (magic link, sign-up confirmation) |
| POST | `/auth/signout` | – | Clears the session |

## Webhooks

| Path | Verification | Handled events |
|---|---|---|
| `/api/webhooks/stripe` | `Stripe-Signature` via `stripe.webhooks.constructEvent` | `checkout.session.completed`, `checkout.session.async_payment_succeeded` (mark paid and enqueue fulfillment), `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded` (record refund, cancel fulfillment if not yet in production), `charge.dispute.created` (put the order on hold and log it) |
| `/api/webhooks/printify` | `X-Pf-Signature: sha256=HMAC(secret, body)`, timing-safe comparison | `order:*` (re-fetch the order and sync status, costs and shipments, then send emails), `product:deleted` (archive the local product) |

Both webhooks:

- Deduplicate on `(source, event_id)` in `webhook_events`.
- Return 2xx only after the event is safely recorded.
- Return 500 on handler failure so the provider retries.
- Use `after()` to do follow-up work without delaying the response.

## Cron (`Authorization: Bearer $CRON_SECRET`)

| Method | Path | |
|---|---|---|
| GET | `/api/cron/fulfillment` | Claims due jobs (`FOR UPDATE SKIP LOCKED`) and runs them |
| GET | `/api/cron/reconcile` | Reconciles pending payments, open provider orders and stuck jobs; prunes logs |

## Admin

### Designs and assets

| Method | Path | Notes |
|---|---|---|
| POST | `/api/admin/designs/upload-url` | `{ fileName, contentType }` → `{ path, token, signedUrl }`. The browser uploads directly to the private `designs` bucket |
| GET / POST | `/api/admin/designs` | List: `?q&status&category&tag`, with signed preview URLs. Create: `{ title, storagePath, mimeType, width, height, fileSize, hasTransparency, category, tags }` |
| GET / PATCH / DELETE | `/api/admin/designs/[id]` | DELETE archives the design instead of deleting it if products use it |
| POST | `/api/admin/assets/upload-url` | Signed upload to `public-assets` (collection covers) |

### Printify catalog and templates

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/catalog/blueprints?q` | Cached Printify catalog |
| GET | `/api/admin/catalog/blueprints/[id]` | Blueprint details and print providers |
| GET | `/api/admin/catalog/blueprints/[id]/providers/[providerId]` | Variants (in stock), colors, sizes, placeholders, shipping profile |
| GET / POST | `/api/admin/templates` | Saved product templates: blueprint, provider, position, placement, colors, sizes, default collections |
| PATCH / DELETE | `/api/admin/templates/[id]` | |

### Publishing

| Method | Path | Notes |
|---|---|---|
| POST | `/api/admin/publish/drafts` | `{ designId, items: [{ templateId?, blueprintId, printProviderId, productType, colors, sizes, position, placement, targetProfitCents? }], collectionIds, tags, title?, description?, useAI }`. Creates Printify products, reads real costs, prices every variant, saves mockups, and stores **draft** products. Returns `{ results, products }`, where each product includes per-variant `profit` |
| POST | `/api/admin/publish/finalize` | `{ products: [{ productId, prices?: { [variantId]: cents }, title?, description? }] }`. Applies price overrides, publishes to Printify, and sets the product active |
| POST | `/api/admin/publish/quick` | Drafts and finalize in one call (one-click publish) |
| POST | `/api/admin/publish/discard` | `{ productIds }`. Deletes the drafts locally and in Printify |
| POST | `/api/admin/copy` | Product or marketing copy (Claude when configured, otherwise template copy) |

### Products

| Method | Path | Notes |
|---|---|---|
| GET / PATCH / DELETE | `/api/admin/products/[id]` | PATCH accepts fields, `variantsEnabled`, `prices`, `targetProfitCents` (reprice all variants), `collectionIds`, `status`. DELETE `?provider=1` also deletes the product in Printify |
| POST | `/api/admin/products/[id]/sync` | Re-pull variants, costs and images from Printify |
| POST | `/api/admin/products/[id]/duplicate` | New Printify product from the same design and settings |
| POST | `/api/admin/products/bulk` | `{ productIds, action: publish\|unpublish\|archive\|feature\|unfeature\|reprice\|add_collection, targetProfitCents?, collectionId? }` |

### Collections

| Method | Path | Notes |
|---|---|---|
| GET / POST | `/api/admin/collections` | |
| PATCH / DELETE | `/api/admin/collections/[id]` | |
| POST | `/api/admin/collections/reorder` | `{ ids: [...] }` |

### Orders

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/orders/[id]` | Order, items, shipments, events, jobs |
| POST | `/api/admin/orders/[id]` | `{ action }` — see the actions below |

Order actions:

- `approve`: send a held order to production
- `release_hold`: let auto-submit handle it
- `retry`: re-run failed fulfillment
- `sync`: pull from Printify
- `cancel_fulfillment`
- `refund { amountCents?, reason? }`: full refund if no amount is given
- `note { note }`
- `update_address { address }`: only before the Printify order exists

### Marketing, settings and operations

| Method | Path | Notes |
|---|---|---|
| GET / POST | `/api/admin/discounts` | POST `{ code, kind: percent\|fixed, value, min_subtotal_cents?, max_redemptions?, starts_at?, ends_at? }` creates the Stripe coupon and promotion code |
| PATCH | `/api/admin/discounts/[id]` | Activate or deactivate (synced to the Stripe promotion code) |
| GET / POST | `/api/admin/referrals` | Referral or affiliate codes (`?ref=CODE` links) with commission rate |
| PATCH | `/api/admin/referrals/[id]` | |
| PATCH / DELETE | `/api/admin/reviews/[id]` | Approve or hide |
| GET | `/api/admin/newsletter` | CSV export |
| GET / PATCH | `/api/admin/settings` | `{ settings?, rules?, deleteRuleIds? }`. Store settings and pricing rules. GET also returns flags showing which integrations are configured |
| GET | `/api/admin/printify/status` | Token and shop check, lists shops |
| POST | `/api/admin/printify/webhooks` | Registers the Printify webhook topics; safe to repeat |
| POST | `/api/admin/jobs/run` | Run due fulfillment jobs now |
