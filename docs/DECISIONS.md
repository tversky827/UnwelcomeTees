# Engineering decisions

These are independent decisions made while building UNWELCOME, with the reasoning behind each.

## Platform

1. **Next.js 16 App Router, Cache Components off.**
   - Storefront pages use time-based ISR (`revalidate = 300`), and admin edits trigger on-demand revalidation (`revalidatePath('/', 'layout')`).
   - Admin and account pages are fully dynamic.
   - This model is simpler to reason about for a store where most writes come from one admin.
2. **`proxy.ts`** (Next 16's replacement for middleware) only refreshes the Supabase session, gates `/admin` and `/account`, and captures `?ref=` and UTM parameters in first-party cookies. Real authorization runs again server-side and in RLS.
3. **Supabase for auth, database and storage.**
   - Server code uses the service-role client for privileged operations, and only in `server-only` modules.
   - Customer-facing reads use the anon key or the user's session, so RLS always applies.
   - The storefront catalog uses a cookie-less anon client so pages stay cacheable.
4. **Tailwind v4** with a small token set (`ink`, `bone`, `charcoal`, `signal` accent…) and three typefaces:
   - Anton (display)
   - Archivo (body)
   - Space Mono (labels)

   There are no gradients and no rounded "SaaS" cards. Texture comes from the distressed type treatment and grain.

## Commerce

5. **Stripe Checkout (hosted) instead of Elements.** You get Apple Pay, Google Pay, Link, 3-D Secure, receipts and address collection with zero PCI scope, and no Apple Pay domain verification is needed. The trade-off is less control over checkout styling.
6. **Server-side repricing:**
   - The cart in localStorage only holds display prices. `/api/checkout` loads every variant from the database, rejects unavailable ones (409), and builds `price_data` line items.
   - A pending order with snapshot rows (unit cost, design, collection) is written *before* redirecting to Stripe. That gives analytics the abandoned checkouts and makes the webhook a simple state change.
7. **Shipping:**
   - Two rate zones, US and international, computed with Printify's rule: the first-item rate per provider group, plus the additional-item rate for every other unit.
   - Each Stripe shipping rate carries `zone` and `provider_cost` metadata.
   - If a customer picks the domestic rate but enters a foreign address, the order is held for review rather than silently losing money.
   - Shipping modes: customer pays, free, flat rate, or free over a threshold. In the free modes the pricing engine builds the subsidy into the product price, so the target profit still holds.
8. **Pricing formula:**
   - `price = ((target + fixedFee + cost + shipCost) / (1 − fee%) − customerShipping) / (1 − discountBuffer)`
   - The result is then raised to the minimum price and rounded (to .99 by default).
   - The discount buffer keeps profit near the target even when a typical promo code is used.
9. **Discount codes are created in Stripe** (coupon plus promotion code) from the admin, and validated locally for the cart preview. Stripe is the source of truth at payment time.
10. **Tax:** off by default; can be turned on with `STRIPE_AUTOMATIC_TAX=1` once Stripe Tax registrations exist.

## Fulfillment

11. **Provider abstraction.** `FulfillmentProvider` covers catalog, uploads, products, shipping quotes, orders, webhooks and registration. Printify is the only implementation today; adding Printful means writing one class and a registry entry. Each product stores a `provider` column.
12. **The job queue lives in Postgres** (`fulfillment_jobs` with `FOR UPDATE SKIP LOCKED`), not an external queue.
    - Advantages: one fewer service, transactional with orders, and visible in the admin.
    - Jobs run immediately after the webhook via `after()`, and Vercel Cron is the safety net.
13. **Auto-submit is OFF by default.** New stores should eyeball their first orders. It can be turned on in Settings. Stripe test-mode payments are *always* held and labelled `TEST-` in Printify, so a test can never be produced and billed by accident.
14. **Printify's shipping emails are turned off.** The store sends its own branded emails through Resend. Each email is claimed atomically (`notified_at`) so it's sent once even if webhooks repeat.
15. **Printify webhooks are treated as hints.** Every webhook triggers a fresh `GET /orders/{id}`, so the database always reflects Printify's current state, even if webhooks arrive out of order.
16. **Status only moves forward** (e.g. `shipped` never goes back to `in_production`). Holds and cancellations always apply.

## Product and content

17. **Collections are data, not code.** They're seeded with the starter collections (optional) and fully editable in the admin. Products can belong to many collections.
18. **One design, many products.**
    - Designs live in a private bucket and are uploaded to Printify once; the image id is cached on the design.
    - Every product records `design_id`, so profit rolls up per design, and the "invest / keep / watch / discontinue" signal is based on that.
19. **AI copy is optional and always reviewed.** Claude is used only when `ANTHROPIC_API_KEY` is set, and the output is a draft in Quick Publish. Without the key, template copy is used.
20. **No automated social posting** (as requested). The marketing kit generates links, UTM tags and captions to copy and post by hand.
21. **Marketing consent is opt-in at checkout.**
    - Stripe Checkout shows its own unticked "email me about new drops" box (`consent_collection.promotions: "auto"`).
    - Buyers who tick it are added to `newsletter_subscribers` with source `checkout`. Buyers who don't stay off the list; their email is used for order emails only.
    - If Stripe refuses the option for the account, checkout is created without it rather than failing.
    - Phone numbers are collected for delivery only; there is no SMS consent, so they aren't used for marketing.

## Testing

21. **Test doubles exist only under `e2e/`.**
    - Stripe and Printify aren't reachable from the build sandbox, and Printify has no sandbox.
    - So the E2E suite runs against small stateful fakes that speak the same HTTP API and sign webhooks the same way (Stripe `t=,v1=` HMAC; Printify `sha256=` HMAC).
    - The app talks to them through its normal clients; the only switch is the `STRIPE_API_BASE` and `PRINTIFY_API_BASE` environment variables.
    - No production code path contains simulated data.
22. **Database tests run the real migrations** against Postgres (with a small `auth` and `storage` shim). The E2E suite runs the real Supabase services (GoTrue, PostgREST, Storage API) in Docker.

## Future-proofing

- **Multiple storefronts:** `store_settings` is a single row today; a `store_id` foreign key is the planned extension.
- **Wholesale:** a price-list table keyed by customer role.
- **Affiliates:** referral codes already carry a commission rate and attribution.
- **International shipping:** zones and `shipping_countries` are already configurable.
