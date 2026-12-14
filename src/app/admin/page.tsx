import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Section, StatCard } from "@/components/admin/ui";
import { ButtonLink } from "@/components/ui/Button";
import { MoneyLineChart, RankBars } from "@/components/admin/ops/charts";
import { OrderRowsTable } from "@/components/admin/ops/OrderRowsTable";
import { formatMoney } from "@/lib/money";
import {
  daysAgoUtc, reportCollections, reportDaily, reportDesigns, reportOverview, startOfMonthUtc, startOfTodayUtc, tomorrowIso,
} from "@/lib/admin/reports";
import { recentOrders } from "@/lib/admin/orders";
import { integrationFlags, SETUP_STEPS } from "@/lib/admin/integrations";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

export default async function AdminOverview() {
  const db = createAdminClient();
  const to = tomorrowIso();
  const from30 = daysAgoUtc(29);
  const [today, month, d30, daily, designs, collections, recent, productCount, orderCount, problems, deadJobs, errors] = await Promise.all([
    reportOverview(startOfTodayUtc(), to),
    reportOverview(startOfMonthUtc(), to),
    reportOverview(from30, to),
    reportDaily(from30, to),
    reportDesigns(from30, to),
    reportCollections(from30, to),
    recentOrders(8),
    db.from("products").select("id", { count: "exact", head: true }).eq("status", "active"),
    db.from("orders").select("id", { count: "exact", head: true }).not("paid_at", "is", null),
    db.from("orders")
      .select("id, order_number, fulfillment_status, fulfillment_error, email, updated_at")
      .eq("payment_status", "paid")
      .or("fulfillment_status.in.(failed,on_hold,awaiting_approval),fulfillment_error.not.is.null")
      .order("updated_at", { ascending: false })
      .limit(10),
    db.from("fulfillment_jobs").select("id, order_id, kind, last_error, updated_at").eq("status", "dead").order("updated_at", { ascending: false }).limit(5),
    db.from("app_logs").select("id, scope, message, created_at").eq("level", "error").gte("created_at", daysAgoUtc(7)).order("created_at", { ascending: false }).limit(5),
  ]);

  const flags = integrationFlags();
  const missing = SETUP_STEPS.filter((s) => !flags[s.key]);
  const problemOrders = problems.data ?? [];
  const awaiting = problemOrders.filter((o) => o.fulfillment_status === "awaiting_approval" && !o.fulfillment_error);
  const broken = problemOrders.filter((o) => o.fulfillment_status !== "awaiting_approval" || o.fulfillment_error);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Everything that matters today. Revenue excludes tax and refunds; profit subtracts Printify production, shipping and Stripe fees."
        actions={<><ButtonLink href="/admin/quick-publish" variant="signal">Quick publish</ButtonLink><ButtonLink href="/admin/orders" variant="secondary">Orders</ButtonLink></>}
      />

      {missing.some((m) => m.required) && (
        <Section title="Finish setup">
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {missing.map((m) => (
              <li key={m.key} className="flex items-start gap-2">
                <span className={m.required ? "text-warn" : "text-ash"}>{m.required ? "!" : "·"}</span>
                <span className="text-fog">{m.label}{!m.required && <span className="text-ash"> (optional)</span>}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ash">Set these as environment variables (see <code>.env.example</code> and docs/INTEGRATIONS.md), then check <Link href="/admin/settings" className="underline">Settings → Integrations</Link>.</p>
        </Section>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Revenue today" value={formatMoney(today.revenue_cents)} sub={`${today.orders} order${today.orders === 1 ? "" : "s"}`} />
        <StatCard label="Revenue this month" value={formatMoney(month.revenue_cents)} sub={`${month.orders} orders`} />
        <StatCard label="Est. profit (month)" value={formatMoney(month.profit_cents)} tone={month.profit_cents < 0 ? "bad" : undefined}
          sub={month.revenue_cents ? `${((month.profit_cents / month.revenue_cents) * 100).toFixed(0)}% margin` : "—"} />
        <StatCard label="Avg order value" value={formatMoney(d30.aov_cents)} sub="last 30 days" />
        <StatCard label="Total orders" value={(orderCount.count ?? 0).toLocaleString()} sub="all time, paid" />
        <StatCard label="Active products" value={(productCount.count ?? 0).toLocaleString()} sub={<Link href="/admin/products" className="hover:text-bone">manage →</Link>} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Section title="Revenue & profit · last 30 days" className="xl:col-span-2">
          <MoneyLineChart
            labels={daily.map((d) => String(d.day).slice(0, 10))}
            series={[
              { name: "Revenue", values: daily.map((d) => d.revenue_cents) },
              { name: "Profit", values: daily.map((d) => d.profit_cents) },
            ]}
          />
        </Section>

        <Section title="Fulfillment problems" actions={<Link href="/admin/orders" className="label text-ash hover:text-bone">All →</Link>}>
          {!broken.length && !awaiting.length && !(deadJobs.data ?? []).length && !(errors.data ?? []).length ? (
            <p className="py-6 text-center text-sm text-ash">Nothing on fire. Suspicious, but fine.</p>
          ) : (
            <div className="space-y-4 text-sm">
              {awaiting.length > 0 && (
                <Link href="/admin/orders?tab=approval" className="flex items-center justify-between rounded-sm border border-warn/30 bg-warn/5 px-3 py-2 hover:bg-warn/10">
                  <span className="text-warn">{awaiting.length} order{awaiting.length === 1 ? "" : "s"} awaiting approval</span>
                  <span className="label text-warn">Review →</span>
                </Link>
              )}
              {broken.map((o) => (
                <Link key={o.id} href={`/admin/orders/${o.id}`} className="block rounded-sm border border-bad/30 bg-bad/5 px-3 py-2 hover:bg-bad/10">
                  <div className="flex justify-between"><span className="font-mono">#{o.order_number}</span><span className="label text-bad">{o.fulfillment_status.replace(/_/g, " ")}</span></div>
                  {o.fulfillment_error && <div className="mt-1 truncate text-xs text-red-200/80">{o.fulfillment_error}</div>}
                </Link>
              ))}
              {(deadJobs.data ?? []).map((j) => (
                <Link key={j.id} href={`/admin/orders/${j.order_id}`} className="block rounded-sm border border-white/10 px-3 py-2 hover:bg-white/5">
                  <div className="label text-bad">Dead job · {j.kind.replace(/_/g, " ")}</div>
                  <div className="mt-1 truncate text-xs text-ash">{j.last_error}</div>
                </Link>
              ))}
              {(errors.data ?? []).length > 0 && (
                <div>
                  <div className="label mb-1 text-ash">Recent errors</div>
                  {(errors.data ?? []).map((e) => (
                    <div key={e.id} className="truncate text-xs text-fog" title={e.message}><span className="text-ash">{e.scope}:</span> {e.message}</div>
                  ))}
                  <Link href="/admin/logs?level=error" className="label mt-1 inline-block text-ash hover:text-bone">View logs →</Link>
                </div>
              )}
            </div>
          )}
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Best-selling designs · 30d (profit)" actions={<Link href="/admin/analytics" className="label text-ash hover:text-bone">Analytics →</Link>}>
          <RankBars rows={designs.filter((d) => d.units > 0).slice(0, 6).map((d) => ({ label: `${d.title} · ${d.units} sold`, value: d.profit_cents, href: `/admin/designs/${d.design_id}` }))} />
        </Section>
        <Section title="Best-performing collections · 30d (revenue)">
          <RankBars rows={collections.filter((c) => c.revenue_cents > 0).slice(0, 6).map((c) => ({ label: c.title, value: c.revenue_cents }))} />
        </Section>
      </div>

      <Section title="Recent orders" actions={<Link href="/admin/orders?tab=all" className="label text-ash hover:text-bone">All orders →</Link>}>
        <OrderRowsTable orders={recent} compact />
      </Section>
    </div>
  );
}
