import Link from "next/link";
import { PageHeader } from "@/components/admin/ui";
import { ReviewActions } from "@/components/admin/ops/ReviewActions";
import { Badge } from "@/components/ui/Badge";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reviews" };

type Row = {
  id: string; author_name: string; rating: number; title: string | null; body: string; verified_purchase: boolean;
  is_approved: boolean; created_at: string; products: { id: string; title: string; slug: string } | null;
};

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "pending" } = await searchParams;
  const approved = tab === "approved";
  const db = createAdminClient();
  const [{ data }, pending, live] = await Promise.all([
    db.from("reviews").select("id, author_name, rating, title, body, verified_purchase, is_approved, created_at, products(id, title, slug)")
      .eq("is_approved", approved).order("created_at", { ascending: false }).limit(200),
    db.from("reviews").select("id", { count: "exact", head: true }).eq("is_approved", false),
    db.from("reviews").select("id", { count: "exact", head: true }).eq("is_approved", true),
  ]);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="space-y-6">
      <PageHeader title="Reviews" description="Reviews stay hidden until approved. Verified = the email matches a paid order for that product." />
      <nav className="flex gap-1 border-b border-white/10">
        {[["pending", `Pending (${pending.count ?? 0})`], ["approved", `Approved (${live.count ?? 0})`]].map(([k, label]) => (
          <Link key={k} href={`/admin/reviews?tab=${k}`} className={cn("label -mb-px border-b-2 px-3 py-2", tab === k ? "border-signal text-bone" : "border-transparent text-ash hover:text-bone")}>{label}</Link>
        ))}
      </nav>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="admin-card">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span aria-label={`${r.rating} out of 5 stars`} className="tracking-widest text-bone">{"★".repeat(r.rating)}<span className="text-graphite">{"★".repeat(5 - r.rating)}</span></span>
                  <span className="font-medium">{r.author_name}</span>
                  {r.verified_purchase ? <Badge tone="ok">Verified buyer</Badge> : <Badge tone="neutral">Unverified</Badge>}
                  <span className="text-xs text-ash">{new Date(r.created_at).toLocaleDateString()}</span>
                </div>
                {r.products && (
                  <Link href={`/products/${r.products.slug}`} target="_blank" className="text-xs text-ash hover:text-bone">on {r.products.title} ↗</Link>
                )}
                {r.title && <p className="mt-2 font-medium">{r.title}</p>}
                <p className="mt-1 whitespace-pre-line text-sm text-fog">{r.body}</p>
              </div>
              <ReviewActions id={r.id} approved={r.is_approved} />
            </div>
          </li>
        ))}
        {!rows.length && <li className="py-12 text-center text-sm text-ash">{approved ? "No approved reviews yet." : "Nothing waiting for moderation."}</li>}
      </ul>
    </div>
  );
}
