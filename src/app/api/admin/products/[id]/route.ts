import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProvider } from "@/lib/fulfillment";
import { deleteProduct, setProductCollections, setProductStatus, updateProductPricing } from "@/lib/publishing/publish";
import { loadProductsWithProfit } from "@/lib/admin-products";
import { revalidateStorefront } from "@/lib/revalidate";
import { slugify } from "@/lib/slug";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  description: z.string().max(5000).optional(),
  slug: z.string().max(90).optional(),
  product_type: z.string().max(40).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  is_featured: z.boolean().optional(),
  is_limited: z.boolean().optional(),
  limited_until: z.string().datetime().nullable().optional(),
  compare_at_price_cents: z.number().int().min(0).nullable().optional(),
  seo_title: z.string().max(120).nullable().optional(),
  seo_description: z.string().max(300).nullable().optional(),
  size_chart: z.array(z.record(z.string(), z.union([z.string(), z.number()]))).nullable().optional(),
  status: z.enum(["draft", "active", "archived"]).optional(),
  collectionIds: z.array(z.string().uuid()).optional(),
  prices: z.record(z.string(), z.number().int().min(100)).optional(),
  targetProfitCents: z.number().int().min(0).optional(),
  variantsEnabled: z.record(z.string(), z.boolean()).optional(),
});

export const GET = route<Ctx>("admin.products.get", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const [product] = await loadProductsWithProfit([id]);
  if (!product) throw new HttpError(404, "Product not found");
  return { product };
});

export const PATCH = route<Ctx>("admin.products.update", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const input = patchSchema.parse(await req.json());
  const db = createAdminClient();
  const { status, collectionIds, prices, targetProfitCents, variantsEnabled, ...fields } = input;
  if (fields.slug) fields.slug = slugify(fields.slug, 90);

  if (Object.keys(fields).length) {
    const { data: p, error } = await db.from("products").update(fields).eq("id", id).select("provider, provider_product_id").single();
    if (error) throw new HttpError(error.code === "23505" ? 409 : 400, error.code === "23505" ? "Slug already in use" : error.message);
    if (p?.provider_product_id && (fields.title || fields.description || fields.tags)) {
      await getProvider(p.provider).updateProduct(p.provider_product_id, { title: fields.title, description: fields.description, tags: fields.tags });
    }
  }
  if (variantsEnabled && Object.keys(variantsEnabled).length) {
    const { data: variants } = await db.from("product_variants").select("*").eq("product_id", id);
    const { data: p } = await db.from("products").select("provider, provider_product_id").eq("id", id).single();
    const next = (variants ?? []).map((v) => ({ ...v, is_enabled: variantsEnabled[v.id] ?? v.is_enabled }));
    if (!next.some((v) => v.is_enabled)) throw new HttpError(400, "At least one variant must stay enabled");
    if (p?.provider_product_id) {
      await getProvider(p.provider).updateProduct(p.provider_product_id, {
        variants: next.map((v) => ({ id: Number(v.provider_variant_id), priceCents: v.price_cents, enabled: v.is_enabled })),
      });
    }
    await Promise.all(Object.entries(variantsEnabled).map(([vid, en]) => db.from("product_variants").update({ is_enabled: en }).eq("id", vid).eq("product_id", id)));
    const enabledPrices = next.filter((v) => v.is_enabled).map((v) => v.price_cents);
    await db.from("products").update({ price_cents: Math.min(...enabledPrices) }).eq("id", id);
  }
  if (prices || targetProfitCents !== undefined) await updateProductPricing(id, { prices, targetProfitCents });
  if (collectionIds) await setProductCollections(id, collectionIds);
  if (status) await setProductStatus(id, status);
  revalidateStorefront();
  const [product] = await loadProductsWithProfit([id]);
  return { product };
});

export const DELETE = route<Ctx>("admin.products.delete", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const removeFromProvider = new URL(req.url).searchParams.get("provider") === "1";
  await deleteProduct(id, { removeFromProvider });
  revalidateStorefront();
  return { ok: true };
});
