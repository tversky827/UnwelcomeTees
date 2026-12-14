import "server-only";
import type { FulfillmentProvider } from "./types";
import { PrintifyProvider } from "./printify/provider";

/**
 * Provider registry. Products and orders store the provider name, so several
 * providers can coexist (e.g. hats from Printful, tees from Printify).
 */
const instances = new Map<string, FulfillmentProvider>();

export function getProvider(name = "printify"): FulfillmentProvider {
  const existing = instances.get(name);
  if (existing) return existing;
  let provider: FulfillmentProvider;
  switch (name) {
    case "printify":
      provider = new PrintifyProvider({
        token: process.env.PRINTIFY_API_TOKEN,
        shopId: process.env.PRINTIFY_SHOP_ID,
        webhookSecret: process.env.PRINTIFY_WEBHOOK_SECRET,
        baseUrl: process.env.PRINTIFY_API_BASE,
      });
      break;
    // case "printful": provider = new PrintfulProvider({...}); break;
    default:
      throw new Error(`Unknown fulfillment provider: ${name}`);
  }
  instances.set(name, provider);
  return provider;
}

export function getPrintify(): PrintifyProvider {
  return getProvider("printify") as PrintifyProvider;
}

export * from "./types";
