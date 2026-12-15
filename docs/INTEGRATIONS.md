# Integrations

Every integration runs server-side and is configured with environment variables (see `.env.example`). In **Admin → Settings → Integrations** you can see which ones are configured and test the Printify connection.

---

## 1. Supabase (database, auth, storage)

1. Create a project at supabase.com and pick a region close to your Vercel region (for example `us-east-1` with Vercel `iad1`).
2. **Apply the schema** with one of these:
   - Supabase CLI: `supabase link --project-ref <ref>` and then `supabase db push`
   - Or the SQL editor: paste and run, in order:
     1. `supabase/migrations/20261214000001_init.sql`
     2. `supabase/migrations/20261214000002_rls.sql`
     3. `supabase/migrations/20261214000003_functions.sql`
     4. `supabase/migrations/20261214000004_grants.sql` (gives the app access to the tables; new Supabase projects need this)
     5. `supabase/seed.sql` (the starter collections (optional); re-running it is safe)
3. **Keys** (Project Settings → API):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server only)
4. **Storage:** the migration creates the buckets:
   - `designs` is **private**. It holds the source artwork. The admin UI reads it through short-lived signed URLs, and Printify fetches it through a signed URL once at upload time.
   - `public-assets` is **public**. It holds collection covers and similar images.
5. **Auth** (Authentication → URL Configuration):
   - Site URL: `https://yourdomain.com`
   - Redirect URLs: `https://yourdomain.com/auth/callback` (add `http://localhost:3000/auth/callback` for local dev)
   - Email: enable email/password and magic link. For production, set custom SMTP (Resend works) so auth emails don't hit Supabase's rate limits.
6. **Admins:**
   - Put your email in `ADMIN_EMAILS`, then sign up at `/login`. You're promoted the first time you sign in.
   - Alternatively, run: `update profiles set role='admin' where email='you@example.com';`
   - Customers cannot change their own role; a trigger blocks it.

## 2. Stripe (payments)

Use **test mode** (`sk_test_…`) until launch, then switch the keys in Vercel.

1. **API key:** Developers → API keys → Secret key → `STRIPE_SECRET_KEY`.
2. **Webhook:** Developers → Webhooks → Add endpoint.
   - URL: `https://yourdomain.com/api/webhooks/stripe`
   - Events:
     - `checkout.session.completed`
     - `checkout.session.async_payment_succeeded`
     - `checkout.session.async_payment_failed`
     - `checkout.session.expired`
     - `charge.refunded`
     - `charge.dispute.created`
   - Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
   - For local dev, run `stripe listen --forward-to localhost:3000/api/webhooks/stripe --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,charge.refunded,charge.dispute.created` and use the `whsec_…` it prints.
3. **Payment methods:** Settings → Payment methods. Turn on Cards, Apple Pay, Google Pay and Link. Checkout uses dynamic payment methods, so anything you enable here appears automatically.
4. **Apple Pay:** Stripe-hosted Checkout serves Apple Pay on Stripe's domain, so you don't need to verify your own domain. (You would only need to if you switch to embedded Elements later.)
5. **Receipts:** Settings → Customer emails → turn on "Successful payments" and "Refunds". UNWELCOME also sends its own branded order confirmation through Resend.
6. **Tax (optional):** turn on Stripe Tax, add your registrations, then set `STRIPE_AUTOMATIC_TAX=1`.
7. **Discount codes:** create them in **Admin → Marketing → Discounts**. The app creates a Stripe coupon and a promotion code with the same code, so you never touch the Stripe dashboard for this. Customers can enter codes on the cart page or on Stripe Checkout.

**Test cards:**

| Card number | Result |
|---|---|
| `4242 4242 4242 4242` | Succeeds |
| `4000 0000 0000 9995` | Declined |
| `4000 0025 0000 3155` | Requires 3-D Secure |

Use any future expiry date and any CVC.

## 3. Printify (production and fulfillment)

1. **Create an API shop.** In Printify, go to My Stores → Add new store and choose **"API"** (custom integration). Products created through the API live in this shop. Don't use a Shopify or Etsy shop.
2. **Token:** My Profile → Connections → API tokens → Generate. Scopes needed:
   - `shops.read`
   - `catalog.read`
   - `products.read` and `products.write`
   - `orders.read` and `orders.write`
   - `uploads.read` and `uploads.write`
   - `webhooks.read` and `webhooks.write`
   - `print_providers.read`

   Put the token in `PRINTIFY_API_TOKEN`.
3. **Shop id:** open **Admin → Settings → Integrations → Test connection**. It lists the shops your token can access. Put the API shop's id in `PRINTIFY_SHOP_ID`.
4. **Webhooks:**
   - Set `PRINTIFY_WEBHOOK_SECRET` to any random string (`openssl rand -hex 24`), deploy, then click **Register webhooks** in Admin → Settings.
   - This registers the following topics, pointing at `https://yourdomain.com/api/webhooks/printify`:
     - `order:created`
     - `order:updated`
     - `order:sent-to-production`
     - `order:shipment:created`
     - `order:shipment:delivered`
     - `product:deleted`
   - Printify signs each delivery with `X-Pf-Signature: sha256=<hmac>` using your secret, and the app rejects anything that doesn't verify.
   - Webhooks need a public HTTPS URL. For local dev, use a tunnel (ngrok or cloudflared) or rely on the reconcile cron, which polls open orders.
5. **Billing:** add a payment method in Printify (My Profile → Payments). Printify charges you its production and shipping cost when an order is sent to production.
6. **Sandbox note:** Printify has no separate sandbox. Two safe ways to test end to end:
   - Leave **Auto-submit orders OFF** (the default). Orders are created in Printify as drafts that are "awaiting approval". You can inspect and cancel them there, and nothing is charged until you approve.
   - Use Stripe test mode at the same time. Test-mode orders are created with the label `TEST` and stay on hold, so they never go into production.

**Shipping:** Printify bills shipping for each print-provider group in an order: the highest "first item" rate once, then the "additional item" rate for every other unit. The pricing engine and checkout use this same rule. Printify charges you the cost of the shipping method we request: standard, or express if the customer chose express.

## 4. Resend (transactional email)

1. Create an API key at resend.com and put it in `RESEND_API_KEY`.
2. Verify your sending domain (DNS records), then set `EMAIL_FROM="UNWELCOME <orders@yourdomain.com>"`.
3. Emails sent:
   - order confirmation
   - shipped, with tracking (sent once per shipment)
   - delivered
   - refund issued

   Printify's own customer notifications are turned off (`send_shipping_notification: false`) so customers only see your brand.

Without a key, emails are skipped and a warning is logged. Orders still process normally.

## 5. Analytics and pixels

| Variable | Where to get it |
|---|---|
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | GA4 → Admin → Data streams → Web → Measurement ID (`G-…`) |
| `NEXT_PUBLIC_META_PIXEL_ID` | Meta Events Manager → Data sources → Pixel ID |
| `NEXT_PUBLIC_TIKTOK_PIXEL_ID` | TikTok Ads → Assets → Events → Web events |

The first-party event log in Postgres (behind Admin → Analytics) runs whether or not these are set. The pixels receive `view_item`, `add_to_cart`, `begin_checkout` and `purchase` (with value and currency).

## 6. Claude (optional AI-written product copy)

Set `ANTHROPIC_API_KEY` to turn on "Write copy with AI" in Quick Publish. Without the key, the app uses copy built from templates. AI-written copy is always shown as a draft for you to edit before publishing.
