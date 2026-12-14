import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadProductsWithProfit } from "@/lib/admin-products";
import { PageHeader } from "@/components/admin/ui";
import { ProductEditor } from "@/components/admin/publishing/ProductEditor";
import type { ProductWithProfit } from "@/components/admin/publishing/types";

export const metadata: Metadata = { title: "Edit product" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const [[product], { data: collections }] = await Promise.all([
    loadProductsWithProfit([id]),
    db.from("collections").select("id, title").order("sort_order"),
  ]);
  if (!product) notFound();
  const { data: design } = product.design_id
    ? await db.from("designs").select("id, title").eq("id", product.design_id).maybeSingle()
    : { data: null };
  return (
    <>
      <PageHeader title={product.title} back={{ href: "/admin/products", label: "Products" }} />
      <ProductEditor initial={product as ProductWithProfit} collections={collections ?? []} design={design} />
    </>
  );
}
