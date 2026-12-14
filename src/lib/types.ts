// Row types mirroring supabase/migrations. Kept hand-written (rather than
// generated) so the app builds without a live database connection.

export type ProductStatus = "draft" | "active" | "archived";
export type DesignStatus = "draft" | "ready" | "archived";
export type OrderStatus =
  | "pending_payment" | "paid" | "fulfilling" | "partially_shipped" | "shipped"
  | "delivered" | "cancelled" | "refunded" | "payment_failed" | "expired";
export type PaymentStatus = "unpaid" | "paid" | "partially_refunded" | "refunded" | "failed";
export type FulfillmentStatus =
  | "unfulfilled" | "queued" | "submitting" | "awaiting_approval" | "submitted" | "in_production"
  | "partially_shipped" | "shipped" | "delivered" | "on_hold" | "failed" | "cancelled";

export type ShippingMode = "customer_pays" | "free" | "flat" | "free_over_threshold";

export interface Placement {
  x: number;      // 0..1, horizontal center of artwork within print area
  y: number;      // 0..1, vertical center
  scale: number;  // artwork width relative to print area width (1 = full width)
  angle: number;  // degrees
}

export interface ShippingRate {
  first_item: number;       // cents
  additional_item: number;  // cents
}
export type ShippingProfile = Record<string, ShippingRate>; // keyed by "US", "CA", "REST_OF_THE_WORLD"...

export interface StoreSettings {
  id: number;
  store_name: string;
  support_email: string | null;
  currency: string;
  stripe_fee_percent: number;
  stripe_fee_fixed_cents: number;
  shipping_mode: ShippingMode;
  flat_shipping_cents: number;
  free_shipping_threshold_cents: number;
  shipping_countries: string[];
  auto_submit_orders: boolean;
  default_discount_buffer_percent: number;
  announcement: string | null;
  instagram_url: string | null;
  tiktok_url: string | null;
  x_url: string | null;
  reddit_url: string | null;
  updated_at: string;
}

export interface PricingRule {
  id: string;
  product_type: string;
  label: string;
  target_profit_cents: number;
  min_price_cents: number;
  rounding: "99" | "00" | "50" | "none";
  sort_order: number;
}

export interface Collection {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  description: string | null;
  cover_image_url: string | null;
  accent_color: string | null;
  seo_title: string | null;
  seo_description: string | null;
  sort_order: number;
  is_published: boolean;
  is_featured: boolean;
  is_limited: boolean;
  drop_starts_at: string | null;
  drop_ends_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Design {
  id: string;
  title: string;
  storage_path: string;
  preview_path: string | null;
  mime_type: string;
  width: number | null;
  height: number | null;
  file_size: number | null;
  has_transparency: boolean | null;
  category: string | null;
  tags: string[];
  status: DesignStatus;
  is_featured: boolean;
  provider_image_ids: Record<string, string>;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductTemplate {
  id: string;
  name: string;
  product_type: string;
  provider: string;
  blueprint_id: number;
  print_provider_id: number;
  blueprint_title: string | null;
  print_provider_title: string | null;
  brand: string | null;
  model: string | null;
  print_position: string;
  placement: Placement;
  colors: string[];
  sizes: string[];
  default_collection_ids: string[];
  target_profit_cents: number | null;
  preview_image_url: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface Product {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  product_type: string;
  status: ProductStatus;
  provider: string;
  provider_shop_id: string | null;
  provider_product_id: string | null;
  blueprint_id: number | null;
  print_provider_id: number | null;
  design_id: string | null;
  template_id: string | null;
  print_position: string | null;
  placement: Placement | null;
  price_cents: number;
  compare_at_price_cents: number | null;
  shipping_profile: ShippingProfile;
  tags: string[];
  is_featured: boolean;
  is_limited: boolean;
  limited_until: string | null;
  seo_title: string | null;
  seo_description: string | null;
  size_chart: SizeChartRow[] | null;
  sync_error: string | null;
  last_synced_at: string | null;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SizeChartRow {
  size: string;
  [measurement: string]: string | number;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  provider_variant_id: number;
  sku: string | null;
  title: string;
  color: string | null;
  color_hex: string | null;
  size: string | null;
  price_cents: number;
  cost_cents: number;
  is_enabled: boolean;
  is_available: boolean;
  sort_order: number;
}

export interface ProductImage {
  id: string;
  product_id: string;
  src: string;
  position: string | null;
  color: string | null;
  provider_variant_ids: number[];
  is_default: boolean;
  sort_order: number;
}

export interface ProductWithRelations extends Product {
  product_variants: ProductVariant[];
  product_images: ProductImage[];
}

export interface Review {
  id: string;
  product_id: string;
  user_id: string | null;
  author_name: string;
  rating: number;
  title: string | null;
  body: string;
  verified_purchase: boolean;
  is_approved: boolean;
  created_at: string;
}

export interface Address {
  first_name: string;
  last_name: string;
  email?: string | null;
  phone?: string | null;
  country: string;      // ISO-3166 alpha-2
  region?: string | null; // state/province code
  address1: string;
  address2?: string | null;
  city: string;
  zip: string;
}

export interface Order {
  id: string;
  order_number: number;
  user_id: string | null;
  email: string | null;
  customer_name: string | null;
  phone: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  fulfillment_status: FulfillmentStatus;
  currency: string;
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  refunded_cents: number;
  estimated_production_cents: number;
  estimated_shipping_cost_cents: number;
  actual_production_cents: number | null;
  actual_shipping_cost_cents: number | null;
  stripe_fee_cents: number | null;
  profit_cents: number | null;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  stripe_customer_id: string | null;
  discount_code: string | null;
  referral_code: string | null;
  shipping_address: Address | null;
  shipping_method: string | null;
  provider: string;
  provider_order_id: string | null;
  provider_status: string | null;
  hold_for_approval: boolean | null;
  approved_at: string | null;
  submitted_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  paid_at: string | null;
  fulfillment_error: string | null;
  notes: string | null;
  attribution: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  design_id: string | null;
  collection_id: string | null;
  provider_product_id: string;
  provider_variant_id: number;
  title: string;
  variant_title: string | null;
  image_url: string | null;
  quantity: number;
  unit_price_cents: number;
  unit_cost_cents: number;
  discount_cents: number;
  total_cents: number;
}

export interface Shipment {
  id: string;
  order_id: string;
  carrier: string | null;
  tracking_number: string;
  tracking_url: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  notified_at: string | null;
  delivered_notified_at: string | null;
}

export interface OrderEvent {
  id: number;
  order_id: string;
  type: string;
  message: string | null;
  data: Record<string, unknown> | null;
  created_at: string;
}

export interface FulfillmentJob {
  id: string;
  order_id: string;
  kind: "create_order" | "send_to_production" | "cancel_order" | "sync_order";
  status: "pending" | "running" | "succeeded" | "failed" | "dead";
  attempts: number;
  max_attempts: number;
  next_run_at: string;
  locked_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface DiscountCode {
  id: string;
  code: string;
  description: string | null;
  kind: "percent" | "fixed";
  value: number;
  min_subtotal_cents: number;
  max_redemptions: number | null;
  times_redeemed: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  stripe_coupon_id: string | null;
  stripe_promotion_code_id: string | null;
  created_at: string;
}

export interface ReferralCode {
  id: string;
  code: string;
  name: string;
  email: string | null;
  commission_percent: number;
  is_active: boolean;
  created_at: string;
}

export interface CartLine {
  variantId: string;       // product_variants.id
  productId: string;
  slug: string;
  title: string;
  variantTitle: string;
  image: string | null;
  priceCents: number;      // display only — server re-prices at checkout
  quantity: number;
}
