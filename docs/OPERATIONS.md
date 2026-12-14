# Operations: how an order flows

```
Customer → /api/checkout ──► pending order + Stripe Checkout Session
Stripe ──► checkout.session.completed (signature verified, deduped)
        └► markOrderPaid (conditional update: unpaid→paid, exactly once)
             └► enqueue job create_order
job create_order ──► lock order row ──► Printify POST /orders (external_id = order.id)
        ├─ auto-submit ON  → enqueue send_to_production
        └─ auto-submit OFF → fulfillment_status = awaiting_approval  (Admin → Orders → Approve)
Printify webhooks / reconcile cron ──► status, costs, shipments ──► emails (once per shipment)
```

## Fulfillment statuses

| Status | Meaning | What to do |
|---|---|---|
| `queued` | Paid; a job is waiting to create the Printify order | Nothing. The job runs within seconds, or within 5 minutes via cron |
| `submitting` | The job is running | If it stays here more than 15 minutes, reconcile unsticks it |
| `awaiting_approval` | Exists in Printify but is held: auto-submit is off, or the order was flagged (e.g. domestic rate shipped abroad) | Review it, then click **Approve**, or **Cancel** and refund |
| `submitted` / `in_production` | Printify is producing it | – |
| `partially_shipped` / `shipped` / `delivered` | Tracking received; the customer has been emailed | – |
| `on_hold` | Printify put it on hold, or a dispute was opened | Check Printify and the Stripe dispute |
| `failed` | Retries ran out, or a permanent error (4xx such as a bad address) | Fix the cause (e.g. **Edit address**), then **Retry** |
| `cancelled` | Cancelled before production (usually by a refund) | – |

## Guarantees

- **No double charge or double fulfillment:**
  - Webhook events are deduplicated.
  - The paid transition is conditional.
  - Fulfillment jobs have a partial unique index per `(order, kind)`.
  - Creating the Printify order takes a row lock and checks by `external_id` before creating, which covers a crash after Printify accepted the order.
- **Retries:**
  - 429 and 5xx responses are retried in the HTTP client (honoring `Retry-After`).
  - Failed jobs back off at 1m, 5m, 15m, 1h, 3h, 6h and 12h, then go to the **dead** state and the order shows as `failed` in "Needs attention".
- **Refunds:**
  - Admin refunds go through Stripe with an idempotency key.
  - `charge.refunded` records refunds made from the Stripe dashboard too.
  - A full refund before production cancels the Printify order. After production it is logged as `fulfillment.cancel_too_late` (you still pay Printify).
- **Profit** is recomputed by a database trigger whenever totals, costs, fees or refunds change. It uses estimates until Printify reports actual costs.

## Monitoring

- **Admin → Overview:** a "needs attention" count.
- **Admin → Logs:** `app_logs` (warnings and errors from every server module), webhook events and their processing status, and the job queue.
- **Vercel logs:** the same entries as structured JSON on stdout.
