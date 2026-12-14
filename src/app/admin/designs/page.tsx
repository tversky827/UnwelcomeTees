import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import { ButtonLink } from "@/components/ui/Button";
import { DesignLibrary } from "@/components/admin/publishing/DesignLibrary";

export const metadata: Metadata = { title: "Design Library" };

export default function DesignsPage() {
  return (
    <>
      <PageHeader
        title="Design Library"
        description="Every graphic you upload lives here and can be reused across any number of products."
        actions={<ButtonLink href="/admin/quick-publish" variant="signal">Quick Publish</ButtonLink>}
      />
      <DesignLibrary />
    </>
  );
}
