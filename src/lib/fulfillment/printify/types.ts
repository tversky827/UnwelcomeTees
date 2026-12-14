// Subset of Printify API v1 response shapes used by this app.
export interface Blueprint {
  id: number;
  title: string;
  description?: string;
  brand: string;
  model: string;
  images?: string[];
}

export interface PrintProvider {
  id: number;
  title: string;
  location?: { address1?: string; city?: string; country?: string; region?: string; zip?: string };
}

export interface VariantsResponse {
  id: number;
  title: string;
  variants: {
    id: number;
    title: string;
    options?: { color?: string; size?: string; [k: string]: string | undefined };
    placeholders?: { position: string; height: number; width: number }[];
  }[];
}

export interface ShippingResponse {
  handling_time?: { value: number; unit: string };
  profiles?: {
    variant_ids?: number[];
    first_item?: { cost: number; currency: string };
    additional_items?: { cost: number; currency: string };
    countries?: string[];
  }[];
}

export interface Upload {
  id: string;
  file_name: string;
  height?: number;
  width?: number;
  size?: number;
  mime_type?: string;
  preview_url?: string;
  upload_time?: string;
}

export interface Product {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  options?: { name: string; type: string; values: { id: number; title: string; colors?: string[] }[] }[];
  variants?: {
    id: number;
    sku?: string;
    cost?: number;
    price?: number;
    title: string;
    grams?: number;
    is_enabled?: boolean;
    is_default?: boolean;
    is_available?: boolean;
    options?: number[];
  }[];
  images?: { src: string; variant_ids?: number[]; position?: string; is_default?: boolean }[];
  created_at?: string;
  updated_at?: string;
  visible?: boolean;
  is_locked?: boolean;
  blueprint_id: number;
  print_provider_id: number;
  shop_id?: number;
}

export interface AddressTo {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  country: string;
  region: string;
  address1: string;
  address2: string;
  city: string;
  zip: string;
}

export interface Order {
  id: string;
  external_id?: string;
  label?: string;
  address_to?: AddressTo;
  line_items?: {
    product_id: string;
    quantity: number;
    variant_id: number;
    print_provider_id?: number;
    cost?: number;
    shipping_cost?: number;
    status?: string;
    sent_to_production_at?: string;
    fulfilled_at?: string;
  }[];
  metadata?: { order_type?: string; shop_order_id?: string | number; shop_order_label?: string; shop_fulfilled_at?: string };
  total_price?: number;
  total_shipping?: number;
  total_tax?: number;
  status: string;
  shipping_method?: number;
  shipments?: { carrier?: string; number?: string; url?: string; shipped_at?: string; delivered_at?: string }[];
  created_at?: string;
  sent_to_production_at?: string;
  fulfilled_at?: string;
}

export interface Paginated<T> {
  current_page: number;
  data: T[];
  next_page_url?: string | null;
  last_page?: number;
  total?: number;
}

export interface Webhook {
  id: string;
  topic: string;
  url: string;
  shop_id: string;
}

export interface WebhookPayload {
  id: string;
  type: string;
  created_at?: string;
  resource?: { id: string; type: string; data?: unknown };
}
