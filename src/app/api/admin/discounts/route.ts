import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { getSettings } from "@/lib/settings";

const schema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/, "3-40 letters, numbers, - or _"),
  description: z.string().max(200).optional().nullable(),
  kind: z.enum(["percent", "fixed"]),
  value: z.number().int().positive(),
  min_subtotal_cents: z.number().int().min(0).default(0),
  max_redemptions: z.number().int().positive().optional().nullable(),
  starts_at: z.string().datetime().optional().nullable(),
  expires_at: z.string().datetime().optional().nullable(),
});

export const GET = route("admin.discounts.list", async () => {
  await assertAdmin();
  const { data } = await createAdminClient().from("discount_codes").select("*").order("created_at", { ascending: false });
  return { discounts: data ?? [] };
});

/**
 * Creates the code locally AND as a Stripe coupon + promotion code, so it can
 * be applied from our cart or typed into Stripe Checkout.
 */
export const POST = route("admin.discounts.create", async (req) => {
  await assertAdmin();
  const input = schema.parse(await req.json());
  if (input.kind === "percent" && input.value > 100) throw new HttpError(400, "Percent must be 1-100");
  const settings = await getSettings();
  const stripe = getStripe();
  const coupon = await stripe.coupons.create({
    name: input.code,
    duration: "once",
    ...(input.kind === "percent" ? { percent_off: input.value } : { amount_off: input.value, currency: settings.currency }),
    metadata: { source: "unwelcome-admin" },
  });
  const promo = await stripe.promotionCodes.create({
    promotion: { type: "coupon", coupon: coupon.id },
    code: input.code,
    max_redemptions: input.max_redemptions ?? undefined,
    expires_at: input.expires_at ? Math.floor(new Date(input.expires_at).getTime() / 1000) : undefined,
    restrictions: input.min_subtotal_cents
      ? { minimum_amount: input.min_subtotal_cents, minimum_amount_currency: settings.currency }
      : undefined,
  });
  const { data, error } = await createAdminClient()
    .from("discount_codes")
    .insert({ ...input, stripe_coupon_id: coupon.id, stripe_promotion_code_id: promo.id })
    .select()
    .single();
  if (error) {
    await stripe.promotionCodes.update(promo.id, { active: false }).catch(() => undefined);
    throw new HttpError(error.code === "23505" ? 409 : 400, error.code === "23505" ? "Code already exists" : error.message);
  }
  return { discount: data };
});
