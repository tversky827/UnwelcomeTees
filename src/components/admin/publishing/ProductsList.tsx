"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/fetcher";
import { toast } from "@/components/ui/Toast";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { StatusBadge, Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/admin/ui";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/cn";
import { TYPE_LABELS, type Collection } from "./types";

export interface ProductListRow {
  id: string;
  slug: string;
  title: string;
  status: string;
  product_type: string;
  price_cents: number;
  is_featured: boolean;
  is_limited: boolean;
  sync_error: string | null;
  created_at: string;
  image: string | null;
  variantCount: number;
  minProfit: number | null;
  maxProfit: number | null;
  shippingPaidBy: string | null;
  collectionIds: string[];
  designTitle: string | null;
}

type BulkAction = "publish" | "unpublish" | "archive" | "feature" | "unfeature" | "reprice" | "add_collection";

export function ProductsList({ products, collections }: { products: ProductListRow[]; collections: Pick<Collection, "id" | "title">[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("active_draft");
  const [type, setType] = useState("all");
  const [collection, setCollection] = useState("all");
  const [sort, setSort] = useState("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const needle = q.toLowerCase().trim();
    const out = products.filter((p) =>
      (status === "all" || (status === "active_draft" ? p.status !== "archived" : p.status === status)) &&
      (type === "all" || p.product_type === type) &&
      (collection === "all" || (collection === "none" ? !p.collectionIds.length : p.collectionIds.includes(collection))) &&
      (!needle || `${p.title} ${p.slug} ${p.designTitle ?? ""}`.toLowerCase().includes(needle)),
    );
    const sorters: Record<string, (a: ProductListRow, b: ProductListRow) => number> = {
      newest: (a, b) => b.created_at.localeCompare(a.created_at),
      title: (a, b) => a.title.localeCompare(b.title),
      price: (a, b) => b.price_cents - a.price_cents,
      profit: (a, b) => (a.minProfit ?? 0) - (b.minProfit ?? 0),
    };
    return out.sort(sorters[sort]);
  }, [products, q, status, type, collection, sort]);

  const allSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(filtered.map((p) => p.id)));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function bulk(action: BulkAction, extra: Record<string, unknown> = {}) {
    if (!selected.size) return;
    if (action === "archive" && !confirm(`Archive ${selected.size} product(s)? They'll be hidden from the store.`)) return;
    setBusy(true);
    try {
      const res = await api<{ results: { id: string; ok: boolean; error?: string }[] }>("/api/admin/products/bulk", {
        method: "POST", json: { productIds: [...selected], action, ...extra },
      });
      const failed = res.results.filter((r) => !r.ok);
      if (failed.length) toast.error(`${failed.length} failed: ${failed[0].error}`);
      else toast(`Updated ${res.results.length} product(s)`);
      setSelected(new Set());
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function reprice() {
    const v = prompt("Target net profit per item in dollars (applies to all selected, every variant):", "12");
    if (v == null) return;
    const cents = Math.round(Number(v) * 100);
    if (!Number.isFinite(cents) || cents < 0) return toast.error("Enter a dollar amount");
    void bulk("reprice", { targetProfitCents: cents });
  }

  if (!products.length) {
    return (
      <EmptyState title="No products yet" action={<ButtonLink href="/admin/quick-publish" variant="signal">Quick Publish a design</ButtonLink>}>
        Upload a design, pick templates, publish. Products appear here with live profit per item.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, slug, design…" className="max-w-xs" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36">
          <option value="active_draft">Active + draft</option><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option><option value="all">All</option>
        </Select>
        <Select value={type} onChange={(e) => setType(e.target.value)} className="w-36">
          <option value="all">All types</option>
          {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={collection} onChange={(e) => setCollection(e.target.value)} className="w-44">
          <option value="all">All collections</option><option value="none">No collection</option>
          {collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-36">
          <option value="newest">Newest</option><option value="title">Title</option><option value="price">Price</option><option value="profit">Lowest profit</option>
        </Select>
        <span className="text-xs text-ash">{filtered.length} shown</span>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-sm border border-signal/40 bg-ink/95 px-3 py-2 backdrop-blur">
          <span className="mr-2 text-sm"><b>{selected.size}</b> selected</span>
          <Button size="sm" variant="signal" onClick={() => bulk("publish")} disabled={busy}>Publish</Button>
          <Button size="sm" variant="secondary" onClick={() => bulk("unpublish")} disabled={busy}>Unpublish</Button>
          <Button size="sm" variant="secondary" onClick={() => bulk("feature")} disabled={busy}>Feature</Button>
          <Button size="sm" variant="secondary" onClick={() => bulk("unfeature")} disabled={busy}>Unfeature</Button>
          <Button size="sm" variant="secondary" onClick={reprice} disabled={busy}>Reprice…</Button>
          <Select className="h-8 w-44 text-xs" value="" disabled={busy} onChange={(e) => e.target.value && bulk("add_collection", { collectionId: e.target.value })}>
            <option value="">Add to collection…</option>
            {collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </Select>
          <Button size="sm" variant="ghost" onClick={() => bulk("archive")} disabled={busy}>Archive</Button>
          <button onClick={() => setSelected(new Set())} className="label ml-auto !text-[10px] text-ash hover:text-bone">Clear</button>
        </div>
      )}

      <div className="admin-card overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="label !text-[10px] text-ash">
            <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-normal">
              <th className="w-8"><input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" className="accent-signal" /></th>
              <th>Product</th><th>Status</th><th>Type</th><th className="text-right">Price</th><th className="text-right">Profit / item</th><th>Shipping</th><th className="text-right">Variants</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id} className={cn("border-t border-white/5 [&>td]:px-3 [&>td]:py-2", selected.has(p.id) && "bg-white/[0.03]")}>
                <td><input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.title}`} className="accent-signal" /></td>
                <td>
                  <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3 hover:text-signal">
                    <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-sm bg-[#e9e6df]">
                      {p.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{p.title}</span>
                      <span className="flex gap-1 text-[11px] text-ash">
                        {p.designTitle && <span className="truncate">{p.designTitle}</span>}
                        {p.is_featured && <Badge tone="info">Featured</Badge>}
                        {p.is_limited && <Badge tone="warn">Limited</Badge>}
                        {p.sync_error && <Badge tone="bad">Sync error</Badge>}
                      </span>
                    </span>
                  </Link>
                </td>
                <td><StatusBadge status={p.status} /></td>
                <td className="text-xs text-fog">{TYPE_LABELS[p.product_type] ?? p.product_type}</td>
                <td className="text-right font-mono text-xs">{formatMoney(p.price_cents)}</td>
                <td className={cn("text-right font-mono text-xs", p.minProfit != null && p.minProfit < 0 ? "text-bad" : p.minProfit != null && p.minProfit < 500 ? "text-warn" : "text-ok")}>
                  {p.minProfit == null ? "—" : p.minProfit === p.maxProfit ? formatMoney(p.minProfit) : `${formatMoney(p.minProfit)}–${formatMoney(p.maxProfit)}`}
                </td>
                <td className="text-xs text-ash">{p.shippingPaidBy === "business" ? "We pay" : p.shippingPaidBy === "split" ? "Split" : p.shippingPaidBy === "customer" ? "Customer" : "—"}</td>
                <td className="text-right text-xs text-ash">{p.variantCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && <div className="p-6 text-center text-sm text-ash">Nothing matches those filters.</div>}
      </div>
    </div>
  );
}
