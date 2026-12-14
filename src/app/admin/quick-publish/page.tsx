import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPricingRules } from "@/lib/settings";
import { PageHeader } from "@/components/admin/ui";
import { QuickPublish } from "@/components/admin/publishing/QuickPublish";
import type { Collection, Design, ProductTemplate } from "@/lib/types";
import type { DesignRow } from "@/components/admin/publishing/types";

export const metadata: Metadata = { title: "Quick Publish" };

export default async function QuickPublishPage({ searchParams }: { searchParams: Promise<{ design?: string }> }) {
  const { design: designId } = await searchParams;
  const db = createAdminClient();
  const [templates, collections, rules, design] = await Promise.all([
    db.from("product_templates").select("*").eq("is_active", true).order("sort_order").order("created_at").then((r) => (r.data ?? []) as ProductTemplate[]),
    db.from("collections").select("id, title").order("sort_order").then((r) => (r.data ?? []) as Pick<Collection, "id" | "title">[]),
    getPricingRules(),
    designId && /^[0-9a-f-]{36}$/i.test(designId)
      ? db.from("designs").select("*").eq("id", designId).maybeSingle().then((r) => r.data as Design | null)
      : Promise.resolve(null),
  ]);
  let initialDesign: DesignRow | null = null;
  if (design) {
    const { data } = await db.storage.from("designs").createSignedUrl(design.preview_path ?? design.storage_path, 3600);
    initialDesign = { ...design, previewUrl: data?.signedUrl ?? null, products: [] };
  }
  return (
    <>
      <PageHeader title="Quick Publish" description="One design → every product, priced for profit, with real Printify mockups. Pick, tweak, publish." />
      <QuickPublish templates={templates} collections={collections} rules={rules} initialDesign={initialDesign} />
    </>
  );
}
