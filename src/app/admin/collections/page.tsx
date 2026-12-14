import { PageHeader } from "@/components/admin/ui";
import { CollectionsManager, type CollectionRow } from "@/components/admin/ops/CollectionsManager";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Collection } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Collections" };

export default async function CollectionsPage() {
  const { data } = await createAdminClient()
    .from("collections")
    .select("*, product_collections(count)")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  const rows: CollectionRow[] = ((data ?? []) as (Collection & { product_collections: { count: number }[] })[]).map(({ product_collections, ...c }) => ({
    ...c,
    productCount: product_collections?.[0]?.count ?? 0,
  }));
  return (
    <div className="space-y-6">
      <PageHeader title="Collections" description="Drag to set storefront order. Collections are assigned to products during Quick Publish or on the product page." />
      <CollectionsManager initial={rows} />
    </div>
  );
}
