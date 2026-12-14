"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/cn";

export interface OrderRow {
  id: string;
  order_number: number;
  email: string | null;
  customer_name: string | null;
  total_cents: number;
  profit_cents: number | null;
  payment_status: string;
  fulfillment_status: string;
  provider_status: string | null;
  provider_order_id: string | null;
  fulfillment_error: string | null;
  created_at: string;
  items: number;
  tracking: { number: string; url: string | null; carrier: string | null } | null;
}

export function OrderRowsTable({ orders, selectable = false, compact = false }: { orders: OrderRow[]; selectable?: boolean; compact?: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const approvable = orders.filter((o) => o.payment_status === "paid" && ["awaiting_approval", "queued", "failed"].includes(o.fulfillment_status));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function approveSelected() {
    setBusy(true);
    let ok = 0;
    for (const id of selected) {
      try {
        await api(`/api/admin/orders/${id}`, { method: "POST", json: { action: "approve" } });
        ok++;
      } catch (e) {
        toast.error(`Order failed: ${(e as Error).message}`);
      }
    }
    setBusy(false);
    setSelected(new Set());
    toast(`Approved ${ok} order${ok === 1 ? "" : "s"}`);
    router.refresh();
  }

  if (!orders.length) return <div className="py-10 text-center text-sm text-ash">No orders here.</div>;

  return (
    <div>
      {selectable && (
        <div className="mb-3 flex items-center gap-3">
          <Button size="sm" disabled={!selected.size} loading={busy} onClick={approveSelected}>Approve selected ({selected.size})</Button>
          {approvable.length > 0 && (
            <button className="label text-ash hover:text-bone" onClick={() => setSelected(new Set(approvable.map((o) => o.id)))}>Select all approvable ({approvable.length})</button>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="label text-ash [&>th]:px-3 [&>th]:py-2 [&>th]:font-normal">
              {selectable && <th className="w-8" />}
              <th>Order</th><th>Customer</th>{!compact && <th className="text-right">Items</th>}<th className="text-right">Total</th>
              <th className="text-right">Profit</th><th>Payment</th><th>Printify</th>{!compact && <th>Tracking</th>}<th>Date</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className={cn("border-t border-white/5 hover:bg-white/[0.02] [&>td]:px-3 [&>td]:py-2.5", o.fulfillment_error && "bg-bad/[0.04]")}>
                {selectable && (
                  <td>
                    <input type="checkbox" className="accent-signal" aria-label={`Select order ${o.order_number}`}
                      disabled={!approvable.includes(o)} checked={selected.has(o.id)} onChange={() => toggle(o.id)} />
                  </td>
                )}
                <td><Link href={`/admin/orders/${o.id}`} className="font-mono text-bone hover:text-signal">#{o.order_number}</Link></td>
                <td className="max-w-[220px]">
                  <div className="truncate">{o.customer_name ?? "—"}</div>
                  <div className="truncate text-xs text-ash">{o.email}</div>
                </td>
                {!compact && <td className="text-right tabular-nums">{o.items}</td>}
                <td className="text-right tabular-nums">{formatMoney(o.total_cents)}</td>
                <td className={cn("text-right tabular-nums", (o.profit_cents ?? 0) < 0 ? "text-bad" : "text-fog")}>{o.profit_cents == null ? "—" : formatMoney(o.profit_cents)}</td>
                <td><StatusBadge status={o.payment_status} /></td>
                <td>
                  <StatusBadge status={o.fulfillment_status} />
                  {o.fulfillment_error && <div className="mt-1 max-w-[220px] truncate text-xs text-bad" title={o.fulfillment_error}>{o.fulfillment_error}</div>}
                </td>
                {!compact && (
                  <td className="text-xs">
                    {o.tracking ? (o.tracking.url ? <a href={o.tracking.url} target="_blank" rel="noreferrer" className="text-fog underline-offset-2 hover:underline">{o.tracking.number}</a> : o.tracking.number) : <span className="text-ash">—</span>}
                  </td>
                )}
                <td className="whitespace-nowrap text-xs text-ash">{new Date(o.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
