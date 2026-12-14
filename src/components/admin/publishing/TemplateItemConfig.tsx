"use client";
import { Spinner } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { formatMoney } from "@/lib/money";
import { ChipSelect } from "./CollectionPicker";
import { PlacementControls, PlacementPreview } from "./PlacementPreview";
import { printAreaFor, useCatalogVariants } from "./useCatalogVariants";
import { swatchFor, TYPE_LABELS, type Placement, type ProductTemplate } from "./types";

export interface ItemConfig {
  colors: string[];
  sizes: string[];
  position: string;
  placement: Placement;
  targetProfit: string; // dollars
}

/** Per-template overrides: colors, sizes, print position, placement and target profit. */
export function TemplateItemConfig({ template, config, onChange, designUrl, designWidth, onRemove }: {
  template: ProductTemplate; config: ItemConfig; onChange: (c: ItemConfig) => void; designUrl: string | null; designWidth?: number | null; onRemove: () => void;
}) {
  const { data, loading, error } = useCatalogVariants(template.blueprint_id, template.print_provider_id);
  const area = printAreaFor(data, config.position);
  const previewColor = config.colors[0] ?? template.colors[0] ?? data?.colors[0];
  const variantCount = data
    ? data.variants.filter((v) =>
        (!config.colors.length || (v.color && config.colors.includes(v.color))) && (!config.sizes.length || (v.size && config.sizes.includes(v.size))),
      ).length
    : null;
  const us = data?.shipping.profile.US;

  return (
    <div className="admin-card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate font-semibold">{template.name}</div>
          <div className="truncate text-[11px] text-ash">
            {TYPE_LABELS[template.product_type] ?? template.product_type} · {template.blueprint_title ?? `Blueprint ${template.blueprint_id}`} · {template.print_provider_title ?? `Provider ${template.print_provider_id}`}
          </div>
        </div>
        <button onClick={onRemove} className="label text-ash hover:text-bad" aria-label={`Remove ${template.name}`}>Remove</button>
      </div>
      <div className="grid gap-4 p-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-3">
          <PlacementPreview imageUrl={designUrl} placement={config.placement} area={area} garmentColor={swatchFor(previewColor)} className="aspect-square w-full rounded-sm" />
          <PlacementControls value={config.placement} onChange={(placement) => onChange({ ...config, placement })} />
        </div>
        <div className="min-w-0 space-y-4">
          {loading && <div className="flex items-center gap-2 text-xs text-ash"><Spinner /> Loading variants…</div>}
          {error && <div className="text-xs text-bad">Catalog: {error}</div>}
          {data && (
            <>
              <div>
                <div className="label mb-1.5 text-fog">Colors</div>
                <ChipSelect options={data.colors} value={config.colors} onChange={(colors) => onChange({ ...config, colors })} swatch={swatchFor} />
              </div>
              <div>
                <div className="label mb-1.5 text-fog">Sizes</div>
                <ChipSelect options={data.sizes} value={config.sizes} onChange={(sizes) => onChange({ ...config, sizes })} />
              </div>
            </>
          )}
          <div className="flex flex-wrap items-end gap-4">
            <label className="block">
              <span className="label mb-1.5 block text-fog">Print position</span>
              <Select value={config.position} onChange={(e) => onChange({ ...config, position: e.target.value })} className="w-40">
                {(data?.positions.length ? data.positions : [config.position]).map((p) => <option key={p} value={p}>{p.replace(/_/g, " ")}</option>)}
              </Select>
            </label>
            <label className="block">
              <span className="label mb-1.5 block text-fog">Target net profit</span>
              <div className="flex items-center gap-1">
                <span className="text-ash">$</span>
                <input inputMode="decimal" value={config.targetProfit} onChange={(e) => onChange({ ...config, targetProfit: e.target.value })} className="admin-input w-24" aria-label="Target profit in dollars" />
              </div>
            </label>
            <div className="pb-2 text-xs text-ash">
              {variantCount != null && (
                <span className={variantCount > 100 ? "text-warn" : variantCount === 0 ? "text-bad" : ""}>
                  {variantCount} variant{variantCount === 1 ? "" : "s"}{variantCount > 100 ? " (max 100 will be used)" : ""}
                </span>
              )}
              {us && <span> · US ship {formatMoney(us.first_item)} + {formatMoney(us.additional_item)}/extra</span>}
            </div>
          </div>
          {area && designUrl && <ResolutionHint area={area} scale={config.placement.scale} designWidth={designWidth ?? null} />}
        </div>
      </div>
    </div>
  );
}

function ResolutionHint({ area, scale, designWidth }: { area: { width: number; height: number }; scale: number; designWidth: number | null }) {
  // Printify print areas are defined at ~300 DPI; flag if artwork must be upscaled.
  const needed = Math.round(area.width * scale);
  const low = designWidth != null && designWidth < needed * 0.75;
  return (
    <div className={low ? "text-[11px] text-warn" : "text-[11px] text-ash"}>
      {low ? `⚠ Artwork is ${designWidth}px; ≈${needed}px recommended at this scale — it may print soft.` : `Artwork resolution OK for this size (≈${needed}px needed).`}
    </div>
  );
}
