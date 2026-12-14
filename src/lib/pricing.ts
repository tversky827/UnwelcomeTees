/**
 * Pricing & profit engine. Pure functions — no I/O — so they're shared by the
 * admin (pre-publish estimates), checkout (shipping) and tests.
 *
 * Money is always integer cents.
 */
import type { ShippingMode, ShippingProfile, ShippingRate } from "@/lib/types";

export type Rounding = "99" | "00" | "50" | "none";

export interface FeeConfig {
  feePercent: number;      // e.g. 2.9
  feeFixedCents: number;   // e.g. 30
}

export interface ShippingConfig {
  shippingMode: ShippingMode;
  flatShippingCents: number;
  freeShippingThresholdCents: number;
}

export interface PriceTargetInput extends FeeConfig, ShippingConfig {
  costCents: number;                // provider production cost
  shippingCostCents: number;        // provider shipping cost (first item, domestic)
  targetProfitCents: number;        // desired net profit per single-item order
  minPriceCents?: number;
  rounding?: Rounding;
  /** Price so the target still holds if the customer uses a discount of this % */
  discountBufferPercent?: number;
}

export function processingFee(chargedCents: number, fee: FeeConfig): number {
  if (chargedCents <= 0) return 0;
  return Math.round((chargedCents * fee.feePercent) / 100) + fee.feeFixedCents;
}

/** What the customer pays for shipping on a single-item order at this price. */
export function customerShippingFor(priceCents: number, shippingCostCents: number, cfg: ShippingConfig): number {
  switch (cfg.shippingMode) {
    case "customer_pays":
      return shippingCostCents;
    case "free":
      return 0;
    case "flat":
      return cfg.flatShippingCents;
    case "free_over_threshold":
      return priceCents >= cfg.freeShippingThresholdCents ? 0 : shippingCostCents;
  }
}

export function roundPrice(cents: number, rounding: Rounding = "99"): number {
  const c = Math.ceil(cents);
  switch (rounding) {
    case "99": {
      // next price ending in .99 that is >= c
      const r = Math.ceil((c + 1) / 100) * 100 - 1;
      return r;
    }
    case "00":
      return Math.ceil(c / 100) * 100;
    case "50":
      return Math.ceil(c / 50) * 50;
    default:
      return c;
  }
}

/** Solve for the retail price that yields the target net profit. */
export function calculateRetailPrice(input: PriceTargetInput): number {
  const f = input.feePercent / 100;
  const d = Math.min(Math.max((input.discountBufferPercent ?? 0) / 100, 0), 0.9);

  const solve = (customerShipping: number) => {
    const requiredRevenue =
      (input.targetProfitCents + input.feeFixedCents + input.costCents + input.shippingCostCents) / (1 - f);
    return (requiredRevenue - customerShipping) / (1 - d);
  };

  let price = solve(customerShippingFor(0, input.shippingCostCents, input));
  if (input.shippingMode === "free_over_threshold" && price >= input.freeShippingThresholdCents) {
    price = solve(0);
  }
  price = roundPrice(price, input.rounding ?? "99");
  if (input.minPriceCents && price < input.minPriceCents) price = roundPrice(input.minPriceCents, input.rounding ?? "none");
  return Math.max(price, 0);
}

export interface ProfitBreakdown {
  retailCents: number;
  discountCents: number;
  customerShippingCents: number;
  customerPaysCents: number;
  productionCostCents: number;
  shippingCostCents: number;
  /** >0 when the business pays part of shipping; <0 when shipping is a profit centre */
  shippingSubsidyCents: number;
  shippingPaidBy: "customer" | "business" | "split";
  processingFeeCents: number;
  grossProfitCents: number;   // retail - discount - production
  netProfitCents: number;     // after shipping, subsidy and fees
  marginPercent: number;      // net / customer pays
}

export function profitBreakdown(
  priceCents: number,
  input: Omit<PriceTargetInput, "targetProfitCents" | "rounding" | "minPriceCents">,
  opts: { discountPercent?: number; discountCents?: number } = {},
): ProfitBreakdown {
  const discount = Math.min(
    priceCents,
    opts.discountCents ?? Math.round((priceCents * (opts.discountPercent ?? 0)) / 100),
  );
  const customerShipping = customerShippingFor(priceCents - discount, input.shippingCostCents, input);
  const customerPays = priceCents - discount + customerShipping;
  const fee = processingFee(customerPays, input);
  const subsidy = input.shippingCostCents - customerShipping;
  const gross = priceCents - discount - input.costCents;
  const net = customerPays - fee - input.costCents - input.shippingCostCents;
  return {
    retailCents: priceCents,
    discountCents: discount,
    customerShippingCents: customerShipping,
    customerPaysCents: customerPays,
    productionCostCents: input.costCents,
    shippingCostCents: input.shippingCostCents,
    shippingSubsidyCents: subsidy,
    shippingPaidBy: customerShipping >= input.shippingCostCents ? "customer" : customerShipping === 0 ? "business" : "split",
    processingFeeCents: fee,
    grossProfitCents: gross,
    netProfitCents: net,
    marginPercent: customerPays > 0 ? (net / customerPays) * 100 : 0,
  };
}

// --------------------------------------------------------------------------
// Order-level shipping
// --------------------------------------------------------------------------

export interface ShippableLine {
  quantity: number;
  /** Items from the same print provider ship together. */
  groupKey: string;
  shippingProfile: ShippingProfile;
  unitPriceCents: number;
}

export function rateFor(profile: ShippingProfile, country: string): ShippingRate | null {
  return profile[country] ?? profile.REST_OF_THE_WORLD ?? null;
}

/**
 * Provider shipping cost estimate, mirroring Printify's model: per print
 * provider, the most expensive "first item" rate once, then the
 * "additional item" rate for every other unit.
 */
export function estimateProviderShipping(lines: ShippableLine[], country = "US"): number | null {
  const groups = new Map<string, { first: number; additional: number; units: number }[]>();
  for (const line of lines) {
    const rate = rateFor(line.shippingProfile, country);
    if (!rate) return null; // destination not supported by this product
    const arr = groups.get(line.groupKey) ?? [];
    arr.push({ first: rate.first_item, additional: rate.additional_item, units: line.quantity });
    groups.set(line.groupKey, arr);
  }
  let total = 0;
  for (const items of groups.values()) {
    const maxFirst = Math.max(...items.map((i) => i.first));
    let firstUsed = false;
    for (const i of items.sort((a, b) => b.first - a.first)) {
      for (let u = 0; u < i.units; u++) {
        if (!firstUsed && i.first === maxFirst) {
          total += i.first;
          firstUsed = true;
        } else {
          total += i.additional;
        }
      }
    }
  }
  return total;
}

export function customerShippingForOrder(
  providerShippingCents: number,
  merchandiseCents: number,
  cfg: ShippingConfig,
): number {
  switch (cfg.shippingMode) {
    case "customer_pays":
      return providerShippingCents;
    case "free":
      return 0;
    case "flat":
      return cfg.flatShippingCents;
    case "free_over_threshold":
      return merchandiseCents >= cfg.freeShippingThresholdCents ? 0 : providerShippingCents;
  }
}

/** Split an order-level discount across lines proportionally (largest-remainder). */
export function allocateDiscount(lineTotals: number[], discountCents: number): number[] {
  const sum = lineTotals.reduce((a, b) => a + b, 0);
  if (sum <= 0 || discountCents <= 0) return lineTotals.map(() => 0);
  const d = Math.min(discountCents, sum);
  const raw = lineTotals.map((t) => (t / sum) * d);
  const floored = raw.map(Math.floor);
  let remainder = d - floored.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (remainder <= 0) break;
    floored[i]++;
    remainder--;
  }
  return floored;
}

// --------------------------------------------------------------------------
// Product type inference for pricing rules
// --------------------------------------------------------------------------
export const PRODUCT_TYPES = [
  { value: "tshirt", label: "T-Shirt" },
  { value: "premium_tshirt", label: "Premium T-Shirt" },
  { value: "long_sleeve", label: "Long Sleeve" },
  { value: "sweatshirt", label: "Sweatshirt" },
  { value: "hoodie", label: "Hoodie" },
  { value: "hat", label: "Hat" },
  { value: "accessory", label: "Accessory" },
  { value: "other", label: "Other" },
] as const;

export function inferProductType(title: string, brand = ""): string {
  const t = `${title} ${brand}`.toLowerCase();
  if (/hood/.test(t)) return "hoodie";
  if (/crewneck|sweatshirt|crew neck/.test(t)) return "sweatshirt";
  if (/long[\s-]?sleeve/.test(t)) return "long_sleeve";
  if (/hat|cap|beanie|snapback|trucker/.test(t)) return "hat";
  if (/mug|sticker|tote|bag|poster|case|pin|patch|blanket|pillow|towel|bottle|tumbler|socks|mat/.test(t)) return "accessory";
  if (/comfort colors|bella|premium|heavyweight|garment[\s-]?dyed|1717|3001/.test(t) && /tee|t-shirt|shirt/.test(t)) return "premium_tshirt";
  if (/tee|t-shirt|shirt|tank/.test(t)) return "tshirt";
  return "other";
}
