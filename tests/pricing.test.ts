import { describe, expect, it } from "vitest";
import {
  allocateDiscount, calculateRetailPrice, estimateProviderShipping, inferProductType,
  processingFee, profitBreakdown, roundPrice, customerShippingForOrder,
} from "@/lib/pricing";

const base = {
  feePercent: 2.9, feeFixedCents: 30,
  shippingMode: "customer_pays" as const, flatShippingCents: 0, freeShippingThresholdCents: 7500,
};

describe("roundPrice", () => {
  it("rounds up to .99", () => {
    expect(roundPrice(2412, "99")).toBe(2499);
    expect(roundPrice(2499, "99")).toBe(2499);
    expect(roundPrice(2500, "99")).toBe(2599);
  });
  it("rounds up to whole dollars and halves", () => {
    expect(roundPrice(2401, "00")).toBe(2500);
    expect(roundPrice(2401, "50")).toBe(2450);
    expect(roundPrice(2401.2, "none")).toBe(2402);
  });
});

describe("calculateRetailPrice", () => {
  it("meets the target profit when customer pays shipping", () => {
    const input = { ...base, costCents: 1150, shippingCostCents: 475, targetProfitCents: 1200 };
    const price = calculateRetailPrice(input);
    const b = profitBreakdown(price, input);
    expect(b.netProfitCents).toBeGreaterThanOrEqual(1200);
    expect(b.netProfitCents).toBeLessThan(1200 + 120); // rounding slack only
    expect(b.shippingPaidBy).toBe("customer");
    expect(price % 100).toBe(99);
  });

  it("raises price to cover shipping when shipping is free", () => {
    const paid = calculateRetailPrice({ ...base, costCents: 2100, shippingCostCents: 850, targetProfitCents: 2000 });
    const free = calculateRetailPrice({ ...base, shippingMode: "free", costCents: 2100, shippingCostCents: 850, targetProfitCents: 2000 });
    expect(free).toBeGreaterThan(paid);
    const b = profitBreakdown(free, { ...base, shippingMode: "free", costCents: 2100, shippingCostCents: 850 });
    expect(b.shippingPaidBy).toBe("business");
    expect(b.shippingSubsidyCents).toBe(850);
    expect(b.netProfitCents).toBeGreaterThanOrEqual(2000);
  });

  it("holds target under discount buffer", () => {
    const input = { ...base, costCents: 1150, shippingCostCents: 475, targetProfitCents: 1200, discountBufferPercent: 15 };
    const price = calculateRetailPrice(input);
    expect(profitBreakdown(price, input, { discountPercent: 15 }).netProfitCents).toBeGreaterThanOrEqual(1200);
  });

  it("respects min price", () => {
    expect(calculateRetailPrice({ ...base, costCents: 100, shippingCostCents: 0, targetProfitCents: 100, minPriceCents: 2499 })).toBe(2499);
  });

  it("free_over_threshold switches to absorbing shipping above threshold", () => {
    const input = { ...base, shippingMode: "free_over_threshold" as const, freeShippingThresholdCents: 5000, costCents: 3000, shippingCostCents: 850, targetProfitCents: 2000 };
    const price = calculateRetailPrice(input);
    expect(price).toBeGreaterThanOrEqual(5000);
    expect(profitBreakdown(price, input).customerShippingCents).toBe(0);
    expect(profitBreakdown(price, input).netProfitCents).toBeGreaterThanOrEqual(2000);
  });
});

describe("processingFee", () => {
  it("computes percent + fixed", () => {
    expect(processingFee(10000, base)).toBe(320);
    expect(processingFee(0, base)).toBe(0);
  });
});

describe("estimateProviderShipping", () => {
  const tee = { first_item: 475, additional_item: 240 };
  const hoodie = { first_item: 850, additional_item: 250 };
  it("charges first item once per provider group", () => {
    expect(estimateProviderShipping([{ quantity: 3, groupKey: "pp1", shippingProfile: { US: tee }, unitPriceCents: 2999 }])).toBe(475 + 240 * 2);
  });
  it("uses the most expensive first-item within a group", () => {
    expect(estimateProviderShipping([
      { quantity: 1, groupKey: "pp1", shippingProfile: { US: tee }, unitPriceCents: 2999 },
      { quantity: 1, groupKey: "pp1", shippingProfile: { US: hoodie }, unitPriceCents: 4999 },
    ])).toBe(850 + 240);
  });
  it("charges separately per provider group", () => {
    expect(estimateProviderShipping([
      { quantity: 1, groupKey: "pp1", shippingProfile: { US: tee }, unitPriceCents: 2999 },
      { quantity: 1, groupKey: "pp2", shippingProfile: { US: hoodie }, unitPriceCents: 4999 },
    ])).toBe(475 + 850);
  });
  it("falls back to REST_OF_THE_WORLD and returns null when unsupported", () => {
    expect(estimateProviderShipping([{ quantity: 1, groupKey: "a", shippingProfile: { REST_OF_THE_WORLD: tee }, unitPriceCents: 1 }], "DE")).toBe(475);
    expect(estimateProviderShipping([{ quantity: 1, groupKey: "a", shippingProfile: { US: tee }, unitPriceCents: 1 }], "DE")).toBeNull();
  });
  it("customer shipping follows mode", () => {
    expect(customerShippingForOrder(715, 4000, base)).toBe(715);
    expect(customerShippingForOrder(715, 8000, { ...base, shippingMode: "free_over_threshold" })).toBe(0);
    expect(customerShippingForOrder(715, 8000, { ...base, shippingMode: "flat", flatShippingCents: 500 })).toBe(500);
  });
});

describe("allocateDiscount", () => {
  it("splits exactly and proportionally", () => {
    const parts = allocateDiscount([2999, 4999, 2999], 1000);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(parts[1]).toBeGreaterThan(parts[0]);
  });
  it("never exceeds the order value", () => {
    expect(allocateDiscount([500], 1000)).toEqual([500]);
  });
});

describe("inferProductType", () => {
  it.each([
    ["Unisex Heavy Blend™ Hooded Sweatshirt", "hoodie"],
    ["Unisex Heavy Blend™ Crewneck Sweatshirt", "sweatshirt"],
    ["Unisex Jersey Short Sleeve Tee", "tshirt"],
    ["Unisex Garment-Dyed T-shirt", "premium_tshirt"],
    ["Unisex Long Sleeve Tee", "long_sleeve"],
    ["Dad Hat with Leather Patch", "hat"],
    ["Ceramic Mug 11oz", "accessory"],
  ])("%s -> %s", (title, type) => expect(inferProductType(title)).toBe(type));
});
