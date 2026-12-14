import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { Container, PageTitle } from "@/components/store/Section";
import { StatusBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { formatMoney } from "@/lib/money";
import type { Order } from "@/lib/types";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/account");
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("id, order_number, status, fulfillment_status, total_cents, currency, created_at, paid_at, order_items(id, quantity)")
    .neq("status", "pending_payment")
    .neq("status", "expired")
    .order("created_at", { ascending: false })
    .limit(100);
  const orders = (data ?? []) as (Pick<Order, "id" | "order_number" | "status" | "fulfillment_status" | "total_cents" | "currency" | "created_at" | "paid_at"> & { order_items: { quantity: number }[] })[];

  return (
    <Container>
      <PageTitle eyebrow={user.email ?? "Account"} title="Your orders" />
      {error === "not_admin" && <p className="mt-6 text-sm text-bad">That area is admin-only.</p>}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        {user.role === "admin" && <ButtonLink href="/admin" variant="signal" size="sm">Admin dashboard</ButtonLink>}
        <form action="/auth/signout" method="post"><button className="label text-ash hover:text-bone">Sign out</button></form>
      </div>
      {orders.length === 0 ? (
        <div className="py-20 text-center">
          <p className="display text-4xl">No orders yet.</p>
          <p className="mt-2 text-ash">Orders placed with {user.email} will show up here.</p>
          <ButtonLink href="/shop" className="mt-6">Fix that</ButtonLink>
        </div>
      ) : (
        <ul className="mt-10 divide-y divide-white/10 border-y border-white/10">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/account/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-4 py-5 hover:bg-white/[0.02]">
                <div>
                  <div className="display text-3xl">#{o.order_number}</div>
                  <div className="text-sm text-ash">{new Date(o.paid_at ?? o.created_at).toLocaleDateString("en-US", { dateStyle: "medium" })} · {o.order_items.reduce((s, i) => s + i.quantity, 0)} item(s)</div>
                </div>
                <div className="flex items-center gap-4">
                  <StatusBadge status={o.status} />
                  <span className="tabular-nums">{formatMoney(o.total_cents, o.currency)}</span>
                  <span className="label text-ash">View →</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
