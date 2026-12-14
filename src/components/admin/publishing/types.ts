import type { ProfitBreakdown } from "@/lib/pricing";
import type { Collection, Design, Placement, PricingRule, Product, ProductImage, ProductTemplate, ProductVariant } from "@/lib/types";

export type { Collection, Design, Placement, PricingRule, ProductTemplate };

export interface DesignRow extends Design {
  previewUrl: string | null;
  products?: { id: string; title: string; status: string; product_type: string; slug?: string; price_cents?: number }[];
}

export interface VariantWithProfit extends ProductVariant {
  profit: ProfitBreakdown;
}

export interface ProductWithProfit extends Product {
  product_variants: VariantWithProfit[];
  product_images: ProductImage[];
  product_collections: { collection_id: string }[];
}

export interface CatalogVariantDTO {
  id: number;
  title: string;
  color: string | null;
  size: string | null;
  placeholders: { position: string; width: number; height: number }[];
}

export interface VariantsResponse {
  variants: CatalogVariantDTO[];
  colors: string[];
  sizes: string[];
  positions: string[];
  shipping: { handlingDays: { min: number; max: number } | null; profile: Record<string, { first_item: number; additional_item: number }> };
}

export interface BlueprintDTO {
  id: number;
  title: string;
  brand: string;
  model: string;
  description?: string;
  images: string[];
  productType: string;
}

export const DEFAULT_PLACEMENT: Placement = { x: 0.5, y: 0.42, scale: 0.85, angle: 0 };

export const TYPE_LABELS: Record<string, string> = {
  tshirt: "T-Shirt",
  premium_tshirt: "Premium Tee",
  long_sleeve: "Long Sleeve",
  sweatshirt: "Sweatshirt",
  hoodie: "Hoodie",
  hat: "Hat",
  accessory: "Accessory",
  other: "Other",
};

/** Rough swatch colors for common blank color names (catalog doesn't return hex). */
const SWATCH: Record<string, string> = {
  black: "#111", white: "#f5f5f5", navy: "#1f2a44", red: "#c0262d", royal: "#2852b5", "sport grey": "#a7a7a7",
  "heather grey": "#b5b5b5", grey: "#8c8c8c", gray: "#8c8c8c", charcoal: "#3b3b3b", "dark heather": "#4a4a4a", maroon: "#5c1a24",
  "forest green": "#22432c", "military green": "#5b6142", sand: "#d8c8a8", natural: "#ece3cf", cream: "#f1e8d2", ash: "#d2d2cf",
  pink: "#f2b6c6", "light pink": "#f6cad5", purple: "#5b3a8c", orange: "#e8702a", gold: "#e3a72f", yellow: "#f3d34a",
  brown: "#5a3d2b", olive: "#6b6b3a", "light blue": "#a9c7e8", "carolina blue": "#7ba7d9", "ice grey": "#d6d8d8", bone: "#e8e0cf",
  "vintage black": "#2a2a2a", pepper: "#5c5b57", khaki: "#b8a37b", tan: "#c9a77c", "true navy": "#1d2840", espresso: "#3c2a20",
};

export function swatchFor(name: string | null | undefined): string {
  if (!name) return "#555";
  const n = name.toLowerCase();
  if (SWATCH[n]) return SWATCH[n];
  const key = Object.keys(SWATCH).find((k) => n.includes(k));
  return key ? SWATCH[key] : "#666";
}

export const CHECKERBOARD: React.CSSProperties = {
  backgroundColor: "#2a2a2a",
  backgroundImage:
    "linear-gradient(45deg,#353535 25%,transparent 25%),linear-gradient(-45deg,#353535 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#353535 75%),linear-gradient(-45deg,transparent 75%,#353535 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
};

export function dollars(cents: number | null | undefined): string {
  return ((cents ?? 0) / 100).toFixed(2);
}
