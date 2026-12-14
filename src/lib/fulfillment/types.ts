/**
 * Fulfillment provider abstraction.
 *
 * The storefront, order pipeline and admin only talk to this interface.
 * Printify is the first implementation (./printify); adding Printful or
 * another provider means implementing FulfillmentProvider and registering
 * it in ./index.ts — nothing else changes.
 */
import type { Address, FulfillmentStatus, Placement, ShippingProfile } from "@/lib/types";

export class ProviderError extends Error {
  constructor(
    message: string,
    public status?: number,
    public details?: unknown,
    /** true when retrying the same request later may succeed */
    public retryable = false,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface CatalogBlueprint {
  id: number;
  title: string;
  brand: string;
  model: string;
  description?: string;
  images: string[];
}

export interface CatalogPrintProvider {
  id: number;
  title: string;
  location?: string;
}

export interface Placeholder {
  position: string; // "front" | "back" | "left_sleeve" | ...
  width: number;    // px at print resolution
  height: number;
}

export interface CatalogVariant {
  id: number;
  title: string;
  color: string | null;
  size: string | null;
  placeholders: Placeholder[];
}

export interface CatalogShipping {
  handlingDays: { min: number; max: number } | null;
  profile: ShippingProfile;
  /** per-variant overrides when variants have different shipping (e.g. 2XL+) */
  variantProfiles: Record<number, ShippingProfile>;
}

export interface UploadedImage {
  id: string;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
}

export interface PrintAreaInput {
  variantIds: number[];
  position: string;
  imageId: string;
  placement: Placement;
}

export interface CreateProductInput {
  title: string;
  description: string;
  blueprintId: number;
  printProviderId: number;
  variants: { id: number; priceCents: number; enabled: boolean }[];
  printAreas: PrintAreaInput[];
  tags?: string[];
}

export interface ProviderProductVariant {
  id: number;
  title: string;
  sku: string | null;
  costCents: number;
  priceCents: number;
  enabled: boolean;
  available: boolean;
  color: string | null;
  colorHex: string | null;
  size: string | null;
}

export interface ProviderProductImage {
  src: string;
  variantIds: number[];
  position: string | null;
  isDefault: boolean;
}

export interface ProviderProduct {
  id: string;
  title: string;
  description: string;
  blueprintId: number;
  printProviderId: number;
  variants: ProviderProductVariant[];
  images: ProviderProductImage[];
}

export interface OrderLineInput {
  providerProductId: string;
  providerVariantId: number;
  quantity: number;
}

export interface CreateOrderInput {
  externalId: string;
  label: string;
  lines: OrderLineInput[];
  address: Address;
  shippingMethod: "standard" | "express";
}

export interface ProviderShipment {
  carrier: string | null;
  trackingNumber: string;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
}

export interface ProviderOrder {
  id: string;
  externalId: string | null;
  rawStatus: string;
  status: FulfillmentStatus;
  productionCostCents: number | null;
  shippingCostCents: number | null;
  shipments: ProviderShipment[];
  sentToProductionAt: string | null;
}

export interface ShippingQuote {
  standard: number | null;
  express: number | null;
}

export interface ParsedWebhook {
  eventId: string;
  type: string;
  resourceType: string | null;
  resourceId: string | null;
  data: Record<string, unknown>;
}

export interface FulfillmentProvider {
  readonly name: string;
  isConfigured(): boolean;
  shopId(): string;

  // Catalog
  listBlueprints(): Promise<CatalogBlueprint[]>;
  getBlueprint(id: number): Promise<CatalogBlueprint>;
  listPrintProviders(blueprintId: number): Promise<CatalogPrintProvider[]>;
  listVariants(blueprintId: number, printProviderId: number): Promise<CatalogVariant[]>;
  getShipping(blueprintId: number, printProviderId: number): Promise<CatalogShipping>;

  // Artwork & products
  uploadImage(input: { fileName: string; url?: string; base64?: string }): Promise<UploadedImage>;
  createProduct(input: CreateProductInput): Promise<ProviderProduct>;
  updateProduct(id: string, input: Partial<Pick<CreateProductInput, "title" | "description" | "variants" | "printAreas" | "tags">>): Promise<ProviderProduct>;
  getProduct(id: string): Promise<ProviderProduct>;
  deleteProduct(id: string): Promise<void>;
  /** Mark product as published on our storefront (keeps provider dashboard tidy). */
  markPublished(id: string, external: { id: string; handle: string }): Promise<void>;

  // Orders
  calculateShipping(lines: OrderLineInput[], address: Address): Promise<ShippingQuote>;
  createOrder(input: CreateOrderInput): Promise<ProviderOrder>;
  findOrderByExternalId(externalId: string): Promise<ProviderOrder | null>;
  sendToProduction(id: string): Promise<void>;
  cancelOrder(id: string): Promise<void>;
  getOrder(id: string): Promise<ProviderOrder>;

  // Webhooks
  verifyWebhook(rawBody: string, headers: Headers): boolean;
  parseWebhook(rawBody: string): ParsedWebhook;
  registerWebhooks(baseUrl: string): Promise<{ topic: string; status: "created" | "replaced" | "error"; error?: string }[]>;
}
