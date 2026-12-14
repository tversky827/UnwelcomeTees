import "server-only";
import Stripe from "stripe";
import { requireEnv } from "@/lib/env";

let stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (stripe) return stripe;
  stripe = new Stripe(requireEnv("STRIPE_SECRET_KEY"), {
    appInfo: { name: "UNWELCOME", version: "1.0.0" },
    maxNetworkRetries: 2,
  });
  return stripe;
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}
