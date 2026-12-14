import { createHmac, timingSafeEqual } from "node:crypto";
import type { Address, FulfillmentStatus, ShippingProfile } from "@/lib/types";
import {
  ProviderError,
  type CatalogBlueprint,
  type CatalogPrintProvider,
  type CatalogShipping,
  type CatalogVariant,
  type CreateOrderInput,
  type CreateProductInput,
  type FulfillmentProvider,
  type OrderLineInput,
  type ParsedWebhook,
  type ProviderOrder,
  type ProviderProduct,
  type ShippingQuote,
  type UploadedImage,
} from "@/lib/fulfillment/types";
import { PrintifyClient } from "./client";
import type * as P from "./types";

export const PRINTIFY_WEBHOOK_TOPICS = [
  "order:created",
  "order:updated",
  "order:sent-to-production",
  "order:shipment:created",
  "order:shipment:delivered",
  "product:deleted",
] as const;

/** Map Printify's order status vocabulary to ours. */
export function mapPrintifyOrderStatus(status: string, hasShipments: boolean, allDelivered: boolean): FulfillmentStatus {
  switch (status) {
    case "pending":
    case "cost-calculation":
    case "payment-not-received":
      return "awaiting_approval";
    case "on-hold":
    case "has-issues":
      return "on_hold";
    case "sending-to-production":
      return "submitted";
    case "in-production":
      return hasShipments ? "partially_shipped" : "in_production";
    case "partially-fulfilled":
      return "partially_shipped";
    case "fulfilled":
      return allDelivered && hasShipments ? "delivered" : "shipped";
    case "delivered":
      return "delivered";
    case "canceled":
    case "cancelled":
      return "cancelled";
    default:
      return hasShipments ? "shipped" : "submitted";
  }
}

export function toAddressTo(a: Address): P.AddressTo {
  return {
    first_name: a.first_name,
    last_name: a.last_name || ".",
    email: a.email ?? undefined,
    phone: a.phone ?? undefined,
    country: a.country,
    region: a.region ?? "",
    address1: a.address1,
    address2: a.address2 ?? "",
    city: a.city,
    zip: a.zip,
  };
}

export function normalizeProduct(p: P.Product): ProviderProduct {
  // option value id -> {type, title, hex}
  const valueIndex = new Map<number, { type: string; title: string; hex: string | null }>();
  for (const opt of p.options ?? []) {
    for (const v of opt.values ?? []) {
      valueIndex.set(v.id, { type: opt.type, title: v.title, hex: v.colors?.[0] ?? null });
    }
  }
  return {
    id: p.id,
    title: p.title,
    description: p.description ?? "",
    blueprintId: p.blueprint_id,
    printProviderId: p.print_provider_id,
    variants: (p.variants ?? []).map((v) => {
      let color: string | null = null;
      let colorHex: string | null = null;
      let size: string | null = null;
      for (const id of v.options ?? []) {
        const o = valueIndex.get(id);
        if (!o) continue;
        if (o.type === "color") {
          color = o.title;
          colorHex = o.hex;
        } else if (o.type === "size") {
          size = o.title;
        }
      }
      if (!color && !size) {
        const [a, b] = String(v.title).split(" / ");
        color = b ? a : null;
        size = b ?? a ?? null;
      }
      return {
        id: v.id,
        title: v.title,
        sku: v.sku ?? null,
        costCents: v.cost ?? 0,
        priceCents: v.price ?? 0,
        enabled: Boolean(v.is_enabled),
        available: v.is_available !== false,
        color,
        colorHex,
        size,
      };
    }),
    images: (p.images ?? []).map((img) => ({
      src: img.src,
      variantIds: img.variant_ids ?? [],
      position: img.position ?? null,
      isDefault: Boolean(img.is_default),
    })),
  };
}

export function normalizeOrder(o: P.Order): ProviderOrder {
  const shipments = (o.shipments ?? [])
    .filter((s) => s.number)
    .map((s) => ({
      carrier: s.carrier ?? null,
      trackingNumber: String(s.number),
      trackingUrl: s.url ?? null,
      shippedAt: s.shipped_at ?? null,
      deliveredAt: s.delivered_at ?? null,
    }));
  const lineCost = (o.line_items ?? []).reduce((sum, li) => sum + (li.cost ?? 0) * 1, 0);
  const lineShip = (o.line_items ?? []).reduce((sum, li) => sum + (li.shipping_cost ?? 0), 0);
  const allDelivered = shipments.length > 0 && shipments.every((s) => s.deliveredAt);
  return {
    id: o.id,
    externalId: o.external_id ?? o.metadata?.shop_order_id?.toString() ?? null,
    rawStatus: o.status,
    status: mapPrintifyOrderStatus(o.status, shipments.length > 0, allDelivered),
    productionCostCents: o.total_price ?? (lineCost || null),
    shippingCostCents: o.total_shipping ?? (lineShip || null),
    shipments,
    sentToProductionAt: o.sent_to_production_at ?? null,
  };
}

export function collapseShipping(res: P.ShippingResponse): CatalogShipping {
  const profile: ShippingProfile = {};
  const variantProfiles: Record<number, ShippingProfile> = {};
  for (const p of res.profiles ?? []) {
    const rate = { first_item: p.first_item?.cost ?? 0, additional_item: p.additional_items?.cost ?? 0 };
    for (const country of p.countries ?? []) {
      // Default profile = cheapest rate per country (most variants); per-variant keeps exact rates.
      const existing = profile[country];
      if (!existing || rate.first_item < existing.first_item) profile[country] = rate;
      for (const vid of p.variant_ids ?? []) {
        variantProfiles[vid] ??= {};
        variantProfiles[vid][country] = rate;
      }
    }
  }
  const ht = res.handling_time;
  let handlingDays: CatalogShipping["handlingDays"] = null;
  if (ht?.value) {
    const days = ht.unit?.startsWith("day") ? ht.value : Math.ceil(ht.value / 24);
    handlingDays = { min: Math.max(1, days - 1), max: days };
  }
  return { handlingDays, profile, variantProfiles };
}

export function verifyPrintifySignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const provided = header.replace(/^sha256=/i, "").trim();
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  if (provided.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(provided, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

export interface PrintifyProviderConfig {
  token?: string;
  shopId?: string;
  webhookSecret?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export class PrintifyProvider implements FulfillmentProvider {
  readonly name = "printify";
  private client: PrintifyClient | null;

  constructor(private config: PrintifyProviderConfig) {
    this.client = config.token
      ? new PrintifyClient({ token: config.token, baseUrl: config.baseUrl, fetchImpl: config.fetchImpl })
      : null;
  }

  isConfigured(): boolean {
    return Boolean(this.config.token && this.config.shopId);
  }

  shopId(): string {
    if (!this.config.shopId) throw new ProviderError("PRINTIFY_SHOP_ID is not configured");
    return this.config.shopId;
  }

  private api(): PrintifyClient {
    if (!this.client) throw new ProviderError("PRINTIFY_API_TOKEN is not configured");
    return this.client;
  }

  private shop(path: string) {
    return `/v1/shops/${this.shopId()}${path}`;
  }

  // ---------------------------------------------------------------- catalog
  async listShops(): Promise<{ id: number; title: string; sales_channel: string }[]> {
    return this.api().request("/v1/shops.json");
  }

  async listBlueprints(): Promise<CatalogBlueprint[]> {
    const list = await this.api().request<P.Blueprint[]>("/v1/catalog/blueprints.json");
    return list.map((b) => ({ id: b.id, title: b.title, brand: b.brand, model: b.model, description: b.description, images: b.images ?? [] }));
  }

  async getBlueprint(id: number): Promise<CatalogBlueprint> {
    const b = await this.api().request<P.Blueprint>(`/v1/catalog/blueprints/${id}.json`);
    return { id: b.id, title: b.title, brand: b.brand, model: b.model, description: b.description, images: b.images ?? [] };
  }

  async listPrintProviders(blueprintId: number): Promise<CatalogPrintProvider[]> {
    const list = await this.api().request<P.PrintProvider[]>(`/v1/catalog/blueprints/${blueprintId}/print_providers.json`);
    return list.map((p) => ({
      id: p.id,
      title: p.title,
      location: p.location ? [p.location.city, p.location.region, p.location.country].filter(Boolean).join(", ") : undefined,
    }));
  }

  async listVariants(blueprintId: number, printProviderId: number): Promise<CatalogVariant[]> {
    const res = await this.api().request<P.VariantsResponse>(
      `/v1/catalog/blueprints/${blueprintId}/print_providers/${printProviderId}/variants.json`,
      { query: { "show-out-of-stock": 0 } },
    );
    return (res.variants ?? []).map((v) => {
      const color = v.options?.color ?? null;
      const size = v.options?.size ?? null;
      return {
        id: v.id,
        title: v.title,
        color: color ?? (size ? null : v.title.split(" / ")[0] ?? null),
        size: size ?? (v.title.includes(" / ") ? v.title.split(" / ")[1] : null),
        placeholders: (v.placeholders ?? []).map((ph) => ({ position: ph.position, width: ph.width, height: ph.height })),
      };
    });
  }

  async getShipping(blueprintId: number, printProviderId: number): Promise<CatalogShipping> {
    const res = await this.api().request<P.ShippingResponse>(
      `/v1/catalog/blueprints/${blueprintId}/print_providers/${printProviderId}/shipping.json`,
    );
    return collapseShipping(res);
  }

  // --------------------------------------------------------------- products
  async uploadImage(input: { fileName: string; url?: string; base64?: string }): Promise<UploadedImage> {
    if (!input.url && !input.base64) throw new ProviderError("uploadImage requires url or base64");
    const body = input.url ? { file_name: input.fileName, url: input.url } : { file_name: input.fileName, contents: input.base64 };
    // Uploading the same file twice is harmless (it just creates another library entry),
    // so it is safe to retry.
    const res = await this.api().request<P.Upload>("/v1/uploads/images.json", { method: "POST", body, idempotent: true });
    return { id: res.id, previewUrl: res.preview_url ?? null, width: res.width ?? null, height: res.height ?? null };
  }

  private productBody(input: Partial<CreateProductInput>) {
    const body: Record<string, unknown> = {};
    if (input.title !== undefined) body.title = input.title;
    if (input.description !== undefined) body.description = input.description;
    if (input.blueprintId !== undefined) body.blueprint_id = input.blueprintId;
    if (input.printProviderId !== undefined) body.print_provider_id = input.printProviderId;
    if (input.tags !== undefined) body.tags = input.tags;
    if (input.variants) {
      body.variants = input.variants.map((v) => ({ id: v.id, price: v.priceCents, is_enabled: v.enabled }));
    }
    if (input.printAreas) {
      body.print_areas = input.printAreas.map((a) => ({
        variant_ids: a.variantIds,
        placeholders: [
          {
            position: a.position,
            images: [{ id: a.imageId, x: a.placement.x, y: a.placement.y, scale: a.placement.scale, angle: a.placement.angle }],
          },
        ],
      }));
    }
    return body;
  }

  async createProduct(input: CreateProductInput): Promise<ProviderProduct> {
    const res = await this.api().request<P.Product>(this.shop("/products.json"), { method: "POST", body: this.productBody(input) });
    // The create response already contains variants with costs; mockups may
    // take a moment to render so callers re-fetch via getProduct().
    return normalizeProduct(res);
  }

  async updateProduct(id: string, input: Partial<CreateProductInput>): Promise<ProviderProduct> {
    const res = await this.api().request<P.Product>(this.shop(`/products/${id}.json`), { method: "PUT", body: this.productBody(input) });
    return normalizeProduct(res);
  }

  async getProduct(id: string): Promise<ProviderProduct> {
    return normalizeProduct(await this.api().request<P.Product>(this.shop(`/products/${id}.json`)));
  }

  async deleteProduct(id: string): Promise<void> {
    try {
      await this.api().request(this.shop(`/products/${id}.json`), { method: "DELETE" });
    } catch (err) {
      if (err instanceof ProviderError && err.status === 404) return;
      throw err;
    }
  }

  async markPublished(id: string, external: { id: string; handle: string }): Promise<void> {
    await this.api().request(this.shop(`/products/${id}/publish.json`), {
      method: "POST",
      idempotent: true,
      body: { title: true, description: true, images: true, variants: true, tags: true, keyFeatures: true, shipping_template: true },
    });
    await this.api().request(this.shop(`/products/${id}/publishing_succeeded.json`), {
      method: "POST",
      idempotent: true,
      body: { external },
    });
  }

  // ----------------------------------------------------------------- orders
  async calculateShipping(lines: OrderLineInput[], address: Address): Promise<ShippingQuote> {
    const res = await this.api().request<Record<string, number>>(this.shop("/orders/shipping.json"), {
      method: "POST",
      idempotent: true,
      body: {
        line_items: lines.map((l) => ({ product_id: l.providerProductId, variant_id: l.providerVariantId, quantity: l.quantity })),
        address_to: toAddressTo(address),
      },
    });
    return { standard: res.standard ?? null, express: res.express ?? null };
  }

  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const res = await this.api().request<{ id: string }>(this.shop("/orders.json"), {
      method: "POST",
      body: {
        external_id: input.externalId,
        label: input.label,
        line_items: input.lines.map((l) => ({ product_id: l.providerProductId, variant_id: l.providerVariantId, quantity: l.quantity })),
        shipping_method: input.shippingMethod === "express" ? 3 : 1,
        is_printify_express: false,
        send_shipping_notification: false, // we send our own branded notifications
        address_to: toAddressTo(input.address),
      },
    });
    return this.getOrder(res.id);
  }

  async findOrderByExternalId(externalId: string): Promise<ProviderOrder | null> {
    // Printify has no lookup-by-external-id endpoint; scan the most recent pages.
    for (let page = 1; page <= 5; page++) {
      const res = await this.api().request<P.Paginated<P.Order>>(this.shop("/orders.json"), { query: { page, limit: 10 } });
      const hit = (res.data ?? []).find(
        (o) => o.external_id === externalId || String(o.metadata?.shop_order_id ?? "") === externalId,
      );
      if (hit) return normalizeOrder(hit);
      if (!res.next_page_url || (res.data ?? []).length === 0) break;
    }
    return null;
  }

  async sendToProduction(id: string): Promise<void> {
    await this.api().request(this.shop(`/orders/${id}/send_to_production.json`), { method: "POST" });
  }

  async cancelOrder(id: string): Promise<void> {
    await this.api().request(this.shop(`/orders/${id}/cancel.json`), { method: "POST" });
  }

  async getOrder(id: string): Promise<ProviderOrder> {
    return normalizeOrder(await this.api().request<P.Order>(this.shop(`/orders/${id}.json`)));
  }

  // --------------------------------------------------------------- webhooks
  verifyWebhook(rawBody: string, headers: Headers): boolean {
    const secret = this.config.webhookSecret;
    if (!secret) return false;
    return verifyPrintifySignature(rawBody, headers.get("x-pf-signature"), secret);
  }

  parseWebhook(rawBody: string): ParsedWebhook {
    const body = JSON.parse(rawBody) as P.WebhookPayload;
    return {
      eventId: String(body.id),
      type: body.type,
      resourceType: body.resource?.type ?? null,
      resourceId: body.resource?.id ? String(body.resource.id) : null,
      data: (body.resource?.data as Record<string, unknown>) ?? {},
    };
  }

  /**
   * (Re)registers all webhook topics for this site. Existing webhooks pointing at
   * our URL are deleted and recreated, so changing PRINTIFY_WEBHOOK_SECRET and
   * clicking "Register webhooks" again always brings Printify's signing secret
   * in sync with ours.
   */
  async registerWebhooks(baseUrl: string) {
    const url = `${baseUrl.replace(/\/$/, "")}/api/webhooks/printify`;
    const host = new URL(url).host;
    const existing = await this.api().request<P.Webhook[]>(this.shop("/webhooks.json"));
    const results: { topic: string; status: "created" | "replaced" | "error"; error?: string }[] = [];
    for (const topic of PRINTIFY_WEBHOOK_TOPICS) {
      const old = existing.filter((w) => w.topic === topic && w.url === url);
      try {
        for (const w of old) {
          await this.api().request(this.shop(`/webhooks/${w.id}.json`), { method: "DELETE", query: { host } });
        }
        await this.api().request(this.shop("/webhooks.json"), {
          method: "POST",
          body: { topic, url, ...(this.config.webhookSecret ? { secret: this.config.webhookSecret } : {}) },
        });
        results.push({ topic, status: old.length ? "replaced" : "created" });
      } catch (err) {
        results.push({ topic, status: "error", error: (err as Error).message });
      }
    }
    return results;
  }
}
