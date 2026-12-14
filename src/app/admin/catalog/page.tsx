import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/ui";
import { ButtonLink } from "@/components/ui/Button";
import { CatalogBrowser } from "@/components/admin/publishing/CatalogBrowser";

export const metadata: Metadata = { title: "Printify Catalog" };

export default async function CatalogPage() {
  const { data } = await createAdminClient().from("collections").select("id, title").order("sort_order");
  return (
    <>
      <PageHeader title="Printify Catalog" description="Live Printify blanks. Pick one, pick a print provider, save it as a template — then it's one click in Quick Publish."
        actions={<ButtonLink href="/admin/templates" variant="secondary">Templates</ButtonLink>} />
      <CatalogBrowser collections={data ?? []} />
    </>
  );
}
