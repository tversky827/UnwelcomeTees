import Link from "next/link";
import { PageHeader, Section } from "@/components/admin/ui";
import { OrderRowsTable } from "@/components/admin/ops/OrderRowsTable";
import { OrderFiltersBar } from "@/components/admin/ops/OrderFiltersBar";
import { listOrders, PAGE_SIZE } from "@/lib/admin/orders";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";
export const metadata = { title: "Orders" };

const TABS = [
  { key: "attention", label: "Needs attention" },
  { key: "approval", label: "Awaiting approval" },
  { key: "all", label: "All paid" },
  { key: "everything", label: "Everything" },
];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const tab = sp.tab ?? "attention";
  const page = Number(sp.page ?? 1) || 1;
  const db = createAdminClient();
  const [{ orders, total }, attentionCount, approvalCount] = await Promise.all([
    listOrders({ ...sp, tab, page }),
    db.from("orders").select("id", { count: "exact", head: true }).eq("payment_status", "paid")
      .or("fulfillment_status.in.(failed,on_hold,awaiting_approval,queued,submitting),fulfillment_error.not.is.null"),
    db.from("orders").select("id", { count: "exact", head: true }).eq("fulfillment_status", "awaiting_approval"),
  ]);
  const counts: Record<string, number | null> = { attention: attentionCount.count, approval: approvalCount.count };
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) p.set(k, v);
    return `?${p.toString()}`;
  };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      <PageHeader title="Orders" description="Paid orders flow to Printify automatically. Anything that needs a human lands in “Needs attention”." />
      <div className="flex flex-wrap gap-1 border-b border-white/10">
        {TABS.map((t) => (
          <Link key={t.key} href={qs({ tab: t.key, page: undefined })}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t.key ? "border-signal text-bone" : "border-transparent text-ash hover:text-bone")}>
            {t.label}{counts[t.key] ? <span className="ml-1.5 rounded-sm bg-white/10 px-1.5 text-xs">{counts[t.key]}</span> : null}
          </Link>
        ))}
      </div>
      <OrderFiltersBar />
      <Section title={`${total.toLocaleString()} order${total === 1 ? "" : "s"}`}>
        <OrderRowsTable orders={orders} selectable />
        {pages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm text-ash">
            <span>Page {page} of {pages}</span>
            <div className="flex gap-3">
              {page > 1 && <Link href={qs({ page: String(page - 1) })} className="hover:text-bone">← Prev</Link>}
              {page < pages && <Link href={qs({ page: String(page + 1) })} className="hover:text-bone">Next →</Link>}
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}
