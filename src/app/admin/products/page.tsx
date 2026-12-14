import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { variantProfit } from "@/lib/publishing/publish";
import { PageHeader } from "@/components/admin/ui";
import { ButtonLink } from "@/components/ui/Button";
import { ProductsList, type ProductListRow } from "@/components/admin/publishing/ProductsList";
import type { Product, ProductImage, ProductVariant } from "@/lib/types";

export const metadata: Metadata = { title: "Products" };

type Row = Product & {
  product_variants: Pick<ProductVariant, "price_cents" | "cost_cents" | "is_enabled">[];
  product_images: Pick<ProductImage, "src" | "is_default" | "sort_order">[];
  product_collections: { collection_id: string }[];
  designs: { title: string } | null;
};

export default async function ProductsPage() {
  const db = createAdminClient();
  const [{ data }, { data: collections }, settings] = await Promise.all([
    db.from("products")
      .select("*, product_variants(price_cents, cost_cents, is_enabled), product_images(src, is_default, sort_order), product_collections(collection_id), designs(title)")
      .order("created_at", { ascending: false })
      .limit(1000),
    db.from("collections").select("id, title").order("sort_order"),
    getSettings(),
  ]);
  const rows: ProductListRow[] = ((data ?? []) as Row[]).map((p) => {
    const enabled = p.product_variants.filter((v) => v.is_enabled);
    const profits = enabled.map((v) => variantProfit(v, p.shipping_profile ?? {}, settings));
    const nets = profits.map((x) => x.netProfitCents);
    const img = [...p.product_images].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort_order - b.sort_order)[0];
    return {
      id: p.id, slug: p.slug, title: p.title, status: p.status, product_type: p.product_type, price_cents: p.price_cents,
      is_featured: p.is_featured, is_limited: p.is_limited, sync_error: p.sync_error, created_at: p.created_at,
      image: img?.src ?? null,
      variantCount: enabled.length,
      minProfit: nets.length ? Math.min(...nets) : null,
      maxProfit: nets.length ? Math.max(...nets) : null,
      shippingPaidBy: profits[0]?.shippingPaidBy ?? null,
      collectionIds: p.product_collections.map((c) => c.collection_id),
      designTitle: p.designs?.title ?? null,
    };
  });
  return (
    <>
      <PageHeader title="Products" description="Everything you sell, with real net profit per item after production, shipping and fees."
        actions={<><ButtonLink href="/admin/templates" variant="secondary">Templates</ButtonLink><ButtonLink href="/admin/quick-publish" variant="signal">Quick Publish</ButtonLink></>} />
      <ProductsList products={rows} collections={collections ?? []} />
    </>
  );
}
