import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PricingRule, StoreSettings } from "@/lib/types";
import type { FeeConfig, ShippingConfig } from "@/lib/pricing";

export const DEFAULT_SETTINGS: StoreSettings = {
  id: 1,
  store_name: "UNWELCOME",
  support_email: null,
  currency: "usd",
  stripe_fee_percent: 2.9,
  stripe_fee_fixed_cents: 30,
  shipping_mode: "customer_pays",
  flat_shipping_cents: 0,
  free_shipping_threshold_cents: 7500,
  shipping_countries: ["US"],
  auto_submit_orders: false,
  default_discount_buffer_percent: 0,
  announcement: "Not for everyone. Thankfully.",
  instagram_url: null,
  tiktok_url: null,
  x_url: null,
  reddit_url: null,
  updated_at: new Date(0).toISOString(),
};

export async function getSettings(): Promise<StoreSettings> {
  const { data, error } = await createAdminClient().from("store_settings").select("*").eq("id", 1).maybeSingle();
  if (error || !data) return DEFAULT_SETTINGS;
  return { ...data, stripe_fee_percent: Number(data.stripe_fee_percent), default_discount_buffer_percent: Number(data.default_discount_buffer_percent) } as StoreSettings;
}

export async function getPricingRules(): Promise<PricingRule[]> {
  const { data } = await createAdminClient().from("pricing_rules").select("*").order("sort_order");
  return (data ?? []) as PricingRule[];
}

export function feeConfig(s: StoreSettings): FeeConfig {
  return { feePercent: Number(s.stripe_fee_percent), feeFixedCents: s.stripe_fee_fixed_cents };
}

export function shippingConfig(s: StoreSettings): ShippingConfig {
  return {
    shippingMode: s.shipping_mode,
    flatShippingCents: s.flat_shipping_cents,
    freeShippingThresholdCents: s.free_shipping_threshold_cents,
  };
}
