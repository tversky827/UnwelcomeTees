# UNWELCOME

> Not for everyone. Thankfully.

A production print-on-demand streetwear store: **Next.js (App Router) + TypeScript + Tailwind** on **Vercel**, **Supabase** (Postgres + Auth + Storage, with RLS), **Stripe Checkout** for payments, and **Printify** for production and fulfillment.

You upload a transparent PNG, choose products, and publish with Quick Publish. Customers pay through Stripe. A verified webhook creates the Printify order, and Printify webhooks bring back tracking and send the customer shipping emails. Profit is tracked for every variant and every order.

---

## What's inside

| Area | Highlights |
|---|---|
| **Storefront** | Home with hero, new arrivals, best sellers, collections, featured, limited drops (with countdown), newsletter and socials. Also shop-all with filters and sort, search, product pages (gallery, color and size selectors, size chart, shipping estimate, reviews, related products, share links, JSON-LD, per-product OG image), cart drawer, a cart that persists across tabs, and customer accounts with order history and tracking |
| **Collections** | Stored in the database rather than hardcoded. Admins can create, edit, reorder, publish and delete them, and each has a cover image, SEO fields and a landing page. Starter collections can be seeded from `supabase/seed.sql` (optional) |
| **Design library** | Drag-and-drop upload to private storage (signed URLs). Checks for transparency and dimensions. Categories, tags, search and status. Shows which products use each design. The artwork is uploaded to Printify once and reused |
| **Quick Publish** | One design to many products in a single screen: pick saved templates (blueprint, provider, colors, sizes, placement), then create drafts. Each draft becomes a real Printify product with real costs and mockups, and is auto-priced to your profit target. You review profit per variant, override prices, then publish. A one-click mode is also available |
| **Pricing engine** | Editable rules for each product type (target profit, minimum price, rounding, discount buffer). Stripe fees are modeled. Shipping can be customer pays, free (you subsidize it), flat rate, or free over a threshold. Profit is shown before you publish, including who pays shipping |
| **Fulfillment** | Verified Stripe webhook → order paid → Printify order created (idempotent via `external_id`, with a row lock) → auto-submitted or held for approval → Printify webhooks for shipments and delivery → emails. A job queue with exponential backoff retries failures, a reconciliation cron catches anything missed, and a dead-letter state surfaces orders that need a person |
| **Payments** | Stripe Checkout (cards, Apple Pay, Google Pay, Link), promo codes, server-side repricing, shipping rates by zone, receipts, full and partial refunds (a refund cancels the Printify order if it hasn't gone into production yet), and dispute logging |
| **Admin** | KPIs, orders with manual actions (approve, hold, retry, sync, cancel, refund, edit address, notes), products (bulk publish and unpublish, duplicate, reprice, variants, collections, archive), designs, catalog browser, templates, collections, reviews, discounts, referrals, marketing kit (links, UTM builder, captions per platform), analytics, settings and logs |
| **Analytics** | First-party event log (views, add to cart, checkout, purchase) plus GA4, Meta Pixel and TikTok. Reports cover revenue, profit, conversion funnel, best sellers, profit by design and by collection, repeat customers and referrals, with date filters and invest-or-discontinue signals |

## Quick start (local)

```bash
npm install
cp .env.example .env.local       # fill in Supabase + Stripe test + Printify keys
# apply database schema (Supabase CLI) — or paste the SQL files in order into the SQL editor
supabase db push                 # runs supabase/migrations/*
psql "$DATABASE_URL" -f supabase/seed.sql   # the starter collections (optional)
npm run dev
```

1. Sign up at `/login` with an email listed in `ADMIN_EMAILS`. You are promoted to admin automatically.
2. Open **Admin → Settings → Integrations** to test the Printify connection and register Printify webhooks.
3. Forward Stripe webhooks locally with `stripe listen --forward-to localhost:3000/api/webhooks/stripe`.
4. Go to **Admin → Templates** and save a few product templates (for example Gildan 5000 tee, Gildan 18500 hoodie, Gildan 18000 crewneck).
5. Go to **Admin → Designs**, drop in a PNG, then open **Quick Publish**.

Full setup guides:

- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md): Supabase, Stripe, Printify, Resend and analytics setup, step by step
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Vercel deployment, crons, domains, go-live checklist
- [docs/API.md](docs/API.md): every API route
- [docs/OPERATIONS.md](docs/OPERATIONS.md): how orders flow, what each status means, and how to handle failures
- [docs/DECISIONS.md](docs/DECISIONS.md): engineering decisions and trade-offs

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` / `typecheck` | ESLint / `tsc --noEmit` |
| `npm test` | Unit tests (pricing engine, Printify provider, fulfillment state machine) |
| `npm run test:db` | Applies all migrations to a scratch Postgres and runs SQL tests (RLS, profit trigger, job queue locking, reports) |
| `npm run test:e2e` | Full purchase → fulfillment end-to-end run against a local Supabase stack. See [e2e/README.md](e2e/README.md) |

## Project layout

```
src/
  app/(store)/        storefront routes (ISR, 5-min revalidate + on-demand revalidation)
  app/admin/          admin dashboard (server-rendered, admin-only)
  app/api/            route handlers (webhooks, checkout, cron, admin APIs)
  components/         brand, ui, store, admin
  lib/                server logic: pricing, checkout, orders/*, fulfillment/* (provider abstraction), publishing/*
  proxy.ts            session refresh, /admin + /account gating, referral/UTM capture
supabase/
  migrations/         schema, RLS, SQL functions/reports
  seed.sql            launch collections
  tests/              SQL tests
e2e/                  local stack + Stripe/Printify test doubles + Playwright runner (testing only)
tests/                vitest unit tests
```

## Security model

- **Secrets stay on the server.** Stripe, Printify, the Supabase service role, Resend and Anthropic keys are only read in `server-only` modules. The browser gets the Supabase anon key and pixel IDs, nothing else.
- **RLS on every table.** Anonymous users can read active products and published collections. Customers can read only their own orders. Admin access is checked in the database (`is_admin()`), and also in every admin route and page.
- **Webhooks are signature-verified** (Stripe `constructEvent`; Printify HMAC-SHA256 compared in constant time) and **deduplicated** in `webhook_events`.
- **Prices are never trusted from the client.** Checkout reprices every line from the database.
- **Fulfillment only starts after a verified payment.** The Printify order's `external_id` is our order id, and creation takes a row lock, so retries and duplicate webhooks can't create a second order.
