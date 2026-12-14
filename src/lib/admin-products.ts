import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { variantProfit } from "@/lib/publishing/publish";
import type { Product, ProductImage, ProductVariant } from "@/lib/types";

/** Load products with variants, images and per-variant profit breakdowns (admin views). */
export async function loadProductsWithProfit(ids: string[]) {
  if (!ids.length) return [];
  const settings = await getSettings();
  const { data } = await createAdminClient()
    .from("products")
    .select("*, product_variants(*), product_images(*), product_collections(collection_id)")
    .in("id", ids);
  return ((data ?? []) as (Product & { product_variants: ProductVariant[]; product_images: ProductImage[]; product_collections: { collection_id: string }[] })[]).map((p) => ({
    ...p,
    product_images: [...p.product_images].sort((a, b) => a.sort_order - b.sort_order),
    product_variants: [...p.product_variants].sort((a, b) => a.sort_order - b.sort_order).map((v) => ({
      ...v,
      profit: variantProfit(v, p.shipping_profile ?? {}, settings),
    })),
  }));
}
