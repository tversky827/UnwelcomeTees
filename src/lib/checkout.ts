import "server-only";
import type Stripe from "stripe";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { getSettings, shippingConfig } from "@/lib/settings";
import { customerShippingForOrder, estimateProviderShipping, rateFor } from "@/lib/pricing";
import { siteUrl } from "@/lib/env";
import { HttpError } from "@/lib/auth";
import { logger } from "@/lib/logger";
import type { DiscountCode, Product, ProductImage, ProductVariant, ShippingProfile } from "@/lib/types";

export const checkoutSchema = z.object({
  lines: z.array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).min(1).max(30),
  discountCode: z.string().trim().max(40).optional().nullable(),
  sessionId: z.string().max(100).optional().nullable(),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

interface VariantRow extends ProductVariant {
  products: Product & { product_images: ProductImage[]; product_collections: { collection_id: string }[] };
}

export async function validateDiscountCode(code: string, subtotalCents: number): Promise<DiscountCode> {
  const { data } = await createAdminClient().from("discount_codes").select("*").eq("code", code.trim().toUpperCase()).maybeSingle();
  const dc = data as DiscountCode | null;
  const now = Date.now();
  if (!dc || !dc.is_active) throw new HttpError(400, "That code doesn't exist. Nice try.");
  if (dc.starts_at && new Date(dc.starts_at).getTime() > now) throw new HttpError(400, "That code isn't active yet.");
  if (dc.expires_at && new Date(dc.expires_at).getTime() < now) throw new HttpError(400, "That code expired.");
  if (dc.max_redemptions && dc.times_redeemed >= dc.max_redemptions) throw new HttpError(400, "That code has been used up.");
  if (subtotalCents < dc.min_subtotal_cents) {
    throw new HttpError(400, `Spend at least $${(dc.min_subtotal_cents / 100).toFixed(2)} to use this code.`);
  }
  if (!dc.stripe_promotion_code_id) throw new HttpError(400, "That code isn't set up for checkout yet.");
  return dc;
}

export function discountAmount(dc: DiscountCode, subtotalCents: number): number {
  return dc.kind === "percent" ? Math.round((subtotalCents * dc.value) / 100) : Math.min(dc.value, subtotalCents);
}

/**
 * Prices the cart server-side (never trusting client prices), creates a
 * pending order snapshot and a Stripe Checkout Session. Fulfillment only starts
 * from the verified `checkout.session.completed` webhook.
 */
export async function createCheckout(
  input: CheckoutInput,
  ctx: { userId: string | null; email: string | null; referralCode: string | null; attribution: Record<string, string> },
): Promise<{ url: string; orderId: string }> {
  const db = createAdminClient();
  const settings = await getSettings();

  // Merge duplicate lines
  const qty = new Map<string, number>();
  for (const l of input.lines) qty.set(l.variantId, Math.min((qty.get(l.variantId) ?? 0) + l.quantity, 20));

  const { data, error } = await db
    .from("product_variants")
    .select("*, products!inner(*, product_images(*), product_collections(collection_id))")
    .in("id", [...qty.keys()]);
  if (error) throw new Error(error.message);
  const variants = (data ?? []) as VariantRow[];

  const missing = [...qty.keys()].filter((id) => !variants.find((v) => v.id === id));
  const unavailable = variants.filter((v) => !v.is_enabled || !v.is_available || v.products.status !== "active");
  if (missing.length || unavailable.length) {
    throw new HttpError(409, "Some items in your cart are no longer available.", {
      variantIds: [...missing, ...unavailable.map((v) => v.id)],
    });
  }

  const lines = variants.map((v) => {
    const quantity = qty.get(v.id)!;
    const images = [...(v.products.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
    const image =
      images.find((i) => i.provider_variant_ids?.map(Number).includes(Number(v.provider_variant_id)) && i.is_default) ??
      images.find((i) => i.provider_variant_ids?.map(Number).includes(Number(v.provider_variant_id))) ??
      images[0];
    return { v, quantity, image: image?.src ?? null };
  });

  const subtotal = lines.reduce((s, l) => s + l.v.price_cents * l.quantity, 0);
  const productionCost = lines.reduce((s, l) => s + l.v.cost_cents * l.quantity, 0);

  // Discount
  let discount: DiscountCode | null = null;
  if (input.discountCode) discount = await validateDiscountCode(input.discountCode, subtotal);
  const discountCents = discount ? discountAmount(discount, subtotal) : 0;

  // Shipping zones: one rate for domestic (US), one for international if enabled.
  const shippable = lines.map((l) => ({
    quantity: l.quantity,
    groupKey: `${l.v.products.provider}:${l.v.products.print_provider_id}`,
    shippingProfile: (l.v.products.shipping_profile ?? {}) as ShippingProfile,
    unitPriceCents: l.v.price_cents,
  }));
  const countries = settings.shipping_countries.length ? settings.shipping_countries : ["US"];
  const zones: { zone: "domestic" | "international"; label: string; providerCost: number; countries: string[] }[] = [];

  const domesticCost = estimateProviderShipping(shippable, "US");
  if (countries.includes("US") && domesticCost !== null) {
    zones.push({ zone: "domestic", label: "Standard shipping (US)", providerCost: domesticCost, countries: ["US"] });
  }
  const intl = countries.filter((c) => c !== "US" && shippable.every((s) => rateFor(s.shippingProfile, c)));
  if (intl.length) {
    // Charge the highest rate among enabled international countries (conservative).
    const costs = intl.map((c) => estimateProviderShipping(shippable, c) ?? 0);
    zones.push({ zone: "international", label: "International shipping", providerCost: Math.max(...costs), countries: intl });
  }
  if (!zones.length) {
    // Products without a synced shipping profile: fall back to a safe flat estimate.
    zones.push({ zone: "domestic", label: "Standard shipping (US)", providerCost: 799, countries: ["US"] });
  }
  const shipCfg = shippingConfig(settings);
  const merchandiseAfterDiscount = subtotal - discountCents;
  const primary = zones[0];

  // Snapshot the order before redirecting to Stripe.
  const { data: order, error: orderErr } = await db
    .from("orders")
    .insert({
      user_id: ctx.userId,
      email: ctx.email,
      currency: settings.currency,
      subtotal_cents: subtotal,
      discount_cents: discountCents,
      shipping_cents: customerShippingForOrder(primary.providerCost, merchandiseAfterDiscount, shipCfg),
      total_cents: subtotal - discountCents + customerShippingForOrder(primary.providerCost, merchandiseAfterDiscount, shipCfg),
      estimated_production_cents: productionCost,
      estimated_shipping_cost_cents: primary.providerCost,
      discount_code: discount?.code ?? null,
      referral_code: ctx.referralCode,
      attribution: { ...ctx.attribution, ...(input.sessionId ? { session_id: input.sessionId } : {}) },
      provider: lines[0].v.products.provider,
    })
    .select("id, order_number")
    .single();
  if (orderErr || !order) throw new Error(`Could not create order: ${orderErr?.message}`);

  const { error: itemsErr } = await db.from("order_items").insert(
    lines.map((l) => ({
      order_id: order.id,
      product_id: l.v.product_id,
      variant_id: l.v.id,
      design_id: l.v.products.design_id,
      collection_id: l.v.products.product_collections?.[0]?.collection_id ?? null,
      provider_product_id: l.v.products.provider_product_id,
      provider_variant_id: l.v.provider_variant_id,
      title: l.v.products.title,
      variant_title: l.v.title,
      image_url: l.image,
      quantity: l.quantity,
      unit_price_cents: l.v.price_cents,
      unit_cost_cents: l.v.cost_cents,
      total_cents: l.v.price_cents * l.quantity,
    })),
  );
  if (itemsErr) throw new Error(`Could not save order items: ${itemsErr.message}`);

  const allowedCountries = [...new Set(zones.flatMap((z) => z.countries))] as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[];
  const stripe = getStripe();
  const params: Stripe.Checkout.SessionCreateParams = {
      mode: "payment",
      client_reference_id: order.id,
      metadata: { order_id: order.id, order_number: String(order.order_number) },
      payment_intent_data: { metadata: { order_id: order.id, order_number: String(order.order_number) } },
      customer_email: ctx.email ?? undefined,
      customer_creation: "if_required",
      line_items: lines.map((l) => ({
        quantity: l.quantity,
        price_data: {
          currency: settings.currency,
          unit_amount: l.v.price_cents,
          product_data: {
            name: l.v.products.title,
            description: l.v.title,
            images: l.image ? [l.image] : undefined,
            metadata: { product_id: l.v.product_id, variant_id: l.v.id },
          },
        },
      })),
      ...(discount?.stripe_promotion_code_id
        ? { discounts: [{ promotion_code: discount.stripe_promotion_code_id }] }
        : { allow_promotion_codes: true }),
      shipping_address_collection: { allowed_countries: allowedCountries },
      shipping_options: zones.map((z) => ({
        shipping_rate_data: {
          type: "fixed_amount" as const,
          display_name: z.label,
          fixed_amount: { amount: customerShippingForOrder(z.providerCost, merchandiseAfterDiscount, shipCfg), currency: settings.currency },
          delivery_estimate: z.zone === "domestic"
            ? { minimum: { unit: "business_day" as const, value: 4 }, maximum: { unit: "business_day" as const, value: 9 } }
            : { minimum: { unit: "business_day" as const, value: 8 }, maximum: { unit: "business_day" as const, value: 20 } },
          metadata: { zone: z.zone, provider_cost: String(z.providerCost) },
        },
      })),
      phone_number_collection: { enabled: true },
      // Unticked "email me about new drops" box; opt-ins join the newsletter (see markOrderPaid).
      consent_collection: { promotions: "auto" },
      automatic_tax: { enabled: process.env.STRIPE_AUTOMATIC_TAX === "true" },
      success_url: siteUrl("/checkout/success?session_id={CHECKOUT_SESSION_ID}"),
      cancel_url: siteUrl("/cart?cancelled=1"),
  };
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create(params, { idempotencyKey: `checkout-${order.id}` });
  } catch (e) {
    // The marketing checkbox must never block a sale: if Stripe refuses it for this
    // account, retry without it.
    const err = e as { type?: string; param?: string; message?: string };
    if (err.type !== "StripeInvalidRequestError" || !`${err.param ?? ""} ${err.message ?? ""}`.includes("consent_collection")) throw e;
    await logger.warn("checkout", "Stripe refused consent_collection; checkout created without the marketing checkbox", { error: err.message });
    delete params.consent_collection;
    session = await stripe.checkout.sessions.create(params, { idempotencyKey: `checkout-${order.id}-noconsent` });
  }

  await db.from("orders").update({ stripe_checkout_session_id: session.id }).eq("id", order.id);
  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  return { url: session.url, orderId: order.id };
}
