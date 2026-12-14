# Deployment (Vercel)

## First deploy

1. Push the repo to GitHub, then go to vercel.com → **Add New Project** → import it. Vercel detects Next.js automatically.
2. Add every variable from `.env.example` under **Settings → Environment Variables**, for Production and Preview.
   - Set `NEXT_PUBLIC_SITE_URL` to the production domain (for example `https://unwelcome.shop`).
   - Previews can use the same Stripe test keys. Use a separate Supabase project for previews if you want isolated data.
3. Deploy, then finish the provider setup that needs a public URL:
   - **Stripe webhook** → `https://<domain>/api/webhooks/stripe` (see INTEGRATIONS.md §2)
   - **Admin → Settings → Register Printify webhooks**
   - **Supabase Auth redirect URL** → `https://<domain>/auth/callback`
4. **Domain:** go to Vercel → Settings → Domains, add it, then update `NEXT_PUBLIC_SITE_URL` and redeploy.

## Crons

`vercel.json` defines two crons. Vercel adds the `Authorization: Bearer $CRON_SECRET` header automatically when `CRON_SECRET` is set.

| Path | Schedule | What it does |
|---|---|---|
| `/api/cron/fulfillment` | every 5 min | Runs due fulfillment jobs: create the Printify order, send it to production, sync, cancel. Retries use backoff of 1m, 5m, 15m, 1h, 3h, 6h and 12h, then the job goes to the dead-letter state |
| `/api/cron/reconcile` | every 30 min | Re-checks unpaid Stripe sessions, polls Printify for open orders (catches missed webhooks), unsticks stalled jobs, and prunes logs older than 90 days |

Plan limits:

- **Hobby** runs crons at most once a day. On Hobby, change the schedules to daily and rely on webhooks. Every webhook already triggers immediate processing through `after()`, so crons are only the safety net.
- **Pro** supports the schedules above as written.

You can also trigger the job runner manually from **Admin → Logs → Run jobs now**.

## Function settings

- Webhooks: `maxDuration = 60`. Crons: `maxDuration = 300`.
- Region: put functions next to the database (Vercel → Settings → Functions → Region, for example `iad1` for Supabase `us-east-1`).

## Go-live checklist

- [ ] Stripe **live** keys plus a **live** webhook endpoint (live has its own signing secret)
- [ ] Stripe business details, statement descriptor, Customer emails → receipts on
- [ ] Printify payment method on file, and test orders cancelled
- [ ] **Admin → Settings:**
  - [ ] Shipping mode and countries reviewed
  - [ ] Auto-submit decided: off means every order waits for approval in Admin → Orders; on means orders go straight to production
  - [ ] Pricing rules reviewed
- [ ] Resend domain verified, and `EMAIL_FROM` uses that domain
- [ ] Supabase: custom SMTP for auth emails, Point-in-Time Recovery or daily backups on, and the `ADMIN_EMAILS` list set to the right people
- [ ] Policy pages (`/policies/*`) reviewed by you or your counsel
- [ ] Pixels and GA IDs set; GA4 conversion = `purchase`
- [ ] Place one real order with a live card, then refund it from Admin → Orders. Before production starts, the refund also cancels the Printify order.

## Rollback and monitoring

- **Rollback:** Vercel → Deployments → choose the previous deployment → **Promote**. Migrations only add things, so going back to the previous app build is safe.
- **Errors:** warnings and errors are written to stdout (Vercel logs) as JSON, and to the `app_logs` table, which you can see in **Admin → Logs**.
- **Fulfillment health:** the Admin overview shows how many orders need attention: failed, held, or stuck in `submitting`.
