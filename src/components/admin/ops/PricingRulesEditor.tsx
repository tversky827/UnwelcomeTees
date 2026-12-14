"use client";
import { useMemo, useState } from "react";
import { Section } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { calculateRetailPrice, PRODUCT_TYPES, profitBreakdown, type Rounding } from "@/lib/pricing";
import type { PricingRule, StoreSettings } from "@/lib/types";

type Row = { id?: string; product_type: string; label: string; target: string; min: string; rounding: Rounding; sort_order: number };
const toRow = (r: PricingRule): Row => ({ id: r.id, product_type: r.product_type, label: r.label, target: (r.target_profit_cents / 100).toFixed(2), min: (r.min_price_cents / 100).toFixed(2), rounding: r.rounding, sort_order: r.sort_order });

export function PricingRulesEditor({ initial, settings }: { initial: PricingRule[]; settings: StoreSettings }) {
  const [rows, setRows] = useState<Row[]>(initial.map(toRow));
  const [deleted, setDeleted] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [exType, setExType] = useState(initial[0]?.product_type ?? "tshirt");
  const [exCost, setExCost] = useState("12.00");
  const [exShip, setExShip] = useState("4.75");

  const update = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const unused = PRODUCT_TYPES.filter((t) => !rows.some((r) => r.product_type === t.value));

  async function save() {
    setBusy(true);
    try {
      const { rules } = await api<{ rules: PricingRule[] }>("/api/admin/settings", {
        method: "PATCH",
        json: {
          rules: rows.map((r, i) => ({ ...(r.id ? { id: r.id } : {}), product_type: r.product_type, label: r.label, target_profit_cents: dollarsToCents(r.target), min_price_cents: dollarsToCents(r.min || "0"), rounding: r.rounding, sort_order: r.sort_order || i + 1 })),
          deleteRuleIds: deleted,
        },
      });
      setRows(rules.map(toRow));
      setDeleted([]);
      toast("Pricing rules saved. Existing product prices are unchanged — reprice from each product page.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const example = useMemo(() => {
    const rule = rows.find((r) => r.product_type === exType);
    if (!rule) return null;
    const base = {
      costCents: dollarsToCents(exCost || "0"), shippingCostCents: dollarsToCents(exShip || "0"),
      feePercent: Number(settings.stripe_fee_percent), feeFixedCents: settings.stripe_fee_fixed_cents,
      shippingMode: settings.shipping_mode, flatShippingCents: settings.flat_shipping_cents, freeShippingThresholdCents: settings.free_shipping_threshold_cents,
      discountBufferPercent: Number(settings.default_discount_buffer_percent),
    };
    const price = calculateRetailPrice({ ...base, targetProfitCents: dollarsToCents(rule.target || "0"), minPriceCents: dollarsToCents(rule.min || "0"), rounding: rule.rounding });
    return { price, b: profitBreakdown(price, base) };
  }, [rows, exType, exCost, exShip, settings]);

  return (
    <Section title="Pricing rules" actions={<Button size="sm" loading={busy} onClick={save}>Save rules</Button>}>
      <p className="mb-4 text-xs text-ash">Quick Publish uses these to suggest a retail price: enough to cover production, shipping you absorb and Stripe fees, plus your target profit per single-item order. Uses the saved shipping/fee settings above.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="label text-left text-ash"><th className="pb-2 font-normal">Type</th><th className="pb-2 font-normal">Label</th><th className="pb-2 font-normal">Target profit ($)</th><th className="pb-2 font-normal">Min. price ($)</th><th className="pb-2 font-normal">Ends in</th><th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id ?? `new-${i}`} className="border-t border-white/5">
                <td className="py-2 pr-2 font-mono text-xs text-fog">{r.product_type}</td>
                <td className="py-2 pr-2"><Input aria-label="Label" value={r.label} onChange={(e) => update(i, { label: e.target.value })} /></td>
                <td className="py-2 pr-2"><Input aria-label="Target profit" inputMode="decimal" value={r.target} onChange={(e) => update(i, { target: e.target.value })} /></td>
                <td className="py-2 pr-2"><Input aria-label="Minimum price" inputMode="decimal" value={r.min} onChange={(e) => update(i, { min: e.target.value })} /></td>
                <td className="py-2 pr-2">
                  <Select aria-label="Rounding" value={r.rounding} onChange={(e) => update(i, { rounding: e.target.value as Rounding })}>
                    <option value="99">.99</option><option value="00">.00</option><option value="50">.50</option><option value="none">exact</option>
                  </Select>
                </td>
                <td className="py-2 text-right">
                  <button className="label text-ash hover:text-bad" onClick={() => { if (r.id) setDeleted((d) => [...d, r.id!]); setRows((x) => x.filter((_, j) => j !== i)); }} aria-label={`Delete ${r.label}`}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unused.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <Select className="w-auto" aria-label="Add product type" defaultValue="" onChange={(e) => {
            const t = PRODUCT_TYPES.find((p) => p.value === e.target.value);
            if (t) setRows((r) => [...r, { product_type: t.value, label: `${t.label}s`, target: "12.00", min: "0", rounding: "99", sort_order: r.length + 1 }]);
            e.target.value = "";
          }}>
            <option value="" disabled>+ Add rule for…</option>
            {unused.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </div>
      )}

      <div className="mt-6 rounded-sm border border-white/10 p-4">
        <div className="label mb-3 text-fog">Try it</div>
        <div className="flex flex-wrap items-end gap-3">
          <div><Label htmlFor="ex-t">Type</Label><Select id="ex-t" className="w-auto" value={exType} onChange={(e) => setExType(e.target.value)}>{rows.map((r) => <option key={r.product_type} value={r.product_type}>{r.label}</option>)}</Select></div>
          <div className="w-32"><Label htmlFor="ex-c">Production cost ($)</Label><Input id="ex-c" inputMode="decimal" value={exCost} onChange={(e) => setExCost(e.target.value)} /></div>
          <div className="w-32"><Label htmlFor="ex-s">Provider shipping ($)</Label><Input id="ex-s" inputMode="decimal" value={exShip} onChange={(e) => setExShip(e.target.value)} /></div>
        </div>
        {example && (
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
            <dt className="text-ash">Suggested price</dt><dd className="font-bold">{formatMoney(example.price)}</dd>
            <dt className="text-ash">Customer pays shipping</dt><dd>{formatMoney(example.b.customerShippingCents)}</dd>
            <dt className="text-ash">Stripe fee</dt><dd>−{formatMoney(example.b.processingFeeCents)}</dd>
            <dt className="text-ash">You absorb shipping</dt><dd>{example.b.shippingSubsidyCents > 0 ? `−${formatMoney(example.b.shippingSubsidyCents)}` : "$0.00"}</dd>
            <dt className="text-ash">Net profit / order</dt><dd className={example.b.netProfitCents >= 0 ? "text-ok" : "text-bad"}>{formatMoney(example.b.netProfitCents)}</dd>
            <dt className="text-ash">Margin</dt><dd>{example.b.marginPercent.toFixed(1)}%</dd>
          </dl>
        )}
        <p className="mt-3 text-xs text-ash">Enter a real blueprint&apos;s cost from the Catalog page. Quick Publish does this automatically per variant.</p>
      </div>
    </Section>
  );
}
