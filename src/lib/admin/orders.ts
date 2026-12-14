import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OrderRow } from "@/components/admin/ops/OrderRowsTable";

const SELECT = "id, order_number, email, customer_name, total_cents, profit_cents, payment_status, fulfillment_status, provider_status, provider_order_id, fulfillment_error, created_at, order_items(quantity), shipments(tracking_number, tracking_url, carrier)";

type Raw = Omit<OrderRow, "items" | "tracking"> & {
  order_items: { quantity: number }[];
  shipments: { tracking_number: string; tracking_url: string | null; carrier: string | null }[];
};

export function toOrderRows(raw: Raw[]): OrderRow[] {
  return raw.map(({ order_items, shipments, ...o }) => ({
    ...o,
    items: (order_items ?? []).reduce((s, i) => s + i.quantity, 0),
    tracking: shipments?.[0] ? { number: shipments[0].tracking_number, url: shipments[0].tracking_url, carrier: shipments[0].carrier } : null,
  }));
}

export interface OrderFilters {
  tab?: string;
  q?: string;
  status?: string;
  payment?: string;
  fulfillment?: string;
  from?: string;
  to?: string;
  page?: number;
}

export const PAGE_SIZE = 50;

export async function listOrders(f: OrderFilters, limit = PAGE_SIZE) {
  let q = createAdminClient().from("orders").select(SELECT, { count: "exact" }).order("created_at", { ascending: false });
  const tab = f.tab ?? "attention";
  if (tab === "attention") {
    q = q.eq("payment_status", "paid").or("fulfillment_status.in.(failed,on_hold,awaiting_approval,queued,submitting),fulfillment_error.not.is.null");
  } else if (tab === "approval") {
    q = q.eq("fulfillment_status", "awaiting_approval");
  } else if (tab === "all") {
    q = q.neq("status", "pending_payment").neq("status", "expired");
  }
  if (f.status) q = q.eq("status", f.status);
  if (f.payment) q = q.eq("payment_status", f.payment);
  if (f.fulfillment) q = q.eq("fulfillment_status", f.fulfillment);
  if (f.from) q = q.gte("created_at", new Date(f.from).toISOString());
  if (f.to) q = q.lt("created_at", new Date(new Date(f.to).getTime() + 86400000).toISOString());
  if (f.q) {
    const term = f.q.trim().replace(/^#/, "");
    if (/^\d+$/.test(term)) q = q.eq("order_number", Number(term));
    else q = q.or(`email.ilike.%${term.replace(/[%_,()]/g, "")}%,customer_name.ilike.%${term.replace(/[%_,()]/g, "")}%`);
  }
  const page = Math.max(1, f.page ?? 1);
  q = q.range((page - 1) * limit, page * limit - 1);
  const { data, count, error } = await q;
  if (error) console.error("listOrders", error.message);
  return { orders: toOrderRows((data ?? []) as unknown as Raw[]), total: count ?? 0, page };
}

export async function recentOrders(limit = 8) {
  const { data } = await createAdminClient()
    .from("orders").select(SELECT).not("paid_at", "is", null).order("paid_at", { ascending: false }).limit(limit);
  return toOrderRows((data ?? []) as unknown as Raw[]);
}
