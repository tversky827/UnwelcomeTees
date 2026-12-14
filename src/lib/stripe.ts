import "server-only";
import Stripe from "stripe";
import { requireEnv } from "@/lib/env";

let stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (stripe) return stripe;
  // STRIPE_API_BASE is a test hook (local end-to-end suite points it at a fake
  // Stripe server). Leave it unset in every real environment.
  const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
  stripe = new Stripe(requireEnv("STRIPE_SECRET_KEY"), {
    appInfo: { name: "UNWELCOME", version: "1.0.0" },
    maxNetworkRetries: 2,
    ...(base ? { host: base.hostname, port: Number(base.port || 80), protocol: base.protocol.replace(":", "") as "http" | "https" } : {}),
  });
  return stripe;
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}
