"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/fetcher";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { TemplateForm, type TemplateDraft } from "./TemplateForm";
import { DEFAULT_PLACEMENT, TYPE_LABELS, type BlueprintDTO, type Collection } from "./types";

interface ProviderDTO { id: number; title: string; location?: string }

const TYPE_FILTERS = ["all", "tshirt", "premium_tshirt", "long_sleeve", "sweatshirt", "hoodie", "hat", "accessory", "other"];

/** Browse Printify's real catalog, inspect providers, save blanks as templates. */
export function CatalogBrowser({ collections }: { collections: Pick<Collection, "id" | "title">[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const [blueprints, setBlueprints] = useState<BlueprintDTO[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<BlueprintDTO | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setQuery(q), 250);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    api<{ blueprints: BlueprintDTO[]; total: number }>(`/api/admin/catalog/blueprints${query ? `?q=${encodeURIComponent(query)}` : ""}`)
      .then((r) => { if (!cancelled) { setBlueprints(r.blueprints); setTotal(r.total); setError(null); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [query]);

  const shown = useMemo(() => (blueprints ?? []).filter((b) => type === "all" || b.productType === type), [blueprints, type]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search blanks: 3001, Gildan 18500, hoodie, dad hat…" className="max-w-md" autoFocus />
        <div className="flex flex-wrap gap-1">
          {TYPE_FILTERS.map((t) => (
            <button key={t} onClick={() => setType(t)} className={cn("label rounded-sm px-2 py-1 !text-[10px]", type === t ? "bg-bone text-ink" : "text-ash hover:text-bone")}>
              {t === "all" ? "All" : TYPE_LABELS[t]}
            </button>
          ))}
        </div>
        {blueprints && <span className="text-xs text-ash">{shown.length} of {total}</span>}
      </div>
      {error && <div className="rounded-sm border border-bad/40 bg-bad/10 p-3 text-sm text-red-200">Couldn&apos;t load the Printify catalog: {error}. Check PRINTIFY_API_TOKEN in Settings → Integrations.</div>}
      {!blueprints && !error && <div className="flex items-center gap-2 text-sm text-ash"><Spinner /> Loading Printify catalog…</div>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
        {shown.map((b) => (
          <button key={b.id} onClick={() => setOpen(b)} className="admin-card group overflow-hidden text-left transition hover:border-white/30">
            <div className="relative aspect-square bg-[#e9e6df]">
              {b.images[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.images[0]} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain p-3 transition group-hover:scale-105" />
              )}
            </div>
            <div className="p-2.5">
              <div className="line-clamp-2 text-xs font-semibold">{b.title}</div>
              <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-ash">
                <span className="truncate">{b.brand} {b.model}</span>
                <Badge>{TYPE_LABELS[b.productType] ?? b.productType}</Badge>
              </div>
            </div>
          </button>
        ))}
      </div>
      <BlueprintDrawer key={open?.id ?? "none"} blueprint={open} collections={collections} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); router.push("/admin/templates"); }} />
    </div>
  );
}

function BlueprintDrawer({ blueprint, collections, onClose, onSaved }: {
  blueprint: BlueprintDTO | null; collections: Pick<Collection, "id" | "title">[]; onClose: () => void; onSaved: () => void;
}) {
  const [providers, setProviders] = useState<ProviderDTO[] | null>(null);
  const [detail, setDetail] = useState<BlueprintDTO | null>(null);
  const [providerId, setProviderId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!blueprint) return;
    let cancelled = false;
    api<{ blueprint: BlueprintDTO; providers: ProviderDTO[] }>(`/api/admin/catalog/blueprints/${blueprint.id}`)
      .then((r) => {
        if (cancelled) return;
        setDetail(r.blueprint);
        setProviders(r.providers);
        // Prefer US-based providers by default (faster shipping for the core market).
        const us = r.providers.find((p) => /united states|usa|\bus\b/i.test(p.location ?? ""));
        setProviderId((us ?? r.providers[0])?.id ?? null);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [blueprint]);

  const provider = providers?.find((p) => p.id === providerId) ?? null;
  const bp = detail ?? blueprint;
  const draft: TemplateDraft | null = bp && provider ? {
    name: `${bp.brand} ${bp.model}`.trim() || bp.title,
    product_type: bp.productType,
    blueprint_id: bp.id,
    print_provider_id: provider.id,
    blueprint_title: bp.title,
    print_provider_title: provider.title,
    brand: bp.brand,
    model: bp.model,
    print_position: "front",
    placement: DEFAULT_PLACEMENT,
    colors: [],
    sizes: [],
    default_collection_ids: [],
    target_profit_cents: null,
    preview_image_url: bp.images[0] ?? null,
    is_active: true,
    sort_order: 0,
  } : null;

  return (
    <Modal open={Boolean(blueprint)} onClose={onClose} side title={bp?.title} className="max-w-3xl">
      {bp && (
        <div className="space-y-5">
          <div className="flex gap-2 overflow-x-auto scrollbar-none">
            {bp.images.slice(0, 6).map((src) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt="" className="h-28 w-28 shrink-0 rounded-sm bg-[#e9e6df] object-contain p-1" />
            ))}
          </div>
          {detail?.description && <div className="prose-store max-h-32 overflow-y-auto text-xs text-ash" dangerouslySetInnerHTML={{ __html: sanitize(detail.description) }} />}
          {error && <div className="text-sm text-bad">{error}</div>}
          {!providers && !error && <div className="flex items-center gap-2 text-xs text-ash"><Spinner /> Loading print providers…</div>}
          {providers && (
            <div>
              <div className="label mb-1.5 text-fog">Print provider</div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {providers.map((p) => (
                  <button key={p.id} onClick={() => setProviderId(p.id)} className={cn("rounded-sm border px-3 py-2 text-left text-xs", p.id === providerId ? "border-signal bg-signal/10" : "border-white/10 hover:border-white/30")}>
                    <div className="font-semibold">{p.title}</div>
                    <div className="text-ash">{p.location ?? "—"}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
          {draft && <TemplateForm key={`${draft.blueprint_id}-${draft.print_provider_id}`} initial={draft} collections={collections} onSaved={onSaved} onCancel={onClose} />}
        </div>
      )}
    </Modal>
  );
}

/** Printify descriptions contain simple HTML; strip anything executable. */
function sanitize(html: string) {
  return html
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}
