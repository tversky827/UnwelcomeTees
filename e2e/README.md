# End-to-end test (local)

Runs the whole business loop against **real Supabase services** (Postgres 16, GoTrue, PostgREST, Storage API in Docker) and **test doubles** of Stripe and Printify. Those are `fake-stripe.mjs` and `fake-printify.mjs`: small stateful servers that speak the same REST shapes and send webhooks signed the same way.

The app runs as a production build (`next build && next start`) and finds the fakes only through `STRIPE_API_BASE` and `PRINTIFY_API_BASE`. These files are for testing only and are never imported by the app.

```bash
bash e2e/stack.sh            # once: create DB unwelcome_e2e, start GoTrue/PostgREST/Storage, apply migrations + seed
node e2e/gateway.mjs &       # :54321 → Supabase-style gateway (auth/rest/storage + CORS)
bash e2e/reset.sh            # clean data + (re)start fake Stripe (:12111) and fake Printify (:4010)
bash e2e/build-app.sh        # build with the E2E env (NEXT_PUBLIC_* are inlined at build time)
bash e2e/start-app.sh &      # next start on :3000
node e2e/run.mjs             # 25 steps; screenshots + results.json in e2e/screenshots/
```

What it covers:

- **Admin setup:** admin bootstrap and login, Printify connection test, design upload (signed URL into the private bucket), catalog and templates.
- **Publishing:** Quick Publish drafts (real costs, mockups, per-variant auto-pricing that meets the profit target, artwork uploaded once), price override and publish, one-click publish.
- **Storefront:** home, collection, search and product pages, JSON-LD and the OG image; a mobile add-to-cart → cart → Stripe Checkout → pay → success page.
- **Payment and fulfillment:**
  - The signed webhook marks the order paid with the correct totals, fee and profit, and the Printify order is created and held.
  - A duplicate webhook is a no-op, and a forged signature is rejected.
  - Approve → production → shipment and delivery webhooks → tracking.
- **Codes and refunds:**
  - A discount code (Stripe coupon and promotion code) used with auto-submit on.
  - A refund after production is flagged as too late to cancel; a refund before production cancels the Printify order.
- **Failure paths:** a tampered or unknown variant gets 409; cron endpoints require the secret; a permanent Printify error is surfaced, then fixed via address edit and retried.
- **Admin and accounts:** every admin page renders; analytics reports see the orders and views; guest orders are linked when the customer signs up later.
