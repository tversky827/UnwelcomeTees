"use client";
import { useState } from "react";
import { api } from "@/lib/fetcher";
import { toast } from "@/components/ui/Toast";
import { Button, Spinner } from "@/components/ui/Button";
import { Input, Select, Toggle } from "@/components/ui/Field";
import { formatMoney } from "@/lib/money";
import { ChipSelect, CollectionPicker } from "./CollectionPicker";
import { PlacementControls, PlacementPreview } from "./PlacementPreview";
import { printAreaFor, useCatalogVariants } from "./useCatalogVariants";
import { DEFAULT_PLACEMENT, swatchFor, TYPE_LABELS, dollars, type Collection, type Placement, type ProductTemplate } from "./types";

export interface TemplateDraft {
  id?: string;
  name: string;
  product_type: string;
  blueprint_id: number;
  print_provider_id: number;
  blueprint_title: string | null;
  print_provider_title: string | null;
  brand: string | null;
  model: string | null;
  print_position: string;
  placement: Placement;
  colors: string[];
  sizes: string[];
  default_collection_ids: string[];
  target_profit_cents: number | null;
  preview_image_url: string | null;
  is_active: boolean;
  sort_order: number;
}

export function draftFromTemplate(t: ProductTemplate): TemplateDraft {
  const { provider: _p, ...rest } = t;
  void _p;
  return { ...rest, placement: { ...DEFAULT_PLACEMENT, ...t.placement } };
}

/** Create/edit a reusable product template (blank + provider + defaults). */
export function TemplateForm({ initial, collections, onSaved, onCancel }: {
  initial: TemplateDraft;
  collections: Pick<Collection, "id" | "title">[];
  onSaved: (t: ProductTemplate) => void;
  onCancel?: () => void;
}) {
  const [t, setT] = useState<TemplateDraft>(initial);
  const [profit, setProfit] = useState(initial.target_profit_cents != null ? dollars(initial.target_profit_cents) : "");
  const [saving, setSaving] = useState(false);
  const { data, loading, error } = useCatalogVariants(t.blueprint_id, t.print_provider_id);
  const area = printAreaFor(data, t.print_position);
  const set = <K extends keyof TemplateDraft>(k: K, v: TemplateDraft[K]) => setT((prev) => ({ ...prev, [k]: v }));
  const us = data?.shipping.profile.US;

  async function save() {
    if (!t.name.trim()) return toast.error("Name the template");
    const cents = profit.trim() === "" ? null : Math.round(Number(profit) * 100);
    if (cents != null && (!Number.isFinite(cents) || cents < 0)) return toast.error("Target profit must be a positive number");
    setSaving(true);
    try {
      const { id, ...body } = t;
      const payload = { ...body, target_profit_cents: cents };
      const res = id
        ? await api<{ template: ProductTemplate }>(`/api/admin/templates/${id}`, { method: "PATCH", json: payload })
        : await api<{ template: ProductTemplate }>("/api/admin/templates", { method: "POST", json: payload });
      toast(id ? "Template saved" : "Template created — it's now in Quick Publish");
      onSaved(res.template);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="label mb-1.5 block text-fog">Template name</span>
          <Input value={t.name} onChange={(e) => set("name", e.target.value)} placeholder="Classic Tee — Black/White" autoFocus />
        </label>
        <label className="block"><span className="label mb-1.5 block text-fog">Product type (pricing rule)</span>
          <Select value={t.product_type} onChange={(e) => set("product_type", e.target.value)}>
            {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </label>
      </div>
      <div className="text-xs text-ash">{t.blueprint_title} · {t.print_provider_title}</div>

      {loading && <div className="flex items-center gap-2 text-xs text-ash"><Spinner /> Loading variants & print areas…</div>}
      {error && <div className="text-xs text-bad">Catalog: {error}</div>}

      {data && (
        <>
          <div>
            <div className="label mb-1.5 text-fog">Default colors <span className="normal-case text-ash">(none selected = all)</span></div>
            <ChipSelect options={data.colors} value={t.colors} onChange={(v) => set("colors", v)} swatch={swatchFor} />
          </div>
          <div>
            <div className="label mb-1.5 text-fog">Default sizes</div>
            <ChipSelect options={data.sizes} value={t.sizes} onChange={(v) => set("sizes", v)} />
          </div>
        </>
      )}

      <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-3">
          <PlacementPreview imageUrl={null} placement={t.placement} area={area} garmentColor={swatchFor(t.colors[0] ?? data?.colors[0])} className="aspect-square w-full rounded-sm" />
          <PlacementControls value={t.placement} onChange={(p) => set("placement", p)} />
        </div>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-4">
            <label className="block"><span className="label mb-1.5 block text-fog">Print position</span>
              <Select value={t.print_position} onChange={(e) => set("print_position", e.target.value)} className="w-40">
                {(data?.positions.length ? data.positions : [t.print_position]).map((p) => <option key={p} value={p}>{p.replace(/_/g, " ")}</option>)}
              </Select>
            </label>
            <label className="block"><span className="label mb-1.5 block text-fog">Target net profit</span>
              <div className="flex items-center gap-1"><span className="text-ash">$</span>
                <input inputMode="decimal" value={profit} onChange={(e) => setProfit(e.target.value)} placeholder="rule default" className="admin-input w-28" aria-label="Target profit (dollars)" />
              </div>
            </label>
          </div>
          {us && <p className="text-xs text-ash">US shipping from this provider: {formatMoney(us.first_item)} first item + {formatMoney(us.additional_item)} each additional. {data?.shipping.handlingDays ? `Production ${data.shipping.handlingDays.min}–${data.shipping.handlingDays.max} days.` : ""}</p>}
          <div>
            <div className="label mb-1.5 text-fog">Default collections</div>
            <CollectionPicker collections={collections} value={t.default_collection_ids} onChange={(v) => set("default_collection_ids", v)} />
          </div>
          <Toggle checked={t.is_active} onChange={(v) => set("is_active", v)} label="Show in Quick Publish" />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
        <Button variant="signal" onClick={save} loading={saving}>{t.id ? "Save template" : "Save as template"}</Button>
      </div>
    </div>
  );
}
