import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProvider } from "@/lib/fulfillment";
import type { CatalogShipping, FulfillmentProvider, ProviderProduct } from "@/lib/fulfillment/types";
import { calculateRetailPrice, profitBreakdown, rateFor } from "@/lib/pricing";
import { feeConfig, getPricingRules, getSettings, shippingConfig } from "@/lib/settings";
import { generateCopy, productTitle } from "@/lib/copy";
import { slugify, randomSuffix } from "@/lib/slug";
import { selectVariants } from "@/lib/publishing/select";
export { selectVariants };
import { siteUrl } from "@/lib/env";
import { logger, errorMessage } from "@/lib/logger";
import type { Design, Placement, PricingRule, Product, ProductVariant, ShippingProfile, StoreSettings } from "@/lib/types";

/**
 * Publishing pipeline: one design → many provider products.
 *
 *   draft:    upload artwork (once per design, cached) → pick variants → create
 *             provider product → read real costs → price every variant from the
 *             pricing rules → update provider prices → pull mockups → save draft
 *   finalize: optional price overrides → activate on storefront → mark published
 */

export const placementSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().min(0.05).max(2),
  angle: z.number().min(-360).max(360),
});

export const publishItemSchema = z.object({
  templateId: z.string().uuid().optional(),
  blueprintId: z.number().int().positive(),
  printProviderId: z.number().int().positive(),
  productType: z.string().min(1),
  productLabel: z.string().optional(),
  colors: z.array(z.string()).default([]),
  sizes: z.array(z.string()).default([]),
  position: z.string().default("front"),
  placement: placementSchema,
  targetProfitCents: z.number().int().min(0).optional(),
  title: z.string().max(140).optional(),
  description: z.string().max(5000).optional(),
});

export const draftRequestSchema = z.object({
  designId: z.string().uuid(),
  items: z.array(publishItemSchema).min(1).max(12),
  collectionIds: z.array(z.string().uuid()).default([]),
  tags: z.array(z.string().max(40)).max(20).default([]),
  title: z.string().max(120).optional(),       // design-level title override
  description: z.string().max(5000).optional(),
  useAI: z.boolean().default(false),
  isLimited: z.boolean().default(false),
  limitedUntil: z.string().datetime().optional().nullable(),
});
export type DraftRequest = z.infer<typeof draftRequestSchema>;
export type PublishItem = z.infer<typeof publishItemSchema>;

export const finalizeRequestSchema = z.object({
  products: z
    .array(
      z.object({
        productId: z.string().uuid(),
        title: z.string().max(140).optional(),
        description: z.string().max(5000).optional(),
        targetProfitCents: z.number().int().min(0).optional(),
        prices: z.record(z.string(), z.number().int().min(100)).optional(), // variant uuid -> cents
        collectionIds: z.array(z.string().uuid()).optional(),
      }),
    )
    .min(1)
    .max(24),
});
export type FinalizeRequest = z.infer<typeof finalizeRequestSchema>;

export interface DraftResult {
  ok: boolean;
  productId?: string;
  slug?: string;
  title?: string;
  error?: string;
  blueprintId: number;
  printProviderId: number;
}

const db = () => createAdminClient();

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Upload the design to the provider once and cache the image id on the design row. */
export async function ensureProviderImage(design: Design, provider: FulfillmentProvider): Promise<string> {
  const cached = design.provider_image_ids?.[provider.name];
  if (cached) return cached;
  const { data: signed, error } = await db().storage.from("designs").createSignedUrl(design.storage_path, 60 * 60);
  if (error || !signed?.signedUrl) throw new Error(`Could not sign design URL: ${error?.message}`);
  const ext = design.storage_path.split(".").pop() || "png";
  const uploaded = await provider.uploadImage({ fileName: `${slugify(design.title)}.${ext}`, url: signed.signedUrl });
  const ids = { ...(design.provider_image_ids ?? {}), [provider.name]: uploaded.id };
  await db().from("designs").update({ provider_image_ids: ids }).eq("id", design.id);
  design.provider_image_ids = ids;
  return uploaded.id;
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = slugify(base);
  for (let i = 0; i < 5; i++) {
    const { data } = await db().from("products").select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
    slug = `${slugify(base, 70)}-${randomSuffix()}`;
  }
  return `${slugify(base, 60)}-${Date.now().toString(36)}`;
}

function ruleFor(rules: PricingRule[], productType: string): PricingRule {
  return (
    rules.find((r) => r.product_type === productType) ??
    rules.find((r) => r.product_type === "other") ?? {
      id: "default", product_type: productType, label: productType, target_profit_cents: 1000, min_price_cents: 0, rounding: "99", sort_order: 0,
    }
  );
}

export function priceVariants(
  variants: ProviderProduct["variants"],
  shipping: CatalogShipping,
  rule: PricingRule,
  settings: StoreSettings,
  targetOverride?: number,
): Map<number, number> {
  const prices = new Map<number, number>();
  for (const v of variants) {
    const profile = shipping.variantProfiles[v.id] ?? shipping.profile;
    const ship = rateFor(profile, "US")?.first_item ?? 0;
    prices.set(
      v.id,
      calculateRetailPrice({
        ...feeConfig(settings),
        ...shippingConfig(settings),
        costCents: v.costCents,
        shippingCostCents: ship,
        targetProfitCents: targetOverride ?? rule.target_profit_cents,
        minPriceCents: rule.min_price_cents,
        rounding: rule.rounding,
        discountBufferPercent: Number(settings.default_discount_buffer_percent) || 0,
      }),
    );
  }
  return prices;
}

async function createDraftForItem(
  design: Design,
  item: PublishItem,
  req: DraftRequest,
  ctx: { provider: FulfillmentProvider; settings: StoreSettings; rules: PricingRule[]; collectionNames: string[] },
): Promise<DraftResult> {
  const { provider, settings, rules } = ctx;
  const base: DraftResult = { ok: false, blueprintId: item.blueprintId, printProviderId: item.printProviderId };
  let providerProductId: string | null = null;
  try {
    const imageId = await ensureProviderImage(design, provider);
    const [catalogVariants, shipping] = await Promise.all([
      provider.listVariants(item.blueprintId, item.printProviderId),
      provider.getShipping(item.blueprintId, item.printProviderId),
    ]);
    const chosen = selectVariants(catalogVariants, item.colors, item.sizes);
    if (!chosen.length) throw new Error("No variants match the selected colors/sizes");
    const position = chosen[0].placeholders.some((p) => p.position === item.position) ? item.position : chosen[0].placeholders[0]?.position ?? "front";

    const rule = ruleFor(rules, item.productType);
    const designTitle = req.title?.trim() || design.title;
    const title = item.title?.trim() || productTitle(designTitle, item.productType, item.productLabel);
    const copy = item.description || req.description
      ? null
      : await generateCopy(
          { designTitle, productType: item.productType, productLabel: item.productLabel, collections: ctx.collectionNames, tags: req.tags, notes: design.notes },
          { useAI: req.useAI },
        );
    const description = item.description || req.description || copy!.description;

    // 1) Create with a provisional price, enabling only chosen variants.
    const provisional = Math.max(rule.min_price_cents, 2999);
    const created = await provider.createProduct({
      title,
      description,
      blueprintId: item.blueprintId,
      printProviderId: item.printProviderId,
      tags: ["unwelcome", ...req.tags],
      variants: chosen.map((v) => ({ id: v.id, priceCents: provisional, enabled: true })),
      printAreas: [{ variantIds: chosen.map((v) => v.id), position, imageId, placement: item.placement as Placement }],
    });
    providerProductId = created.id;

    // 2) Price each variant from its real production cost.
    const enabledIds = new Set(chosen.map((v) => v.id));
    const enabledVariants = created.variants.filter((v) => enabledIds.has(v.id));
    const prices = priceVariants(enabledVariants, shipping, rule, settings, item.targetProfitCents);
    await provider.updateProduct(created.id, {
      variants: enabledVariants.map((v) => ({ id: v.id, priceCents: prices.get(v.id)!, enabled: true })),
    });

    // 3) Mockups (re-fetch; images are generated at creation).
    const full = await provider.getProduct(created.id);
    const variantById = new Map(full.variants.map((v) => [v.id, v]));
    const slug = await uniqueSlug(title);
    const minPrice = Math.min(...[...prices.values()]);

    const { data: product, error } = await db()
      .from("products")
      .insert({
        slug,
        title,
        description,
        product_type: item.productType,
        status: "draft",
        provider: provider.name,
        provider_shop_id: provider.shopId(),
        provider_product_id: created.id,
        blueprint_id: item.blueprintId,
        print_provider_id: item.printProviderId,
        design_id: design.id,
        template_id: item.templateId ?? null,
        print_position: position,
        placement: item.placement,
        price_cents: minPrice,
        shipping_profile: shipping.profile as ShippingProfile,
        tags: req.tags,
        is_limited: req.isLimited,
        limited_until: req.limitedUntil ?? null,
        seo_title: copy?.seoTitle ?? `${title} | UNWELCOME`,
        seo_description: copy?.seoDescription ?? description.slice(0, 155),
        last_synced_at: new Date().toISOString(),
      })
      .select("id, slug")
      .single();
    if (error || !product) throw new Error(`DB insert failed: ${error?.message}`);

    const colorOrder = [...new Set(chosen.map((v) => v.color ?? ""))];
    const variantRows = enabledVariants.map((v, idx) => {
      const pv = variantById.get(v.id) ?? v;
      return {
        product_id: product.id,
        provider_variant_id: v.id,
        sku: pv.sku,
        title: pv.title,
        color: pv.color,
        color_hex: pv.colorHex,
        size: pv.size,
        price_cents: prices.get(v.id)!,
        cost_cents: pv.costCents,
        is_enabled: true,
        is_available: pv.available,
        sort_order: colorOrder.indexOf(pv.color ?? "") * 1000 + idx,
      };
    });
    const { error: vErr } = await db().from("product_variants").insert(variantRows);
    if (vErr) throw new Error(`Variant insert failed: ${vErr.message}`);

    await saveImages(product.id, full);
    if (req.collectionIds.length) {
      await db().from("product_collections").insert(req.collectionIds.map((cid) => ({ product_id: product.id, collection_id: cid })));
    }
    return { ...base, ok: true, productId: product.id, slug: product.slug, title };
  } catch (err) {
    await logger.error("publish", `Draft failed for blueprint ${item.blueprintId}`, { err, designId: design.id });
    if (providerProductId) {
      // Don't leave orphaned products at the provider.
      await provider.deleteProduct(providerProductId).catch(() => undefined);
    }
    return { ...base, error: errorMessage(err) };
  }
}

export async function saveImages(productId: string, product: ProviderProduct) {
  const variantColor = new Map(product.variants.map((v) => [v.id, v.color]));
  const enabled = new Set(product.variants.filter((v) => v.enabled).map((v) => v.id));
  const seen = new Set<string>();
  const rows = product.images
    .filter((img) => img.variantIds.some((id) => enabled.has(id)))
    .filter((img) => (seen.has(img.src) ? false : (seen.add(img.src), true)))
    .map((img, idx) => ({
      product_id: productId,
      src: img.src,
      position: img.position,
      color: variantColor.get(img.variantIds[0]) ?? null,
      provider_variant_ids: img.variantIds.filter((id) => enabled.has(id)),
      is_default: img.isDefault,
      sort_order: img.isDefault ? -1 : idx,
    }));
  await db().from("product_images").delete().eq("product_id", productId);
  if (rows.length) await db().from("product_images").insert(rows);
}

export async function createDrafts(req: DraftRequest): Promise<DraftResult[]> {
  const { data: design, error } = await db().from("designs").select("*").eq("id", req.designId).single();
  if (error || !design) throw new Error("Design not found");
  const provider = getProvider("printify");
  const [settings, rules, collections] = await Promise.all([
    getSettings(),
    getPricingRules(),
    req.collectionIds.length
      ? db().from("collections").select("title").in("id", req.collectionIds).then((r) => (r.data ?? []).map((c) => c.title as string))
      : Promise.resolve([] as string[]),
  ]);
  // Upload artwork once before fanning out so parallel items reuse it.
  await ensureProviderImage(design as Design, provider);
  return mapLimit(req.items, 3, (item) =>
    createDraftForItem(design as Design, item, req, { provider, settings, rules, collectionNames: collections }),
  );
}

/** Apply price overrides/edits and push to provider. */
export async function updateProductPricing(productId: string, opts: { prices?: Record<string, number>; targetProfitCents?: number }) {
  const { data: product } = await db().from("products").select("*, product_variants(*)").eq("id", productId).single();
  if (!product) throw new Error("Product not found");
  const p = product as Product & { product_variants: ProductVariant[] };
  const settings = await getSettings();
  const rules = await getPricingRules();
  const rule = ruleFor(rules, p.product_type);

  const next = new Map<string, number>();
  for (const v of p.product_variants) {
    if (opts.prices?.[v.id]) {
      next.set(v.id, opts.prices[v.id]);
    } else if (opts.targetProfitCents !== undefined) {
      const ship = rateFor(p.shipping_profile ?? {}, "US")?.first_item ?? 0;
      next.set(v.id, calculateRetailPrice({
        ...feeConfig(settings), ...shippingConfig(settings),
        costCents: v.cost_cents, shippingCostCents: ship, targetProfitCents: opts.targetProfitCents,
        minPriceCents: rule.min_price_cents, rounding: rule.rounding,
        discountBufferPercent: Number(settings.default_discount_buffer_percent) || 0,
      }));
    }
  }
  if (!next.size) return;
  if (p.provider_product_id) {
    await getProvider(p.provider).updateProduct(p.provider_product_id, {
      variants: p.product_variants.map((v) => ({ id: Number(v.provider_variant_id), priceCents: next.get(v.id) ?? v.price_cents, enabled: v.is_enabled })),
    });
  }
  await Promise.all([...next.entries()].map(([id, price]) => db().from("product_variants").update({ price_cents: price }).eq("id", id)));
  const enabledPrices = p.product_variants.filter((v) => v.is_enabled).map((v) => next.get(v.id) ?? v.price_cents);
  if (enabledPrices.length) await db().from("products").update({ price_cents: Math.min(...enabledPrices) }).eq("id", productId);
}

export async function setProductStatus(productId: string, status: "draft" | "active" | "archived") {
  const { data } = await db().from("products").select("*").eq("id", productId).single();
  const product = data as Product;
  if (!product) throw new Error("Product not found");
  const patch: Partial<Product> = { status };
  if (status === "active" && !product.published_at) patch.published_at = new Date().toISOString();
  if (status === "archived") patch.archived_at = new Date().toISOString();
  if (status === "active") patch.archived_at = null;
  await db().from("products").update(patch).eq("id", productId);
  if (status === "active" && product.provider_product_id) {
    try {
      await getProvider(product.provider).markPublished(product.provider_product_id, { id: product.id, handle: siteUrl(`/products/${product.slug}`) });
    } catch (err) {
      // Non-critical: storefront visibility doesn't depend on provider publish state.
      await logger.warn("publish", "Provider publish acknowledgement failed", { productId, err });
    }
  }
}

export async function finalizeDrafts(req: FinalizeRequest) {
  const results: { productId: string; ok: boolean; slug?: string; error?: string }[] = [];
  for (const item of req.products) {
    try {
      const patch: Record<string, unknown> = {};
      if (item.title) patch.title = item.title;
      if (item.description) patch.description = item.description;
      if (Object.keys(patch).length) {
        const { data: p } = await db().from("products").update(patch).eq("id", item.productId).select("provider, provider_product_id").single();
        if (p?.provider_product_id) {
          await getProvider(p.provider).updateProduct(p.provider_product_id, { title: item.title, description: item.description });
        }
      }
      if (item.prices || item.targetProfitCents !== undefined) {
        await updateProductPricing(item.productId, { prices: item.prices, targetProfitCents: item.targetProfitCents });
      }
      if (item.collectionIds) await setProductCollections(item.productId, item.collectionIds);
      await setProductStatus(item.productId, "active");
      const { data } = await db().from("products").select("slug").eq("id", item.productId).single();
      results.push({ productId: item.productId, ok: true, slug: data?.slug });
    } catch (err) {
      await logger.error("publish", "Finalize failed", { err, productId: item.productId });
      results.push({ productId: item.productId, ok: false, error: errorMessage(err) });
    }
  }
  return results;
}

export async function setProductCollections(productId: string, collectionIds: string[]) {
  await db().from("product_collections").delete().eq("product_id", productId);
  if (collectionIds.length) {
    await db().from("product_collections").insert(collectionIds.map((cid, i) => ({ product_id: productId, collection_id: cid, sort_order: i })));
  }
}

/** Re-pull costs, availability and mockups from the provider. */
export async function syncProductFromProvider(productId: string) {
  const { data } = await db().from("products").select("*, product_variants(*)").eq("id", productId).single();
  const p = data as Product & { product_variants: ProductVariant[] };
  if (!p?.provider_product_id) throw new Error("Product is not linked to a provider product");
  const provider = getProvider(p.provider);
  const [remote, shipping] = await Promise.all([
    provider.getProduct(p.provider_product_id),
    p.blueprint_id && p.print_provider_id ? provider.getShipping(p.blueprint_id, p.print_provider_id) : Promise.resolve(null),
  ]);
  const byId = new Map(remote.variants.map((v) => [v.id, v]));
  await Promise.all(
    p.product_variants.map((v) => {
      const r = byId.get(Number(v.provider_variant_id));
      return db().from("product_variants").update(
        r ? { cost_cents: r.costCents, is_available: r.available, color_hex: r.colorHex ?? v.color_hex } : { is_available: false },
      ).eq("id", v.id);
    }),
  );
  await saveImages(productId, remote);
  await db().from("products").update({
    last_synced_at: new Date().toISOString(),
    sync_error: null,
    ...(shipping ? { shipping_profile: shipping.profile } : {}),
  }).eq("id", productId);
}

/** Duplicate: recreate the same design/config as a new provider product (draft). */
export async function duplicateProduct(productId: string, overrides: Partial<PublishItem> = {}) {
  const { data } = await db().from("products").select("*, product_variants(color, size), product_collections(collection_id)").eq("id", productId).single();
  const p = data as Product & { product_variants: { color: string | null; size: string | null }[]; product_collections: { collection_id: string }[] };
  if (!p?.design_id || !p.blueprint_id || !p.print_provider_id) throw new Error("Product has no design/blueprint to duplicate");
  const item: PublishItem = {
    blueprintId: overrides.blueprintId ?? p.blueprint_id,
    printProviderId: overrides.printProviderId ?? p.print_provider_id,
    productType: overrides.productType ?? p.product_type,
    colors: overrides.colors ?? [...new Set(p.product_variants.map((v) => v.color).filter(Boolean) as string[])],
    sizes: overrides.sizes ?? [...new Set(p.product_variants.map((v) => v.size).filter(Boolean) as string[])],
    position: overrides.position ?? p.print_position ?? "front",
    placement: overrides.placement ?? (p.placement as Placement) ?? { x: 0.5, y: 0.42, scale: 0.85, angle: 0 },
    title: overrides.title ?? `${p.title} (copy)`,
    description: p.description ?? undefined,
  };
  const [result] = await createDrafts({
    designId: p.design_id,
    items: [item],
    collectionIds: p.product_collections.map((c) => c.collection_id),
    tags: p.tags,
    useAI: false,
    isLimited: p.is_limited,
    limitedUntil: p.limited_until,
  });
  return result;
}

/** Remove from provider + archive locally (orders keep their snapshots). */
export async function deleteProduct(productId: string, opts: { removeFromProvider: boolean }) {
  const { data } = await db().from("products").select("*").eq("id", productId).single();
  const p = data as Product;
  if (!p) return;
  if (opts.removeFromProvider && p.provider_product_id) await getProvider(p.provider).deleteProduct(p.provider_product_id);
  const { count } = await db().from("order_items").select("id", { count: "exact", head: true }).eq("product_id", productId);
  if ((count ?? 0) > 0 || !opts.removeFromProvider) {
    await setProductStatus(productId, "archived");
  } else {
    await db().from("products").delete().eq("id", productId);
  }
}

/** Profit preview for each variant (used by admin UI). */
export function variantProfit(v: Pick<ProductVariant, "price_cents" | "cost_cents">, shipping: ShippingProfile, settings: StoreSettings) {
  return profitBreakdown(v.price_cents, {
    ...feeConfig(settings),
    ...shippingConfig(settings),
    costCents: v.cost_cents,
    shippingCostCents: rateFor(shipping, "US")?.first_item ?? 0,
  });
}
