import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export interface OverviewRow {
  revenue_cents: number; gross_sales_cents: number; refunds_cents: number; orders: number; units: number;
  profit_cents: number; aov_cents: number; customers: number; repeat_customers: number;
}
export interface DailyRow { day: string; revenue_cents: number; orders: number; profit_cents: number }
export interface ProductReportRow {
  product_id: string; title: string; slug: string; design_id: string | null; product_type: string; status: string;
  views: number; add_to_carts: number; units: number; orders: number; revenue_cents: number; profit_cents: number; conversion_rate: number;
}
export interface DesignReportRow {
  design_id: string; title: string; products: number; views: number; add_to_carts: number; units: number;
  revenue_cents: number; profit_cents: number; conversion_rate: number;
}
export interface CollectionReportRow {
  collection_id: string; title: string; slug: string; products: number; views: number; units: number; revenue_cents: number; profit_cents: number;
}
export interface FunnelRow { event_type: string; events: number; sessions: number }
export interface ReferralRow { code: string; orders: number; revenue_cents: number; profit_cents: number }

const EMPTY_OVERVIEW: OverviewRow = {
  revenue_cents: 0, gross_sales_cents: 0, refunds_cents: 0, orders: 0, units: 0, profit_cents: 0, aov_cents: 0, customers: 0, repeat_customers: 0,
};

/** Postgres bigint/numeric come back as strings or numbers; coerce everything numeric. */
function num<T extends object>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && !k.endsWith("_id") && k !== "title" && k !== "slug" && k !== "code" ? Number(v) : v;
  }
  return out as T;
}

async function rpc<T extends object>(fn: string, from: string, to: string): Promise<T[]> {
  const { data, error } = await createAdminClient().rpc(fn, { p_from: from, p_to: to });
  if (error) {
    console.error(`${fn}:`, error.message);
    return [];
  }
  return ((data ?? []) as T[]).map(num);
}

export async function reportOverview(from: string, to: string): Promise<OverviewRow> {
  const rows = await rpc<OverviewRow>("report_overview", from, to);
  return rows[0] ?? EMPTY_OVERVIEW;
}
export const reportDaily = (from: string, to: string) => rpc<DailyRow>("report_daily", from, to);
export const reportProducts = (from: string, to: string) => rpc<ProductReportRow>("report_products", from, to);
export const reportDesigns = (from: string, to: string) => rpc<DesignReportRow>("report_designs", from, to);
export const reportCollections = (from: string, to: string) => rpc<CollectionReportRow>("report_collections", from, to);
export const reportFunnel = (from: string, to: string) => rpc<FunnelRow>("report_funnel", from, to);
export const reportReferrals = (from: string, to: string) => rpc<ReferralRow>("report_referrals", from, to);

export type Verdict = "invest" | "keep" | "watch" | "discontinue";

/**
 * Design verdict heuristic (shown in the UI with this explanation):
 *  - invest:      profitable and converting >= 2% of viewers, or 5+ units sold
 *  - discontinue: 150+ views with zero sales, or 400+ views converting < 0.5%
 *  - watch:       fewer than 50 views — not enough data to judge yet
 *  - keep:        everything else (selling, but not standing out)
 */
export function designVerdict(d: Pick<DesignReportRow, "views" | "units" | "profit_cents" | "conversion_rate">): Verdict {
  if ((d.profit_cents > 0 && d.conversion_rate >= 2) || d.units >= 5) return "invest";
  if ((d.views >= 150 && d.units === 0) || (d.views >= 400 && d.conversion_rate < 0.5)) return "discontinue";
  if (d.views < 50) return "watch";
  return "keep";
}

export function startOfTodayUtc() {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())).toISOString();
}
export function startOfMonthUtc() {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1)).toISOString();
}
export function daysAgoUtc(days: number) {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() - days)).toISOString();
}
export function tomorrowIso() {
  return new Date(Date.now() + 60_000).toISOString();
}
