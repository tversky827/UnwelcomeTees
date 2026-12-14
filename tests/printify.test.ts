import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { PrintifyClient } from "@/lib/fulfillment/printify/client";
import {
  PrintifyProvider, collapseShipping, mapPrintifyOrderStatus, normalizeOrder, normalizeProduct, verifyPrintifySignature,
} from "@/lib/fulfillment/printify/provider";
import { ProviderError } from "@/lib/fulfillment/types";
import { selectVariants } from "@/lib/publishing/select";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("PrintifyClient", () => {
  it("sends auth + user agent and parses JSON", async () => {
    const fetchImpl = vi.fn(async () => json([{ id: 1, title: "Shop", sales_channel: "custom_integration" }]));
    const c = new PrintifyClient({ token: "tok", fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {} });
    const res = await c.request<unknown[]>("/v1/shops.json");
    expect(res).toHaveLength(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://api.printify.com/v1/shops.json");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect((init.headers as Record<string, string>)["User-Agent"]).toMatch(/UNWELCOME/);
  });

  it("retries 429 even for POST, honoring Retry-After", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ message: "rate" }, 429, { "retry-after": "2" }))
      .mockResolvedValueOnce(json({ id: "o1" }));
    const c = new PrintifyClient({ token: "t", fetchImpl, sleep });
    await expect(c.request("/x", { method: "POST", body: {} })).resolves.toEqual({ id: "o1" });
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("does NOT retry non-idempotent POST on 5xx (avoids duplicate orders)", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ message: "boom" }, 502));
    const c = new PrintifyClient({ token: "t", fetchImpl, sleep: async () => {} });
    await expect(c.request("/orders", { method: "POST", body: {} })).rejects.toBeInstanceOf(ProviderError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("retries idempotent GET on 5xx then succeeds", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json({ ok: 1 }));
    const c = new PrintifyClient({ token: "t", fetchImpl, sleep: async () => {} });
    await expect(c.request("/y")).resolves.toEqual({ ok: 1 });
  });

  it("surfaces error body in ProviderError", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ message: "Validation failed", errors: { reason: "bad" } }, 400));
    const c = new PrintifyClient({ token: "t", fetchImpl, sleep: async () => {} });
    const err = (await c.request("/z").catch((e) => e)) as ProviderError;
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.status).toBe(400);
    expect(err.retryable).toBe(false);
    expect(err.message).toContain("Validation failed");
  });
});

describe("normalizers", () => {
  it("maps product options to color/size/hex and costs", () => {
    const p = normalizeProduct({
      id: "p1", title: "Tee", blueprint_id: 6, print_provider_id: 99,
      options: [
        { name: "Colors", type: "color", values: [{ id: 521, title: "Black", colors: ["#000000"] }] },
        { name: "Sizes", type: "size", values: [{ id: 14, title: "M" }] },
      ],
      variants: [{ id: 12100, title: "Black / M", cost: 1150, price: 2999, is_enabled: true, is_available: true, options: [521, 14], sku: "SKU" }],
      images: [{ src: "https://images-api.printify.com/x.png", variant_ids: [12100], position: "front", is_default: true }],
    });
    expect(p.variants[0]).toMatchObject({ color: "Black", colorHex: "#000000", size: "M", costCents: 1150, priceCents: 2999, enabled: true });
    expect(p.images[0].isDefault).toBe(true);
  });

  it("maps order with shipments", () => {
    const o = normalizeOrder({
      id: "o1", status: "fulfilled", external_id: "ext", total_price: 2300, total_shipping: 475,
      shipments: [{ carrier: "usps", number: "9400", url: "https://track", delivered_at: undefined }],
    });
    expect(o.status).toBe("shipped");
    expect(o.externalId).toBe("ext");
    expect(o.shipments[0].trackingNumber).toBe("9400");
    expect(o.productionCostCents).toBe(2300);
  });

  it("maps statuses", () => {
    expect(mapPrintifyOrderStatus("on-hold", false, false)).toBe("on_hold");
    expect(mapPrintifyOrderStatus("pending", false, false)).toBe("awaiting_approval");
    expect(mapPrintifyOrderStatus("in-production", false, false)).toBe("in_production");
    expect(mapPrintifyOrderStatus("fulfilled", true, true)).toBe("delivered");
    expect(mapPrintifyOrderStatus("canceled", false, false)).toBe("cancelled");
  });

  it("collapses shipping profiles per country", () => {
    const s = collapseShipping({
      handling_time: { value: 4, unit: "day" },
      profiles: [
        { variant_ids: [1, 2], first_item: { cost: 475, currency: "USD" }, additional_items: { cost: 240, currency: "USD" }, countries: ["US"] },
        { variant_ids: [3], first_item: { cost: 600, currency: "USD" }, additional_items: { cost: 300, currency: "USD" }, countries: ["US"] },
        { variant_ids: [1, 2, 3], first_item: { cost: 1000, currency: "USD" }, additional_items: { cost: 400, currency: "USD" }, countries: ["REST_OF_THE_WORLD"] },
      ],
    });
    expect(s.profile.US).toEqual({ first_item: 475, additional_item: 240 });
    expect(s.variantProfiles[3].US.first_item).toBe(600);
    expect(s.profile.REST_OF_THE_WORLD.first_item).toBe(1000);
    expect(s.handlingDays).toEqual({ min: 3, max: 4 });
  });
});

describe("webhook signature", () => {
  const body = JSON.stringify({ id: "evt1", type: "order:updated", resource: { id: "o1", type: "order", data: { status: "fulfilled" } } });
  const sig = "sha256=" + createHmac("sha256", "s3cret").update(body).digest("hex");
  it("accepts valid and rejects tampered signatures", () => {
    expect(verifyPrintifySignature(body, sig, "s3cret")).toBe(true);
    expect(verifyPrintifySignature(body + " ", sig, "s3cret")).toBe(false);
    expect(verifyPrintifySignature(body, sig, "other")).toBe(false);
    expect(verifyPrintifySignature(body, null, "s3cret")).toBe(false);
  });
  it("provider parses the payload", () => {
    const p = new PrintifyProvider({ token: "t", shopId: "1", webhookSecret: "s3cret" });
    const headers = new Headers({ "x-pf-signature": sig });
    expect(p.verifyWebhook(body, headers)).toBe(true);
    expect(p.parseWebhook(body)).toMatchObject({ eventId: "evt1", type: "order:updated", resourceId: "o1" });
  });
});

describe("provider order flow (mocked HTTP)", () => {
  it("creates order with external id and fetches it", async () => {
    const calls: { url: string; body?: unknown }[] = [];
    const fetchImpl = vi.fn(async (url: URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (String(url).endsWith("/orders.json") && init?.method === "POST") return json({ id: "pf_1" });
      return json({ id: "pf_1", status: "pending", external_id: "ord-uuid", total_price: 1150, total_shipping: 475 });
    });
    const p = new PrintifyProvider({ token: "t", shopId: "123", fetchImpl: fetchImpl as unknown as typeof fetch });
    const o = await p.createOrder({
      externalId: "ord-uuid", label: "UW-1001", shippingMethod: "standard",
      lines: [{ providerProductId: "prod", providerVariantId: 12100, quantity: 2 }],
      address: { first_name: "A", last_name: "B", country: "US", region: "NY", address1: "1 St", city: "NYC", zip: "10001", email: "a@b.c" },
    });
    expect(o.id).toBe("pf_1");
    expect(o.status).toBe("awaiting_approval");
    expect(calls[0].url).toBe("https://api.printify.com/v1/shops/123/orders.json");
    expect(calls[0].body).toMatchObject({ external_id: "ord-uuid", send_shipping_notification: false, line_items: [{ product_id: "prod", variant_id: 12100, quantity: 2 }] });
  });
});

describe("selectVariants", () => {
  const vs = [
    { id: 1, color: "Black", size: "S" }, { id: 2, color: "Black", size: "M" },
    { id: 3, color: "White", size: "S" }, { id: 4, color: "White", size: "M" },
  ];
  it("filters by colors and sizes (case-insensitive), empty = all", () => {
    expect(selectVariants(vs, ["black"], []).map((v) => v.id)).toEqual([1, 2]);
    expect(selectVariants(vs, [], ["M"]).map((v) => v.id)).toEqual([2, 4]);
    expect(selectVariants(vs, [], []).length).toBe(4);
  });
});
