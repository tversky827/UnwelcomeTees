import Link from "next/link";
import { PageHeader, Section, StatCard } from "@/components/admin/ui";
import { Badge } from "@/components/ui/Badge";
import { Funnel, MoneyLineChart, RankBars } from "@/components/admin/ops/charts";
import { CsvButton } from "@/components/admin/ops/CsvButton";
import { RangeFilter } from "@/components/admin/ops/RangeFilter";
import { parseRange } from "@/lib/analytics/server";
import {
  designVerdict, reportCollections, reportDaily, reportDesigns, reportFunnel, reportOverview, reportProducts, reportReferrals, type Verdict,
} from "@/lib/admin/reports";
import { formatMoney, formatPercent } from "@/lib/money";

export const dynamic = "force-dynamic";
export const metadata = { title: "Analytics" };

const VERDICT: Record<Verdict, { label: string; tone: "ok" | "neutral" | "info" | "bad" }> = {
  invest: { label: "Invest more", tone: "ok" },
  keep: { label: "Keep", tone: "neutral" },
  watch: { label: "Too early", tone: "info" },
  discontinue: { label: "Consider discontinuing", tone: "bad" },
};

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { from, to, preset } = parseRange(sp);
  const [overview, daily, products, designs, collections, funnel, referrals] = await Promise.all([
    reportOverview(from, to),
    reportDaily(from, to),
    reportProducts(from, to),
    reportDesigns(from, to),
    reportCollections(from, to),
    reportFunnel(from, to),
    reportReferrals(from, to),
  ]);

  const sessions = (t: string) => funnel.find((f) => f.event_type === t)?.sessions ?? 0;
  const viewSessions = sessions("product_view");
  const purchaseSessions = sessions("purchase");
  const conversion = viewSessions ? (purchaseSessions / viewSessions) * 100 : 0;
  const margin = overview.revenue_cents ? (overview.profit_cents / overview.revenue_cents) * 100 : 0;
  const rangeLabel = `${new Date(from).toLocaleDateString()} – ${new Date(new Date(to).getTime() - 86400000).toLocaleDateString()}`;
  const tag = preset === "custom" ? `${sp.from}_${sp.to}` : preset;

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description={`Which designs and niches actually make money. ${rangeLabel}.`} />
      <RangeFilter active={preset} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Revenue" value={formatMoney(overview.revenue_cents)} sub={overview.refunds_cents ? `${formatMoney(overview.refunds_cents)} refunded` : "net of refunds & tax"} />
        <StatCard label="Est. profit" value={formatMoney(overview.profit_cents)} sub={`${formatPercent(margin, 0)} margin`} tone={overview.profit_cents < 0 ? "bad" : undefined} />
        <StatCard label="Orders" value={overview.orders.toLocaleString()} sub={`${overview.units} units`} />
        <StatCard label="Avg order value" value={formatMoney(overview.aov_cents)} />
        <StatCard label="Conversion" value={formatPercent(conversion)} sub={`${purchaseSessions} of ${viewSessions} viewing sessions`} />
        <StatCard label="Repeat customers" value={overview.repeat_customers.toLocaleString()} sub={`of ${overview.customers} customers`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Section title="Revenue & profit by day" className="xl:col-span-2"
          actions={<CsvButton filename={`daily-${tag}.csv`} rows={daily.map((d) => ({ day: String(d.day).slice(0, 10), orders: d.orders, revenue: (d.revenue_cents / 100).toFixed(2), profit: (d.profit_cents / 100).toFixed(2) }))} />}>
          <MoneyLineChart labels={daily.map((d) => String(d.day).slice(0, 10))}
            series={[{ name: "Revenue", values: daily.map((d) => d.revenue_cents) }, { name: "Profit", values: daily.map((d) => d.profit_cents) }]} />
        </Section>
        <Section title="Funnel">
          <Funnel steps={[
            { label: "Product views", value: viewSessions },
            { label: "Add to cart", value: sessions("add_to_cart") },
            { label: "Checkout", value: sessions("begin_checkout") },
            { label: "Purchase", value: purchaseSessions },
          ]} />
        </Section>
      </div>

      <Section title="Designs — where to invest"
        actions={<CsvButton filename={`designs-${tag}.csv`} rows={designs.map((d) => ({ design: d.title, products: d.products, views: d.views, add_to_carts: d.add_to_carts, units: d.units, revenue: (d.revenue_cents / 100).toFixed(2), profit: (d.profit_cents / 100).toFixed(2), conversion_pct: d.conversion_rate, verdict: VERDICT[designVerdict(d)].label }))} />}>
        <p className="mb-4 text-xs leading-relaxed text-ash">
          <strong className="text-fog">How verdicts work:</strong> <em>Invest more</em> = profitable and converting ≥ 2% of viewers, or 5+ units sold —
          make more products/colors from it and push it on social. <em>Consider discontinuing</em> = 150+ views with zero sales, or 400+ views converting under 0.5%.
          <em> Too early</em> = under 50 views; promote it before judging. Everything else is <em>Keep</em>. Conversion = orders ÷ product views in the range.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="label text-ash [&>th]:px-3 [&>th]:py-2 [&>th]:font-normal">
              <th>Design</th><th className="text-right">Products</th><th className="text-right">Views</th><th className="text-right">Add to cart</th>
              <th className="text-right">Units</th><th className="text-right">Revenue</th><th className="text-right">Profit</th><th className="text-right">Conv.</th><th>Verdict</th>
            </tr></thead>
            <tbody>
              {designs.map((d) => {
                const v = VERDICT[designVerdict(d)];
                return (
                  <tr key={d.design_id} className="border-t border-white/5 [&>td]:px-3 [&>td]:py-2">
                    <td><Link href={`/admin/designs/${d.design_id}`} className="hover:text-signal">{d.title}</Link></td>
                    <td className="text-right tabular-nums">{d.products}</td>
                    <td className="text-right tabular-nums">{d.views.toLocaleString()}</td>
                    <td className="text-right tabular-nums">{d.add_to_carts.toLocaleString()}</td>
                    <td className="text-right tabular-nums">{d.units}</td>
                    <td className="text-right tabular-nums">{formatMoney(d.revenue_cents)}</td>
                    <td className={`text-right tabular-nums ${d.profit_cents < 0 ? "text-bad" : ""}`}>{formatMoney(d.profit_cents)}</td>
                    <td className="text-right tabular-nums">{formatPercent(d.conversion_rate)}</td>
                    <td><Badge tone={v.tone}>{v.label}</Badge></td>
                  </tr>
                );
              })}
              {!designs.length && <tr><td colSpan={9} className="py-8 text-center text-ash">No designs yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Products"
        actions={<CsvButton filename={`products-${tag}.csv`} rows={products.map((p) => ({ product: p.title, type: p.product_type, status: p.status, views: p.views, add_to_carts: p.add_to_carts, units: p.units, orders: p.orders, revenue: (p.revenue_cents / 100).toFixed(2), profit: (p.profit_cents / 100).toFixed(2), conversion_pct: p.conversion_rate }))} />}>
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="sticky top-0 bg-charcoal"><tr className="label text-ash [&>th]:px-3 [&>th]:py-2 [&>th]:font-normal">
              <th>Product</th><th>Type</th><th className="text-right">Views</th><th className="text-right">ATC</th><th className="text-right">ATC rate</th>
              <th className="text-right">Units</th><th className="text-right">Revenue</th><th className="text-right">Profit</th><th className="text-right">Conv.</th>
            </tr></thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.product_id} className="border-t border-white/5 [&>td]:px-3 [&>td]:py-2">
                  <td className="max-w-[280px] truncate"><Link href={`/admin/products/${p.product_id}`} className="hover:text-signal">{p.title}</Link>{p.status !== "active" && <span className="ml-2 text-xs text-ash">({p.status})</span>}</td>
                  <td className="text-xs text-ash">{p.product_type.replace(/_/g, " ")}</td>
                  <td className="text-right tabular-nums">{p.views.toLocaleString()}</td>
                  <td className="text-right tabular-nums">{p.add_to_carts}</td>
                  <td className="text-right tabular-nums">{p.views ? formatPercent((p.add_to_carts / p.views) * 100) : "—"}</td>
                  <td className="text-right tabular-nums">{p.units}</td>
                  <td className="text-right tabular-nums">{formatMoney(p.revenue_cents)}</td>
                  <td className={`text-right tabular-nums ${p.profit_cents < 0 ? "text-bad" : ""}`}>{formatMoney(p.profit_cents)}</td>
                  <td className="text-right tabular-nums">{formatPercent(p.conversion_rate)}</td>
                </tr>
              ))}
              {!products.length && <tr><td colSpan={9} className="py-8 text-center text-ash">No product data in this range.</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Collections · revenue"
          actions={<CsvButton filename={`collections-${tag}.csv`} rows={collections.map((c) => ({ collection: c.title, products: c.products, views: c.views, units: c.units, revenue: (c.revenue_cents / 100).toFixed(2), profit: (c.profit_cents / 100).toFixed(2) }))} />}>
          <RankBars rows={collections.map((c) => ({ label: `${c.title} · ${c.units} sold · ${formatMoney(c.profit_cents)} profit`, value: c.revenue_cents }))} />
        </Section>
        <Section title="Traffic sources (referral code / UTM source)"
          actions={<CsvButton filename={`sources-${tag}.csv`} rows={referrals.map((r) => ({ source: r.code, orders: r.orders, revenue: (r.revenue_cents / 100).toFixed(2), profit: (r.profit_cents / 100).toFixed(2) }))} />}>
          <RankBars rows={referrals.map((r) => ({ label: `${r.code} · ${r.orders} orders`, value: r.revenue_cents }))} />
        </Section>
      </div>
    </div>
  );
}
