import "server-only";
import { createPublicClient, isSupabaseConfigured } from "@/lib/supabase/public";
import type { Collection, ProductImage, ProductVariant, ProductWithRelations, Review, StoreSettings } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/settings";

/**
 * Storefront read model. Uses the cookie-less anon client (RLS: published
 * data only) so pages can be statically rendered and revalidated on demand.
 */
const PRODUCT_SELECT = "*, product_variants(*), product_images(*)";

export interface ProductCard {
  id: string;
  slug: string;
  title: string;
  price_cents: number;
  compare_at_price_cents: number | null;
  product_type: string;
  is_limited: boolean;
  image: string | null;
  hoverImage: string | null;
  colors: { name: string; hex: string | null }[];
}

function sortImages(images: ProductImage[]) {
  return [...(images ?? [])].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort_order - b.sort_order);
}

export function toCard(p: ProductWithRelations): ProductCard {
  const images = sortImages(p.product_images);
  const front = images.find((i) => i.position === "front" || !i.position) ?? images[0];
  const other = images.find((i) => i !== front && i.color === front?.color) ?? images.find((i) => i !== front);
  const colors = new Map<string, string | null>();
  for (const v of (p.product_variants ?? []).filter((v) => v.is_enabled)) if (v.color && !colors.has(v.color)) colors.set(v.color, v.color_hex);
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    price_cents: p.price_cents,
    compare_at_price_cents: p.compare_at_price_cents,
    product_type: p.product_type,
    is_limited: p.is_limited,
    image: front?.src ?? null,
    hoverImage: other?.src ?? null,
    colors: [...colors.entries()].map(([name, hex]) => ({ name, hex })),
  };
}

export async function getStoreSettings(): Promise<StoreSettings> {
  if (!isSupabaseConfigured()) return DEFAULT_SETTINGS;
  const { data } = await createPublicClient().from("store_settings").select("*").eq("id", 1).maybeSingle();
  return (data as StoreSettings) ?? DEFAULT_SETTINGS;
}

export type SortKey = "new" | "price_asc" | "price_desc" | "featured";

export async function listProducts(opts: {
  limit?: number; offset?: number; sort?: SortKey; type?: string; collectionId?: string; featured?: boolean; limited?: boolean; ids?: string[]; q?: string;
} = {}): Promise<{ products: ProductCard[]; total: number }> {
  if (!isSupabaseConfigured()) return { products: [], total: 0 };
  const supa = createPublicClient();
  let query = supa
    .from("products")
    .select(opts.collectionId ? `${PRODUCT_SELECT}, product_collections!inner(collection_id, sort_order)` : PRODUCT_SELECT, { count: "exact" })
    .eq("status", "active");
  if (opts.collectionId) query = query.eq("product_collections.collection_id", opts.collectionId);
  if (opts.type) query = query.eq("product_type", opts.type);
  if (opts.featured) query = query.eq("is_featured", true);
  if (opts.limited) query = query.eq("is_limited", true);
  if (opts.ids) query = query.in("id", opts.ids.length ? opts.ids : ["00000000-0000-0000-0000-000000000000"]);
  if (opts.q) query = query.textSearch("search", opts.q, { type: "websearch", config: "english" });
  switch (opts.sort) {
    case "price_asc": query = query.order("price_cents", { ascending: true }); break;
    case "price_desc": query = query.order("price_cents", { ascending: false }); break;
    case "featured": query = query.order("is_featured", { ascending: false }).order("published_at", { ascending: false }); break;
    default: query = query.order("published_at", { ascending: false, nullsFirst: false });
  }
  const limit = opts.limit ?? 24;
  query = query.range(opts.offset ?? 0, (opts.offset ?? 0) + limit - 1);
  const { data, count, error } = await query;
  if (error) {
    console.error("listProducts", error.message);
    return { products: [], total: 0 };
  }
  let products = (data as unknown as ProductWithRelations[]).map(toCard);
  if (opts.ids) products = opts.ids.map((id) => products.find((p) => p.id === id)).filter(Boolean) as ProductCard[];
  return { products, total: count ?? products.length };
}

export async function searchProducts(q: string, limit = 24): Promise<ProductCard[]> {
  const term = q.trim().slice(0, 80);
  if (!term) return [];
  const { products } = await listProducts({ q: term, limit });
  if (products.length) return products;
  // Fallback: partial title match (full-text search misses partial words)
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient()
    .from("products").select(PRODUCT_SELECT).eq("status", "active")
    .ilike("title", `%${term.replace(/[%_]/g, "")}%`).limit(limit);
  return ((data ?? []) as ProductWithRelations[]).map(toCard);
}

export async function getBestSellers(limit = 8): Promise<ProductCard[]> {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient().rpc("best_selling_products", { p_limit: limit, p_days: 90 });
  const ids = ((data ?? []) as { product_id: string }[]).map((r) => r.product_id);
  if (ids.length < limit) {
    // Not enough sales history yet: pad with featured products.
    const { products } = await listProducts({ sort: "featured", limit: limit * 2 });
    for (const p of products) if (ids.length < limit && !ids.includes(p.id)) ids.push(p.id);
  }
  return (await listProducts({ ids, limit })).products;
}

export async function getProductBySlug(slug: string): Promise<(ProductWithRelations & { collections: Collection[] }) | null> {
  if (!isSupabaseConfigured()) return null;
  const { data } = await createPublicClient()
    .from("products")
    .select(`${PRODUCT_SELECT}, product_collections(collections(*))`)
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();
  if (!data) return null;
  const p = data as ProductWithRelations & { product_collections: { collections: Collection | null }[] };
  return {
    ...p,
    product_images: sortImages(p.product_images),
    product_variants: [...p.product_variants].filter((v: ProductVariant) => v.is_enabled).sort((a, b) => a.sort_order - b.sort_order),
    collections: p.product_collections.map((pc) => pc.collections).filter(Boolean) as Collection[],
  };
}

export async function getRelatedProducts(product: { id: string; design_id: string | null; collections: Collection[]; product_type: string }, limit = 4) {
  if (!isSupabaseConfigured()) return [];
  const out: ProductCard[] = [];
  const seen = new Set([product.id]);
  const add = (cards: ProductCard[]) => { for (const c of cards) if (!seen.has(c.id) && out.length < limit) { seen.add(c.id); out.push(c); } };
  if (product.design_id) {
    const { data } = await createPublicClient().from("products").select(PRODUCT_SELECT).eq("status", "active").eq("design_id", product.design_id).limit(limit + 1);
    add(((data ?? []) as ProductWithRelations[]).map(toCard));
  }
  if (out.length < limit && product.collections[0]) add((await listProducts({ collectionId: product.collections[0].id, limit: limit + 2 })).products);
  if (out.length < limit) add((await listProducts({ type: product.product_type, limit: limit + 2 })).products);
  return out;
}

export async function getProductReviews(productId: string): Promise<{ reviews: Review[]; average: number; count: number }> {
  if (!isSupabaseConfigured()) return { reviews: [], average: 0, count: 0 };
  const { data } = await createPublicClient()
    .from("reviews").select("*").eq("product_id", productId).eq("is_approved", true).order("created_at", { ascending: false }).limit(50);
  const reviews = (data ?? []) as Review[];
  const average = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  return { reviews, average, count: reviews.length };
}

export async function listCollections(opts: { featured?: boolean } = {}): Promise<Collection[]> {
  if (!isSupabaseConfigured()) return [];
  let q = createPublicClient().from("collections").select("*").eq("is_published", true).order("sort_order");
  if (opts.featured) q = q.eq("is_featured", true);
  const { data } = await q;
  return (data ?? []) as Collection[];
}

export async function getCollectionBySlug(slug: string): Promise<Collection | null> {
  if (!isSupabaseConfigured()) return null;
  const { data } = await createPublicClient().from("collections").select("*").eq("slug", slug).eq("is_published", true).maybeSingle();
  return (data as Collection) ?? null;
}

export async function listLimitedDrops(): Promise<Collection[]> {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient()
    .from("collections").select("*").eq("is_published", true).eq("is_limited", true).order("drop_starts_at", { ascending: false });
  const now = Date.now();
  return ((data ?? []) as Collection[]).filter((c) => !c.drop_ends_at || new Date(c.drop_ends_at).getTime() > now);
}
