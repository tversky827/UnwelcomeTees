"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";

export function ReviewActions({ id, approved }: { id: string; approved: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function run(kind: "approve" | "unapprove" | "delete") {
    if (kind === "delete" && !confirm("Delete this review permanently?")) return;
    setBusy(kind);
    try {
      if (kind === "delete") await api(`/api/admin/reviews/${id}`, { method: "DELETE" });
      else await api(`/api/admin/reviews/${id}`, { method: "PATCH", json: { is_approved: kind === "approve" } });
      toast(kind === "approve" ? "Approved — now live" : kind === "unapprove" ? "Hidden" : "Deleted");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex gap-1.5">
      {approved
        ? <Button size="sm" variant="secondary" loading={busy === "unapprove"} onClick={() => run("unapprove")}>Hide</Button>
        : <Button size="sm" loading={busy === "approve"} onClick={() => run("approve")}>Approve</Button>}
      <Button size="sm" variant="ghost" loading={busy === "delete"} onClick={() => run("delete")}>Delete</Button>
    </div>
  );
}
