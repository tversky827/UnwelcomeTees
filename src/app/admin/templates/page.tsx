import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPricingRules } from "@/lib/settings";
import { PageHeader } from "@/components/admin/ui";
import { ButtonLink } from "@/components/ui/Button";
import { TemplatesManager } from "@/components/admin/publishing/TemplatesManager";
import type { ProductTemplate } from "@/lib/types";

export const metadata: Metadata = { title: "Product Templates" };

export default async function TemplatesPage() {
  const db = createAdminClient();
  const [templates, collections, rules] = await Promise.all([
    db.from("product_templates").select("*").order("sort_order").order("created_at").then((r) => (r.data ?? []) as ProductTemplate[]),
    db.from("collections").select("id, title").order("sort_order").then((r) => r.data ?? []),
    getPricingRules(),
  ]);
  return (
    <>
      <PageHeader title="Product Templates" description="Saved blanks with default colors, sizes, placement and profit. Order here = order in Quick Publish."
        actions={<><ButtonLink href="/admin/catalog" variant="secondary">+ From catalog</ButtonLink><ButtonLink href="/admin/quick-publish" variant="signal">Quick Publish</ButtonLink></>} />
      <TemplatesManager initial={templates} collections={collections} rules={rules} />
    </>
  );
}
