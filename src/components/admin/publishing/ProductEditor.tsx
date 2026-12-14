"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/fetcher";
import { toast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea, Toggle } from "@/components/ui/Field";
import { StatusBadge } from "@/components/ui/Badge";
import { formatMoney } from "@/lib/money";
import type { SizeChartRow } from "@/lib/types";
import { CollectionPicker } from "./CollectionPicker";
import { MockupGallery } from "./MockupGallery";
import { TagInput } from "./TagInput";
import { ProfitSummary, VariantProfitTable } from "./VariantProfitTable";
import { TYPE_LABELS, dollars, type Collection, type ProductWithProfit } from "./types";

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function chartToText(rows: SizeChartRow[] | null): string {
  if (!rows?.length) return "";
  const cols = Object.keys(rows[0]);
  return [cols.join(", "), ...rows.map((r) => cols.map((c) => String(r[c] ?? "")).join(", "))].join("\n");
}

function textToChart(text: string): SizeChartRow[] | null {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const cols = lines[0].split(",").map((c) => c.trim());
  if (cols[0].toLowerCase() !== "size") throw new Error('Size chart: first column must be "size"');
  return lines.slice(1).map((l) => {
    const cells = l.split(",").map((c) => c.trim());
    const row: SizeChartRow = { size: cells[0] };
    cols.slice(1).forEach((c, i) => { row[c] = cells[i + 1] ?? ""; });
    return row;
  });
}

export function ProductEditor({ initial, collections, design }: {
  initial: ProductWithProfit; collections: Pick<Collection, "id" | "title">[]; design: { id: string; title: string } | null;
}) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [title, setTitle] = useState(p.title);
  const [description, setDescription] = useState(p.description ?? "");
  const [slug, setSlug] = useState(p.slug);
  const [productType, setProductType] = useState(p.product_type);
  const [tags, setTags] = useState(p.tags);
  const [featured, setFeatured] = useState(p.is_featured);
  const [limited, setLimited] = useState(p.is_limited);
  const [limitedUntil, setLimitedUntil] = useState(toLocalInput(p.limited_until));
  const [compareAt, setCompareAt] = useState(p.compare_at_price_cents != null ? dollars(p.compare_at_price_cents) : "");
  const [seoTitle, setSeoTitle] = useState(p.seo_title ?? "");
  const [seoDescription, setSeoDescription] = useState(p.seo_description ?? "");
  const [sizeChart, setSizeChart] = useState(chartToText(p.size_chart));
  const [collectionIds, setCollectionIds] = useState(p.product_collections.map((c) => c.collection_id));
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() => Object.fromEntries(p.product_variants.map((v) => [v.id, v.is_enabled])));
  const [targetProfit, setTargetProfit] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const changedPrices = useMemo(() => {
    const out: Record<string, number> = {};
    for (const v of p.product_variants) {
      const raw = prices[v.id];
      if (raw === undefined) continue;
      const cents = Math.round(Number(raw) * 100);
      if (Number.isFinite(cents) && cents >= 100 && cents !== v.price_cents) out[v.id] = cents;
    }
    return out;
  }, [prices, p.product_variants]);

  const changedEnabled = useMemo(() => {
    const out: Record<string, boolean> = {};
    for (const v of p.product_variants) if (enabled[v.id] !== v.is_enabled) out[v.id] = enabled[v.id];
    return out;
  }, [enabled, p.product_variants]);

  function reset(next: ProductWithProfit) {
    setP(next);
    setPrices({});
    setEnabled(Object.fromEntries(next.product_variants.map((v) => [v.id, v.is_enabled])));
    setSlug(next.slug);
  }

  async function run<T>(label: string, fn: () => Promise<T>) {
    setBusy(label);
    try { return await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }

  async function save(extra: Record<string, unknown> = {}) {
    let chart: SizeChartRow[] | null;
    try { chart = sizeChart.trim() ? textToChart(sizeChart) : null; } catch (e) { return toast.error((e as Error).message); }
    const compareCents = compareAt.trim() ? Math.round(Number(compareAt) * 100) : null;
    if (compareCents != null && !Number.isFinite(compareCents)) return toast.error("Compare-at price must be a number");
    const body: Record<string, unknown> = {
      title, description, slug, product_type: productType, tags,
      is_featured: featured, is_limited: limited,
      limited_until: limited && limitedUntil ? new Date(limitedUntil).toISOString() : null,
      compare_at_price_cents: compareCents,
      seo_title: seoTitle.trim() || null, seo_description: seoDescription.trim() || null,
      size_chart: chart,
      collectionIds,
      ...(Object.keys(changedPrices).length ? { prices: changedPrices } : {}),
      ...(Object.keys(changedEnabled).length ? { variantsEnabled: changedEnabled } : {}),
      ...extra,
    };
    const res = await run("save", () => api<{ product: ProductWithProfit }>(`/api/admin/products/${p.id}`, { method: "PATCH", json: body }));
    if (res) { reset(res.product); toast("Saved"); router.refresh(); }
  }

  async function applyTargetProfit() {
    const cents = Math.round(Number(targetProfit) * 100);
    if (!Number.isFinite(cents) || cents < 0) return toast.error("Enter target profit in dollars");
    const res = await run("reprice", () => api<{ product: ProductWithProfit }>(`/api/admin/products/${p.id}`, { method: "PATCH", json: { targetProfitCents: cents } }));
    if (res) { reset(res.product); setTargetProfit(""); toast(`Repriced every variant for ${formatMoney(cents)} net profit`); }
  }

  async function setStatus(status: "draft" | "active" | "archived") {
    const res = await run("status", () => api<{ product: ProductWithProfit }>(`/api/admin/products/${p.id}`, { method: "PATCH", json: { status } }));
    if (res) { reset(res.product); toast(status === "active" ? "Live on the store" : status === "draft" ? "Unpublished" : "Archived"); router.refresh(); }
  }

  async function resync() {
    const res = await run("sync", () => api<{ product: ProductWithProfit }>(`/api/admin/products/${p.id}/sync`, { method: "POST" }));
    if (res) { reset(res.product); toast("Synced costs, availability and mockups from Printify"); }
  }

  async function duplicate() {
    const res = await run("dup", () => api<{ productId?: string }>(`/api/admin/products/${p.id}/duplicate`, { method: "POST", json: {} }));
    if (res?.productId) { toast("Duplicated as draft"); router.push(`/admin/products/${res.productId}`); }
  }

  async function remove() {
    const alsoProvider = confirm(`Delete "${p.title}"?\n\nOK = also delete it from Printify.\nCancel = keep deciding.`);
    if (!alsoProvider) return;
    const res = await run("delete", () => api(`/api/admin/products/${p.id}?provider=1`, { method: "DELETE" }));
    if (res) { toast("Deleted"); router.push("/admin/products"); router.refresh(); }
  }

  const dirtyPricing = Object.keys(changedPrices).length + Object.keys(changedEnabled).length;

  return (
    <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <MockupGallery images={p.product_images} />
        <div className="admin-card space-y-3 p-4 text-sm">
          <div className="flex items-center justify-between"><span className="text-ash">Status</span><StatusBadge status={p.status} /></div>
          <div className="flex flex-wrap gap-2">
            {p.status !== "active" && <Button size="sm" variant="signal" onClick={() => setStatus("active")} loading={busy === "status"}>Publish</Button>}
            {p.status === "active" && <Button size="sm" variant="secondary" onClick={() => setStatus("draft")} loading={busy === "status"}>Unpublish</Button>}
            {p.status !== "archived" && <Button size="sm" variant="ghost" onClick={() => setStatus("archived")} disabled={Boolean(busy)}>Archive</Button>}
          </div>
          {p.status === "active" && <a href={`/products/${p.slug}`} target="_blank" rel="noreferrer" className="block text-xs hover:text-signal">View live: /products/{p.slug} ↗</a>}
          {design && <Link href={`/admin/designs/${design.id}`} className="block text-xs text-ash hover:text-bone">Design: {design.title} →</Link>}
          <div className="space-y-1 border-t border-white/10 pt-3 text-xs text-ash">
            <div>Printify product: <span className="font-mono text-fog">{p.provider_product_id ?? "—"}</span></div>
            <div>Blueprint {p.blueprint_id ?? "—"} · Provider {p.print_provider_id ?? "—"} · {p.print_position ?? "front"}</div>
            <div>Last synced: {p.last_synced_at ? new Date(p.last_synced_at).toLocaleString() : "never"}</div>
            {p.sync_error && <div className="text-bad">Sync error: {p.sync_error}</div>}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
            <Button size="sm" variant="secondary" onClick={resync} loading={busy === "sync"} disabled={!p.provider_product_id}>Resync from Printify</Button>
            <Button size="sm" variant="secondary" onClick={duplicate} loading={busy === "dup"} disabled={!p.design_id}>Duplicate</Button>
            <Button size="sm" variant="danger" onClick={remove} loading={busy === "delete"}>Delete</Button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 space-y-6">
        <section className="admin-card space-y-4 p-4">
          <label className="block"><span className="label mb-1.5 block text-fog">Title</span><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} /></label>
          <label className="block"><span className="label mb-1.5 block text-fog">Description</span><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} /></label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block"><span className="label mb-1.5 block text-fog">URL slug</span><Input value={slug} onChange={(e) => setSlug(e.target.value)} /></label>
            <label className="block"><span className="label mb-1.5 block text-fog">Type</span>
              <Select value={productType} onChange={(e) => setProductType(e.target.value)}>
                {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </label>
            <label className="block"><span className="label mb-1.5 block text-fog">Compare-at price ($)</span><Input inputMode="decimal" value={compareAt} onChange={(e) => setCompareAt(e.target.value)} placeholder="none" /></label>
          </div>
          <div><span className="label mb-1.5 block text-fog">Tags</span><TagInput value={tags} onChange={setTags} /></div>
          <div><span className="label mb-1.5 block text-fog">Collections</span><CollectionPicker collections={collections} value={collectionIds} onChange={setCollectionIds} /></div>
          <div className="flex flex-wrap items-center gap-5">
            <Toggle checked={featured} onChange={setFeatured} label="Featured on homepage" />
            <Toggle checked={limited} onChange={setLimited} label="Limited drop" />
            {limited && (
              <label className="flex items-center gap-2 text-xs text-ash">until
                <input type="datetime-local" value={limitedUntil} onChange={(e) => setLimitedUntil(e.target.value)} className="admin-input w-auto" />
              </label>
            )}
          </div>
        </section>

        <section className="admin-card space-y-4 p-4">
          <h2 className="label text-bone">SEO</h2>
          <label className="block"><span className="label mb-1.5 block text-fog">SEO title <span className="text-ash">({seoTitle.length}/60)</span></span><Input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder={title} maxLength={120} /></label>
          <label className="block"><span className="label mb-1.5 block text-fog">Meta description <span className="text-ash">({seoDescription.length}/160)</span></span><Textarea value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} rows={2} maxLength={300} placeholder="Defaults to the first lines of the description." /></label>
        </section>

        <section className="admin-card space-y-2 p-4">
          <h2 className="label text-bone">Size chart</h2>
          <p className="text-xs text-ash">CSV: first row is headers starting with <code>size</code>, e.g. <code>size, chest (in), length (in)</code>. Leave empty to use the default chart for this product type.</p>
          <Textarea value={sizeChart} onChange={(e) => setSizeChart(e.target.value)} rows={6} className="font-mono text-xs" placeholder={"size, chest (in), length (in)\nS, 18, 28\nM, 20, 29\nL, 22, 30"} />
        </section>

        <section className="admin-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <h2 className="label text-bone">Variants & profit</h2>
            <ProfitSummary variants={p.product_variants.filter((v) => enabled[v.id])} />
          </div>
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3 text-xs text-ash">
            <span>Reprice every variant for a net profit of $</span>
            <input inputMode="decimal" value={targetProfit} onChange={(e) => setTargetProfit(e.target.value)} placeholder="12.00" className="admin-input w-24" aria-label="Target profit" />
            <Button size="sm" variant="secondary" onClick={applyTargetProfit} loading={busy === "reprice"} disabled={!targetProfit}>Apply</Button>
          </div>
          <div className="p-4">
            <VariantProfitTable variants={p.product_variants} prices={prices} onPriceChange={(id, v) => setPrices((s) => ({ ...s, [id]: v }))}
              enabled={enabled} onToggle={(id, on) => setEnabled((s) => ({ ...s, [id]: on }))} />
          </div>
        </section>

        <div className="sticky bottom-0 z-20 -mx-4 flex items-center justify-end gap-3 border-t border-white/10 bg-ink/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
          {dirtyPricing > 0 && <span className="text-xs text-warn">{dirtyPricing} variant change(s) unsaved</span>}
          <Button variant="signal" onClick={() => save()} loading={busy === "save"}>Save changes</Button>
        </div>
      </div>
    </div>
  );
}
