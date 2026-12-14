import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPricingRules, getSettings } from "@/lib/settings";
import { revalidateStorefront } from "@/lib/revalidate";

const settingsSchema = z.object({
  store_name: z.string().max(80),
  support_email: z.string().email().nullable().or(z.literal("").transform(() => null)),
  stripe_fee_percent: z.number().min(0).max(20),
  stripe_fee_fixed_cents: z.number().int().min(0).max(500),
  shipping_mode: z.enum(["customer_pays", "free", "flat", "free_over_threshold"]),
  flat_shipping_cents: z.number().int().min(0),
  free_shipping_threshold_cents: z.number().int().min(0),
  shipping_countries: z.array(z.string().length(2).toUpperCase()).min(1).max(60),
  auto_submit_orders: z.boolean(),
  default_discount_buffer_percent: z.number().min(0).max(50),
  announcement: z.string().max(200).nullable(),
  instagram_url: z.string().url().nullable().or(z.literal("").transform(() => null)),
  tiktok_url: z.string().url().nullable().or(z.literal("").transform(() => null)),
  x_url: z.string().url().nullable().or(z.literal("").transform(() => null)),
  reddit_url: z.string().url().nullable().or(z.literal("").transform(() => null)),
}).partial();

const ruleSchema = z.object({
  id: z.string().uuid().optional(),
  product_type: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  target_profit_cents: z.number().int().min(0),
  min_price_cents: z.number().int().min(0),
  rounding: z.enum(["99", "00", "50", "none"]),
  sort_order: z.number().int().default(0),
});

export const GET = route("admin.settings.get", async () => {
  await assertAdmin();
  const [settings, rules] = await Promise.all([getSettings(), getPricingRules()]);
  return {
    settings,
    rules,
    integrations: {
      stripe: Boolean(process.env.STRIPE_SECRET_KEY),
      stripeWebhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      stripeMode: process.env.STRIPE_SECRET_KEY?.startsWith("sk_live") ? "live" : "test",
      printify: Boolean(process.env.PRINTIFY_API_TOKEN && process.env.PRINTIFY_SHOP_ID),
      printifyWebhook: Boolean(process.env.PRINTIFY_WEBHOOK_SECRET),
      email: Boolean(process.env.RESEND_API_KEY),
      ai: Boolean(process.env.ANTHROPIC_API_KEY),
      cron: Boolean(process.env.CRON_SECRET),
      ga: Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID),
      metaPixel: Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID),
      tiktokPixel: Boolean(process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID),
    },
  };
});

export const PATCH = route("admin.settings.update", async (req) => {
  await assertAdmin();
  const body = await req.json();
  const db = createAdminClient();
  if (body.settings) {
    const patch = settingsSchema.parse(body.settings);
    const { error } = await db.from("store_settings").update(patch).eq("id", 1);
    if (error) throw new Error(error.message);
  }
  if (body.rules) {
    const rules = z.array(ruleSchema).parse(body.rules);
    for (const r of rules) {
      const { error } = await db.from("pricing_rules").upsert(r, { onConflict: "product_type" });
      if (error) throw new Error(error.message);
    }
  }
  if (body.deleteRuleIds) {
    const ids = z.array(z.string().uuid()).parse(body.deleteRuleIds);
    if (ids.length) await db.from("pricing_rules").delete().in("id", ids);
  }
  revalidateStorefront();
  const [settings, rules] = await Promise.all([getSettings(), getPricingRules()]);
  return { settings, rules };
});
