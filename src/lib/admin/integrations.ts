import "server-only";

export function integrationFlags() {
  return {
    supabase: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    stripe: Boolean(process.env.STRIPE_SECRET_KEY),
    stripeWebhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
    stripeMode: process.env.STRIPE_SECRET_KEY?.startsWith("sk_live") ? ("live" as const) : ("test" as const),
    printify: Boolean(process.env.PRINTIFY_API_TOKEN && process.env.PRINTIFY_SHOP_ID),
    printifyWebhook: Boolean(process.env.PRINTIFY_WEBHOOK_SECRET),
    email: Boolean(process.env.RESEND_API_KEY),
    ai: Boolean(process.env.ANTHROPIC_API_KEY),
    cron: Boolean(process.env.CRON_SECRET),
    ga: Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID),
    metaPixel: Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID),
    tiktokPixel: Boolean(process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID),
  };
}

export const SETUP_STEPS = [
  { key: "stripe", label: "Stripe secret key (STRIPE_SECRET_KEY)", required: true },
  { key: "stripeWebhook", label: "Stripe webhook secret (STRIPE_WEBHOOK_SECRET)", required: true },
  { key: "printify", label: "Printify token + shop id (PRINTIFY_API_TOKEN, PRINTIFY_SHOP_ID)", required: true },
  { key: "printifyWebhook", label: "Printify webhook secret (PRINTIFY_WEBHOOK_SECRET)", required: true },
  { key: "cron", label: "Cron secret for retries & reconciliation (CRON_SECRET)", required: true },
  { key: "email", label: "Resend API key for order/shipping emails (RESEND_API_KEY)", required: false },
  { key: "ga", label: "Google Analytics (NEXT_PUBLIC_GA_MEASUREMENT_ID)", required: false },
  { key: "metaPixel", label: "Meta Pixel (NEXT_PUBLIC_META_PIXEL_ID)", required: false },
  { key: "ai", label: "AI product copy (ANTHROPIC_API_KEY)", required: false },
] as const;
