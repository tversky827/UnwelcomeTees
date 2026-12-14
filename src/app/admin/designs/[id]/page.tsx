import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/ui";
import { ButtonLink } from "@/components/ui/Button";
import { DesignDetail } from "@/components/admin/publishing/DesignDetail";
import type { Design } from "@/lib/types";

export const metadata: Metadata = { title: "Design" };

export default async function DesignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = createAdminClient();
  const { data } = await db.from("designs").select("*, products(id, title, slug, status, product_type, price_cents)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const design = data as Design & { products: { id: string; title: string; slug: string; status: string; product_type: string; price_cents: number }[] };
  const { data: signed } = await db.storage.from("designs").createSignedUrl(design.storage_path, 3600);
  return (
    <>
      <PageHeader
        title={design.title}
        back={{ href: "/admin/designs", label: "Design Library" }}
        actions={<ButtonLink href={`/admin/quick-publish?design=${design.id}`} variant="signal">Quick Publish →</ButtonLink>}
      />
      <DesignDetail design={{ ...design, previewUrl: signed?.signedUrl ?? null }} />
    </>
  );
}
