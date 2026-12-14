import "server-only";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import { siteUrl } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import type { Order, OrderItem, Shipment } from "@/lib/types";

/**
 * Transactional email via Resend's HTTP API (no SDK needed).
 * Stripe sends payment receipts itself (enable "Successful payments" emails in
 * the Stripe dashboard); we send order confirmation + shipping notifications.
 * Without RESEND_API_KEY emails are logged and skipped — never fatal.
 */
export async function sendEmail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    await logger.info("email", "RESEND_API_KEY missing; email skipped", { to, subject });
    return false;
  }
  // Customer replies go to the support inbox (Admin → Settings → Support email),
  // since the sending address doesn't receive mail.
  const replyTo = process.env.EMAIL_REPLY_TO || (await getSettings().catch(() => null))?.support_email || undefined;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || "UNWELCOME <orders@unwelcome.shop>", to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      await logger.warn("email", `Resend error ${res.status}`, { to, subject, body: (await res.text()).slice(0, 500) });
      return false;
    }
    return true;
  } catch (err) {
    await logger.warn("email", "Email send failed", { to, subject, err });
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#0b0b0b;font-family:Helvetica,Arial,sans-serif;color:#f4f1ea">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#141414;border:1px solid #2a2a2a">
<tr><td style="padding:28px 32px;border-bottom:1px solid #2a2a2a;font-weight:900;letter-spacing:6px;font-size:22px">UNWELCOME</td></tr>
<tr><td style="padding:32px"><h1 style="margin:0 0 16px;font-size:26px;text-transform:uppercase;letter-spacing:1px">${esc(title)}</h1>${body}</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid #2a2a2a;font-size:12px;color:#8a8a8a">Not for everyone. Thankfully.<br/>Questions? Just reply to this email.</td></tr>
</table></td></tr></table></body></html>`;
}

function itemsTable(items: OrderItem[], currency: string) {
  return `<table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:14px">${items
    .map(
      (i) => `<tr><td style="padding:8px 0;border-bottom:1px solid #2a2a2a">${esc(i.title)}<br/><span style="color:#8a8a8a">${esc(i.variant_title ?? "")} × ${i.quantity}</span></td>
<td align="right" style="padding:8px 0;border-bottom:1px solid #2a2a2a">${formatMoney(i.unit_price_cents * i.quantity, currency)}</td></tr>`,
    )
    .join("")}</table>`;
}

export async function sendOrderConfirmation(order: Order, items: OrderItem[]) {
  if (!order.email) return false;
  const url = siteUrl(`/account/orders/${order.id}`);
  const html = layout(
    `Order #${order.order_number} confirmed`,
    `<p style="line-height:1.6;color:#cfcac0">Bold choice. We've received your order and it's headed to production. We'll email tracking the moment it ships.</p>
${itemsTable(items, order.currency)}
<p style="font-size:14px;color:#cfcac0">Subtotal ${formatMoney(order.subtotal_cents, order.currency)}${order.discount_cents ? ` · Discount −${formatMoney(order.discount_cents, order.currency)}` : ""} · Shipping ${formatMoney(order.shipping_cents, order.currency)}${order.tax_cents ? ` · Tax ${formatMoney(order.tax_cents, order.currency)}` : ""}<br/><strong style="color:#f4f1ea">Total ${formatMoney(order.total_cents, order.currency)}</strong></p>
<p><a href="${url}" style="display:inline-block;background:#f4f1ea;color:#0b0b0b;padding:12px 20px;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px">View order</a></p>`,
  );
  const text = `Order #${order.order_number} confirmed. Total ${formatMoney(order.total_cents, order.currency)}. Track it at ${url}`;
  return sendEmail(order.email, `Order #${order.order_number} confirmed — UNWELCOME`, html, text);
}

export async function sendShippingNotification(order: Order, shipment: Shipment) {
  if (!order.email) return false;
  const track = shipment.tracking_url ?? siteUrl(`/account/orders/${order.id}`);
  const html = layout(
    `It's on the way`,
    `<p style="line-height:1.6;color:#cfcac0">Order #${order.order_number} has shipped${shipment.carrier ? ` via ${esc(shipment.carrier.toUpperCase())}` : ""}. Brace yourself.</p>
<p style="font-size:14px">Tracking number: <strong>${esc(shipment.tracking_number)}</strong></p>
<p><a href="${track}" style="display:inline-block;background:#f4f1ea;color:#0b0b0b;padding:12px 20px;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px">Track package</a></p>`,
  );
  return sendEmail(order.email, `Order #${order.order_number} has shipped`, html, `Order #${order.order_number} shipped. Tracking ${shipment.tracking_number}: ${track}`);
}

export async function sendDeliveredNotification(order: Order) {
  if (!order.email) return false;
  const html = layout(
    `Delivered`,
    `<p style="line-height:1.6;color:#cfcac0">Order #${order.order_number} was delivered. Wear it somewhere inappropriate — then tell us about it.</p>
<p><a href="${siteUrl(`/account/orders/${order.id}`)}" style="color:#f4f1ea">Leave a review</a></p>`,
  );
  return sendEmail(order.email, `Order #${order.order_number} delivered`, html, `Order #${order.order_number} was delivered.`);
}

export async function sendRefundNotification(order: Order, amountCents: number) {
  if (!order.email) return false;
  const html = layout(
    `Refund issued`,
    `<p style="line-height:1.6;color:#cfcac0">We've refunded ${formatMoney(amountCents, order.currency)} for order #${order.order_number}. It can take 5–10 business days to appear on your statement.</p>`,
  );
  return sendEmail(order.email, `Refund for order #${order.order_number}`, html, `Refunded ${formatMoney(amountCents, order.currency)} for order #${order.order_number}.`);
}
