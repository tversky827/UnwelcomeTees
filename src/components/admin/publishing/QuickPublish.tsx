"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/fetcher";
import { toast } from "@/components/ui/Toast";
import { Button, ButtonLink, Spinner } from "@/components/ui/Button";
import { Input, Textarea, Toggle } from "@/components/ui/Field";
import { EmptyState } from "@/components/admin/ui";
import { cn } from "@/lib/cn";
import { CollectionPicker } from "./CollectionPicker";
import { DesignPicker } from "./DesignPicker";
import { TagInput } from "./TagInput";
import { TemplateItemConfig, type ItemConfig } from "./TemplateItemConfig";
import { DraftReview, changedPrices, type DraftEdit } from "./DraftReview";
import { DEFAULT_PLACEMENT, TYPE_LABELS, dollars, type Collection, type DesignRow, type PricingRule, type ProductTemplate, type ProductWithProfit } from "./types";

interface DraftResult { ok: boolean; productId?: string; slug?: string; title?: string; error?: string; blueprintId: number; printProviderId: number }
interface PublishResult { productId: string; ok: boolean; slug?: string; error?: string }
type Phase = "config" | "drafting" | "review" | "publishing" | "done";

const QUICK_GROUPS: { label: string; types: string[] }[] = [
  { label: "T-shirts", types: ["tshirt", "premium_tshirt"] },
  { label: "Hoodies", types: ["hoodie"] },
  { label: "Sweatshirts", types: ["sweatshirt"] },
  { label: "Long sleeves", types: ["long_sleeve"] },
  { label: "Hats", types: ["hat"] },
  { label: "Accessories", types: ["accessory"] },
];

export function QuickPublish({ templates, collections, rules, initialDesign }: {
  templates: ProductTemplate[];
  collections: Pick<Collection, "id" | "title">[];
  rules: PricingRule[];
  initialDesign: DesignRow | null;
}) {
  const [design, setDesign] = useState<DesignRow | null>(initialDesign);
  const [selected, setSelected] = useState<Record<string, ItemConfig>>({});
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>(initialDesign?.tags ?? []);
  const [isLimited, setIsLimited] = useState(false);
  const [limitedUntil, setLimitedUntil] = useState("");
  const [title, setTitle] = useState(initialDesign?.title ?? "");
  const [description, setDescription] = useState("");
  const [useAI, setUseAI] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [phase, setPhase] = useState<Phase>("config");
  const [drafts, setDrafts] = useState<DraftResult[]>([]);
  const [products, setProducts] = useState<ProductWithProfit[]>([]);
  const [edits, setEdits] = useState<Record<string, DraftEdit>>({});
  const [published, setPublished] = useState<PublishResult[]>([]);
  const [failedDrafts, setFailedDrafts] = useState<DraftResult[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const templatesById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const selectedTemplates = Object.keys(selected).map((id) => templatesById.get(id)).filter(Boolean) as ProductTemplate[];

  const defaultProfit = useCallback((t: ProductTemplate) => {
    const cents = t.target_profit_cents ?? rules.find((r) => r.product_type === t.product_type)?.target_profit_cents ?? rules.find((r) => r.product_type === "other")?.target_profit_cents ?? 1000;
    return dollars(cents);
  }, [rules]);

  const configFor = useCallback((t: ProductTemplate): ItemConfig => ({
    colors: t.colors ?? [],
    sizes: t.sizes ?? [],
    position: t.print_position || "front",
    placement: { ...DEFAULT_PLACEMENT, ...(t.placement ?? {}) },
    targetProfit: defaultProfit(t),
  }), [defaultProfit]);

  function toggleTemplate(t: ProductTemplate, on?: boolean) {
    setSelected((prev) => {
      const isOn = on ?? !prev[t.id];
      const next = { ...prev };
      if (isOn && !next[t.id]) {
        next[t.id] = configFor(t);
        if (t.default_collection_ids?.length) setCollectionIds((c) => [...new Set([...c, ...t.default_collection_ids])]);
      } else if (!isOn) delete next[t.id];
      return next;
    });
  }

  function selectGroup(types: string[]) {
    const group = templates.filter((t) => types.includes(t.product_type));
    const allOn = group.every((t) => selected[t.id]);
    group.forEach((t) => toggleTemplate(t, !allOn));
  }

  function startTimer() {
    setElapsed(0);
    timer.current = setInterval(() => setElapsed((s) => s + 1), 1000);
  }
  function stopTimer() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }
  useEffect(() => stopTimer, []);

  function payload() {
    if (!design) throw new Error("Pick a design first");
    if (!selectedTemplates.length) throw new Error("Pick at least one product template");
    return {
      designId: design.id,
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      collectionIds,
      tags,
      useAI,
      isLimited,
      limitedUntil: isLimited && limitedUntil ? new Date(limitedUntil).toISOString() : null,
      items: selectedTemplates.map((t) => {
        const c = selected[t.id];
        const profit = Math.round(Number(c.targetProfit) * 100);
        return {
          templateId: t.id,
          blueprintId: t.blueprint_id,
          printProviderId: t.print_provider_id,
          productType: t.product_type,
          productLabel: t.blueprint_title ?? undefined,
          colors: c.colors,
          sizes: c.sizes,
          position: c.position,
          placement: c.placement,
          targetProfitCents: Number.isFinite(profit) && profit >= 0 ? profit : undefined,
        };
      }),
    };
  }

  async function generateCopy() {
    if (!design) return toast.error("Pick a design first");
    setGenerating(true);
    try {
      const first = selectedTemplates[0];
      const res = await api<{ description: string; title: string; source: string }>("/api/admin/copy", {
        method: "POST",
        json: {
          designTitle: title.trim() || design.title,
          productType: first?.product_type ?? "tshirt",
          productLabel: first?.blueprint_title ?? undefined,
          collections: collections.filter((c) => collectionIds.includes(c.id)).map((c) => c.title),
          tags,
          notes: design.notes ?? undefined,
          useAI,
        },
      });
      setDescription(res.description);
      toast(res.source === "ai" ? "Description written by AI" : "Template description generated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function createDrafts() {
    let body;
    try { body = payload(); } catch (e) { return toast.error((e as Error).message); }
    setPhase("drafting");
    startTimer();
    try {
      const res = await api<{ results: DraftResult[]; products: ProductWithProfit[] }>("/api/admin/publish/drafts", { method: "POST", json: body });
      setDrafts(res.results);
      setProducts(res.products);
      const e: Record<string, DraftEdit> = {};
      for (const p of res.products) e[p.id] = { title: p.title, description: p.description ?? "", prices: {} };
      setEdits(e);
      const failed = res.results.filter((r) => !r.ok);
      if (failed.length) toast.error(`${failed.length} product(s) failed — see details`);
      setPhase(res.products.length ? "review" : "config");
    } catch (e) {
      toast.error((e as Error).message);
      setPhase("config");
    } finally {
      stopTimer();
    }
  }

  async function finalize() {
    setPhase("publishing");
    startTimer();
    try {
      const res = await api<{ results: PublishResult[] }>("/api/admin/publish/finalize", {
        method: "POST",
        json: {
          products: products.map((p) => {
            const e = edits[p.id];
            return {
              productId: p.id,
              title: e && e.title !== p.title ? e.title : undefined,
              description: e && e.description !== (p.description ?? "") ? e.description : undefined,
              prices: e ? changedPrices(p, e) : undefined,
            };
          }),
        },
      });
      setPublished(res.results);
      setFailedDrafts(drafts.filter((d) => !d.ok));
      setPhase("done");
    } catch (e) {
      toast.error((e as Error).message);
      setPhase("review");
    } finally {
      stopTimer();
    }
  }

  async function publishNow() {
    let body;
    try { body = payload(); } catch (e) { return toast.error((e as Error).message); }
    setPhase("publishing");
    startTimer();
    try {
      const res = await api<{ drafts: DraftResult[]; published: PublishResult[] }>("/api/admin/publish/quick", { method: "POST", json: body });
      setDrafts(res.drafts);
      setPublished(res.published);
      setFailedDrafts(res.drafts.filter((d) => !d.ok));
      setPhase("done");
    } catch (e) {
      toast.error((e as Error).message);
      setPhase("config");
    } finally {
      stopTimer();
    }
  }

  async function discard() {
    if (!products.length) return setPhase("config");
    if (!confirm(`Discard ${products.length} draft product(s)? They'll be deleted from Printify too.`)) return;
    try {
      await api("/api/admin/publish/discard", { method: "POST", json: { productIds: products.map((p) => p.id) } });
      toast("Drafts discarded");
    } catch (e) {
      toast.error((e as Error).message);
    }
    setProducts([]);
    setDrafts([]);
    setPhase("config");
  }

  function reset() {
    setDesign(null);
    setTitle("");
    setDescription("");
    setTags([]);
    setIsLimited(false);
    setLimitedUntil("");
    setDrafts([]);
    setProducts([]);
    setEdits({});
    setPublished([]);
    setFailedDrafts([]);
    setPhase("config");
    // Keep template selection + collections: publishing a batch of designs onto the same blanks is the common case.
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Keyboard: Ctrl/Cmd+Enter = generate mockups (or publish all in review); Ctrl/Cmd+Shift+Enter = publish now.
  const handlers = useRef({ createDrafts, publishNow, finalize, phase });
  useEffect(() => {
    handlers.current = { createDrafts, publishNow, finalize, phase };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== "Enter") return;
      const h = handlers.current;
      e.preventDefault();
      if (h.phase === "config") void (e.shiftKey ? h.publishNow() : h.createDrafts());
      else if (h.phase === "review") void h.finalize();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const busy = phase === "drafting" || phase === "publishing";

  if (phase === "done") {
    const ok = published.filter((p) => p.ok);
    const failed = published.filter((p) => !p.ok);
    return (
      <div className="space-y-6">
        <div className="admin-card p-6">
          <div className="display text-4xl">{ok.length ? `${ok.length} product${ok.length === 1 ? "" : "s"} live.` : "Nothing published."}</div>
          <p className="mt-2 text-sm text-ash">Took {elapsed}s. They&apos;re on the storefront now.</p>
          <ul className="mt-5 divide-y divide-white/5">
            {ok.map((p) => {
              const d = drafts.find((x) => x.productId === p.productId);
              return (
                <li key={p.productId} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-ok">✓ {d?.title ?? p.slug}</span>
                  <span className="flex gap-4">
                    {p.slug && <a href={`/products/${p.slug}`} target="_blank" rel="noreferrer" className="hover:text-signal">View live ↗</a>}
                    <Link href={`/admin/products/${p.productId}`} className="text-ash hover:text-bone">Edit</Link>
                  </span>
                </li>
              );
            })}
            {failed.map((p) => <li key={p.productId} className="py-2 text-sm text-bad">✕ {p.productId}: {p.error}</li>)}
            {failedDrafts.map((d, i) => <li key={i} className="py-2 text-sm text-bad">✕ Blueprint {d.blueprintId}: {d.error}</li>)}
          </ul>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="signal" size="lg" onClick={reset} autoFocus>Publish another design</Button>
            <ButtonLink href="/admin/marketing" variant="secondary" size="lg">Get share links & captions</ButtonLink>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "review" || (phase === "publishing" && products.length)) {
    const failed = drafts.filter((d) => !d.ok);
    return (
      <div className="space-y-5">
        <ActionBar>
          <div className="text-sm">
            <b>{products.length}</b> draft{products.length === 1 ? "" : "s"} ready{failed.length ? <span className="text-bad"> · {failed.length} failed</span> : null}
            <span className="ml-2 hidden text-xs text-ash sm:inline">Review mockups & profit, then publish. (⌘/Ctrl+Enter)</span>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={discard} disabled={busy}>Discard</Button>
            <Button variant="signal" onClick={finalize} loading={phase === "publishing"}>{phase === "publishing" ? `Publishing… ${elapsed}s` : "Publish all"}</Button>
          </div>
        </ActionBar>
        {failed.map((d, i) => (
          <div key={i} className="rounded-sm border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-red-200">
            ✕ {templates.find((t) => t.blueprint_id === d.blueprintId && t.print_provider_id === d.printProviderId)?.name ?? `Blueprint ${d.blueprintId}`}: {d.error}
          </div>
        ))}
        {products.map((p) => (
          <DraftReview key={p.id} product={p} edit={edits[p.id] ?? { title: p.title, description: p.description ?? "", prices: {} }} onEdit={(e) => setEdits((prev) => ({ ...prev, [p.id]: e }))} />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Step n={1} title="Design">
        <DesignPicker design={design} onChange={(d) => { setDesign(d); setTitle(d.title); setTags(d.tags); }} />
      </Step>

      <Step n={2} title="Products" aside={selectedTemplates.length ? `${selectedTemplates.length} selected` : undefined}>
        {templates.length === 0 ? (
          <EmptyState title="No product templates" action={<ButtonLink href="/admin/catalog">Browse Printify catalog</ButtonLink>}>
            Templates are saved blanks (e.g. Bella+Canvas 3001 in black/white, S–3XL). Create a few once, then every design publishes in seconds.
          </EmptyState>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              {QUICK_GROUPS.filter((g) => templates.some((t) => g.types.includes(t.product_type))).map((g) => {
                const group = templates.filter((t) => g.types.includes(t.product_type));
                const allOn = group.every((t) => selected[t.id]);
                return (
                  <button key={g.label} onClick={() => selectGroup(g.types)} className={cn("label rounded-sm border px-2.5 py-1.5 !text-[10px] transition", allOn ? "border-signal bg-signal text-ink" : "border-white/15 text-fog hover:border-white/40")}>
                    {allOn ? "✓ " : "+ "}All {g.label}
                  </button>
                );
              })}
              <button onClick={() => templates.forEach((t) => toggleTemplate(t, true))} className="label rounded-sm border border-white/15 px-2.5 py-1.5 !text-[10px] text-fog hover:border-white/40">Select all</button>
              {selectedTemplates.length > 0 && <button onClick={() => setSelected({})} className="label px-2 !text-[10px] text-ash hover:text-bone">Clear</button>}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {templates.map((t) => {
                const on = Boolean(selected[t.id]);
                return (
                  <button key={t.id} onClick={() => toggleTemplate(t)} aria-pressed={on}
                    className={cn("group relative overflow-hidden rounded-sm border text-left transition", on ? "border-signal ring-1 ring-signal" : "border-white/10 hover:border-white/30")}>
                    <div className="relative aspect-[4/3] bg-[#e9e6df]">
                      {t.preview_image_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={t.preview_image_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain p-2" />
                      )}
                      <span className={cn("absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-sm text-xs", on ? "bg-signal text-ink" : "bg-ink/60 text-transparent")}>✓</span>
                    </div>
                    <div className="p-2">
                      <div className="truncate text-xs font-semibold">{t.name}</div>
                      <div className="truncate text-[10px] text-ash">{TYPE_LABELS[t.product_type] ?? t.product_type} · ${defaultProfit(t)} profit</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </Step>

      {selectedTemplates.length > 0 && (
        <Step n={3} title="Colors, sizes, placement & profit" aside="Defaults come from each template">
          <div className="space-y-3">
            {selectedTemplates.map((t) => (
              <TemplateItemConfig key={t.id} template={t} config={selected[t.id]} designUrl={design?.previewUrl ?? null} designWidth={design?.width}
                onChange={(c) => setSelected((prev) => ({ ...prev, [t.id]: c }))} onRemove={() => toggleTemplate(t, false)} />
            ))}
          </div>
        </Step>
      )}

      <Step n={selectedTemplates.length ? 4 : 3} title="Collections & details">
        <div className="space-y-5">
          <div>
            <div className="label mb-1.5 text-fog">Collections</div>
            <CollectionPicker collections={collections} value={collectionIds} onChange={setCollectionIds} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block"><span className="label mb-1.5 block text-fog">Design title (used in product names)</span>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={design?.title ?? "e.g. Per My Last Email"} maxLength={120} />
            </label>
            <div><span className="label mb-1.5 block text-fog">Tags</span><TagInput value={tags} onChange={setTags} /></div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <span className="label text-fog">Description</span>
              <div className="flex items-center gap-3">
                <Toggle checked={useAI} onChange={setUseAI} label={<span className="text-xs">AI copy</span>} />
                <Button size="sm" variant="secondary" onClick={generateCopy} loading={generating} disabled={!design}>Generate</Button>
              </div>
            </div>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5}
              placeholder="Leave empty to auto-write a description per product (template copy, or AI if enabled and configured)." />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Toggle checked={isLimited} onChange={setIsLimited} label="Limited drop" />
            {isLimited && (
              <label className="flex items-center gap-2 text-xs text-ash">Available until
                <input type="datetime-local" value={limitedUntil} onChange={(e) => setLimitedUntil(e.target.value)} className="admin-input w-auto" />
              </label>
            )}
          </div>
        </div>
      </Step>

      <ActionBar>
        <div className="text-xs text-ash">
          {busy ? (
            <span className="flex items-center gap-2 text-fog"><Spinner />
              {phase === "drafting" ? "Creating products in Printify and rendering mockups" : "Creating & publishing"} — {elapsed}s
              <span className="hidden sm:inline">(≈10–30s per product)</span>
            </span>
          ) : (
            <>
              {design ? <b className="text-bone">{design.title}</b> : "No design"} × {selectedTemplates.length} product{selectedTemplates.length === 1 ? "" : "s"}
              <span className="ml-2 hidden md:inline">⌘/Ctrl+Enter review · ⌘/Ctrl+Shift+Enter publish now</span>
            </>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={createDrafts} disabled={busy || !design || !selectedTemplates.length} loading={phase === "drafting"}>Generate mockups & review</Button>
          <Button variant="signal" onClick={publishNow} disabled={busy || !design || !selectedTemplates.length} loading={phase === "publishing"}>Publish now</Button>
        </div>
      </ActionBar>
    </div>
  );
}

function Step({ n, title, aside, children }: { n: number; title: string; aside?: string; children: React.ReactNode }) {
  return (
    <section className="admin-card">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 className="flex items-center gap-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-sm bg-bone font-mono text-xs font-bold text-ink">{n}</span>
          <span className="label text-bone">{title}</span>
        </h2>
        {aside && <span className="text-xs text-ash">{aside}</span>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function ActionBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 z-30 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-ink/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
      {children}
    </div>
  );
}
