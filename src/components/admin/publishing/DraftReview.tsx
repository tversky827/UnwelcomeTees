"use client";
import { Input, Textarea } from "@/components/ui/Field";
import { Badge } from "@/components/ui/Badge";
import { MockupGallery } from "./MockupGallery";
import { ProfitSummary, VariantProfitTable } from "./VariantProfitTable";
import { TYPE_LABELS, type ProductWithProfit } from "./types";

export interface DraftEdit {
  title: string;
  description: string;
  prices: Record<string, string>;
}

/** Review one generated draft: real Printify mockups, costs and per-variant profit. */
export function DraftReview({ product, edit, onEdit }: { product: ProductWithProfit; edit: DraftEdit; onEdit: (e: DraftEdit) => void }) {
  const setAll = (value: string) => {
    const prices: Record<string, string> = {};
    for (const v of product.product_variants) prices[v.id] = value;
    onEdit({ ...edit, prices });
  };
  return (
    <div className="admin-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <Badge tone="warn">Draft</Badge>
          <span className="text-sm text-fog">{TYPE_LABELS[product.product_type] ?? product.product_type}</span>
        </div>
        <ProfitSummary variants={product.product_variants} />
      </div>
      <div className="grid gap-5 p-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <MockupGallery images={product.product_images} />
        <div className="min-w-0 space-y-3">
          <label className="block"><span className="label mb-1.5 block text-fog">Title</span>
            <Input value={edit.title} onChange={(e) => onEdit({ ...edit, title: e.target.value })} maxLength={140} />
          </label>
          <label className="block"><span className="label mb-1.5 block text-fog">Description</span>
            <Textarea value={edit.description} onChange={(e) => onEdit({ ...edit, description: e.target.value })} rows={4} />
          </label>
          <div className="flex items-center gap-2 text-xs text-ash">
            <span>Set every variant to $</span>
            <input inputMode="decimal" placeholder="34.99" className="w-20 rounded-sm border border-white/15 bg-ink px-1.5 py-1 text-bone"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setAll((e.target as HTMLInputElement).value); } }} aria-label="Set all variant prices" />
            <span>(Enter)</span>
          </div>
          <VariantProfitTable
            variants={product.product_variants}
            prices={edit.prices}
            onPriceChange={(id, value) => onEdit({ ...edit, prices: { ...edit.prices, [id]: value } })}
            compact
          />
        </div>
      </div>
    </div>
  );
}

export function changedPrices(product: ProductWithProfit, edit: DraftEdit): Record<string, number> | undefined {
  const out: Record<string, number> = {};
  for (const v of product.product_variants) {
    const raw = edit.prices[v.id];
    if (raw === undefined) continue;
    const cents = Math.round(Number(raw) * 100);
    if (Number.isFinite(cents) && cents >= 100 && cents !== v.price_cents) out[v.id] = cents;
  }
  return Object.keys(out).length ? out : undefined;
}
