"use client";
import { formatMoney, formatPercent } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { VariantWithProfit } from "./types";

/**
 * Per-variant economics. Shipping column makes clear who pays: customer
 * (charged at checkout) vs business (subsidy eats into profit).
 */
export function VariantProfitTable({ variants, prices, onPriceChange, enabled, onToggle, compact }: {
  variants: VariantWithProfit[];
  prices?: Record<string, string>;
  onPriceChange?: (variantId: string, value: string) => void;
  enabled?: Record<string, boolean>;
  onToggle?: (variantId: string, on: boolean) => void;
  compact?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-xs [&_td]:border-t [&_td]:border-white/5 [&_td]:px-2 [&_td]:py-1.5 [&_th]:label [&_th]:px-2 [&_th]:py-1.5 [&_th]:!text-[10px] [&_th]:font-normal [&_th]:text-ash">
        <thead>
          <tr>
            {onToggle && <th>On</th>}
            <th>Variant</th>
            <th className="text-right">Cost</th>
            <th className="text-right">Price</th>
            <th className="text-right">Ship cost</th>
            <th>Shipping paid by</th>
            <th className="text-right">Fees</th>
            <th className="text-right">Net profit</th>
            <th className="text-right">Margin</th>
          </tr>
        </thead>
        <tbody>
          {variants.map((v) => {
            const p = v.profit;
            const priceStr = prices?.[v.id];
            const edited = priceStr !== undefined && Math.round(Number(priceStr) * 100) !== v.price_cents;
            const live = edited && Number.isFinite(Number(priceStr)) ? liveProfit(v, Math.round(Number(priceStr) * 100)) : null;
            const net = live?.net ?? p.netProfitCents;
            const margin = live?.margin ?? p.marginPercent;
            const isOn = enabled ? enabled[v.id] ?? v.is_enabled : v.is_enabled;
            return (
              <tr key={v.id} className={cn(!isOn && "opacity-40")}>
                {onToggle && (
                  <td><input type="checkbox" className="accent-signal" checked={isOn} onChange={(e) => onToggle(v.id, e.target.checked)} aria-label={`Enable ${v.title}`} /></td>
                )}
                <td className="whitespace-nowrap">
                  {v.color_hex && <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full border border-white/20 align-middle" style={{ background: v.color_hex }} />}
                  {v.title}
                  {!v.is_available && <span className="ml-1 text-bad">(out of stock)</span>}
                </td>
                <td className="text-right tabular-nums text-ash">{formatMoney(v.cost_cents)}</td>
                <td className="text-right">
                  {onPriceChange ? (
                    <input
                      inputMode="decimal"
                      value={priceStr ?? (v.price_cents / 100).toFixed(2)}
                      onChange={(e) => onPriceChange(v.id, e.target.value)}
                      className={cn("w-20 rounded-sm border bg-ink px-1.5 py-1 text-right tabular-nums", edited ? "border-signal" : "border-white/15")}
                      aria-label={`Price for ${v.title}`}
                    />
                  ) : (
                    <span className="tabular-nums">{formatMoney(v.price_cents)}</span>
                  )}
                </td>
                <td className="text-right tabular-nums text-ash">{formatMoney(p.shippingCostCents)}</td>
                <td>
                  <ShippingPaidBy paidBy={p.shippingPaidBy} subsidy={p.shippingSubsidyCents} compact={compact} />
                </td>
                <td className="text-right tabular-nums text-ash">{formatMoney(live?.fee ?? p.processingFeeCents)}</td>
                <td className={cn("text-right font-bold tabular-nums", net < 0 ? "text-bad" : net < 500 ? "text-warn" : "text-ok")}>{formatMoney(net)}</td>
                <td className="text-right tabular-nums text-fog">{formatPercent(margin)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ShippingPaidBy({ paidBy, subsidy, compact }: { paidBy: "customer" | "business" | "split"; subsidy: number; compact?: boolean }) {
  if (paidBy === "customer") return <span className="text-ok">Customer{subsidy < 0 && !compact ? ` (+${formatMoney(-subsidy)})` : ""}</span>;
  if (paidBy === "business") return <span className="text-warn">Business −{formatMoney(subsidy)}</span>;
  return <span className="text-warn">Split · you cover {formatMoney(subsidy)}</span>;
}

/**
 * Re-estimate profit for an edited price by scaling known components:
 * the fee rate is derived from the existing breakdown.
 */
function liveProfit(v: VariantWithProfit, priceCents: number) {
  const p = v.profit;
  const pctRate = p.customerPaysCents > 0 ? Math.max(0, (p.processingFeeCents - 30) / p.customerPaysCents) : 0.029;
  const customerPays = priceCents - p.discountCents + p.customerShippingCents;
  const fee = Math.round(customerPays * pctRate) + 30;
  const net = customerPays - fee - p.productionCostCents - p.shippingCostCents;
  return { net, fee, margin: customerPays > 0 ? (net / customerPays) * 100 : 0 };
}

export function ProfitSummary({ variants }: { variants: VariantWithProfit[] }) {
  const on = variants.filter((v) => v.is_enabled);
  if (!on.length) return null;
  const nets = on.map((v) => v.profit.netProfitCents);
  const prices = on.map((v) => v.price_cents);
  const paidBy = new Set(on.map((v) => v.profit.shippingPaidBy));
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ash">
      <span>Price <b className="text-bone">{formatMoney(Math.min(...prices))}{Math.max(...prices) !== Math.min(...prices) ? `–${formatMoney(Math.max(...prices))}` : ""}</b></span>
      <span>Net profit <b className={Math.min(...nets) < 0 ? "text-bad" : "text-ok"}>{formatMoney(Math.min(...nets))}{Math.max(...nets) !== Math.min(...nets) ? `–${formatMoney(Math.max(...nets))}` : ""}</b> / order</span>
      <span>Shipping paid by <b className={paidBy.has("customer") && paidBy.size === 1 ? "text-ok" : "text-warn"}>{[...paidBy].join(" / ")}</b></span>
    </div>
  );
}
