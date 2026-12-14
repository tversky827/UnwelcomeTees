"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/fetcher";
import { toast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Select, Toggle } from "@/components/ui/Field";
import { StatusBadge } from "@/components/ui/Badge";
import { Section, Table } from "@/components/admin/ui";
import { formatMoney } from "@/lib/money";
import { DesignFields } from "./DesignLibrary";
import { CHECKERBOARD, TYPE_LABELS, type DesignRow } from "./types";

export function DesignDetail({ design }: { design: DesignRow }) {
  const router = useRouter();
  const [title, setTitle] = useState(design.title);
  const [category, setCategory] = useState(design.category ?? "");
  const [tags, setTags] = useState(design.tags);
  const [status, setStatus] = useState(design.status);
  const [featured, setFeatured] = useState(design.is_featured);
  const [notes, setNotes] = useState(design.notes ?? "");
  const [bg, setBg] = useState<"checker" | "black" | "white">("checker");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api(`/api/admin/designs/${design.id}`, { method: "PATCH", json: { title, category: category || null, tags, status, is_featured: featured, notes: notes || null } });
      toast("Saved");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm(design.products?.length ? "Design is used by products; it will be archived. Continue?" : "Delete this design permanently?")) return;
    try {
      await api(`/api/admin/designs/${design.id}`, { method: "DELETE" });
      toast("Done");
      router.push("/admin/designs");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const providerIds = Object.entries(design.provider_image_ids ?? {});
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="relative aspect-square overflow-hidden rounded-sm border border-white/10" style={bg === "checker" ? CHECKERBOARD : { background: bg === "black" ? "#0a0a0a" : "#f5f5f5" }}>
          {design.previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={design.previewUrl} alt={design.title} className="absolute inset-0 h-full w-full object-contain p-6" />
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-ash">
          Preview on:
          {(["checker", "black", "white"] as const).map((b) => (
            <button key={b} onClick={() => setBg(b)} className={bg === b ? "text-bone underline" : "hover:text-bone"}>{b}</button>
          ))}
          {design.previewUrl && <a href={design.previewUrl} target="_blank" rel="noreferrer" className="ml-auto hover:text-bone">Open original ↗</a>}
        </div>
      </div>

      <div className="space-y-6">
        <Section title="Details">
          <div className="space-y-4">
            <DesignFields title={title} setTitle={setTitle} category={category} setCategory={setCategory} tags={tags} setTags={setTags} categories={[]} />
            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2"><span className="label text-fog">Status</span>
                <Select value={status} onChange={(e) => setStatus(e.target.value as DesignRow["status"])} className="w-32">
                  <option value="ready">Ready</option><option value="draft">Draft</option><option value="archived">Archived</option>
                </Select>
              </label>
              <Toggle checked={featured} onChange={setFeatured} label="Featured" />
            </div>
            <label className="block"><span className="label mb-1.5 block text-fog">Notes</span>
              <textarea className="admin-input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={remove} className="text-bad">Archive / delete</Button>
              <Button onClick={save} loading={saving}>Save</Button>
            </div>
          </div>
        </Section>

        <Section title="File">
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-ash">Dimensions</dt><dd>{design.width && design.height ? `${design.width} × ${design.height}px` : "—"}</dd>
            <dt className="text-ash">Type</dt><dd>{design.mime_type}</dd>
            <dt className="text-ash">Size</dt><dd>{design.file_size ? `${(design.file_size / 1024 / 1024).toFixed(1)} MB` : "—"}</dd>
            <dt className="text-ash">Transparency</dt><dd>{design.has_transparency == null ? "Unknown" : design.has_transparency ? "Yes" : <span className="text-warn">No</span>}</dd>
            <dt className="text-ash">Print quality</dt>
            <dd>{!design.width ? "—" : design.width >= 4500 ? <span className="text-ok">Excellent</span> : design.width >= 3000 ? "Good" : <span className="text-warn">Low — may print soft</span>}</dd>
            <dt className="text-ash">Uploaded to</dt><dd>{providerIds.length ? providerIds.map(([k]) => k).join(", ") : "Not yet (on first publish)"}</dd>
          </dl>
        </Section>

        <Section title={`Products using this design (${design.products?.length ?? 0})`}>
          {design.products?.length ? (
            <Table className="-mx-4 -my-4">
              <thead><tr><th>Product</th><th>Type</th><th>Status</th><th className="text-right">From</th></tr></thead>
              <tbody>
                {design.products.map((p) => (
                  <tr key={p.id}>
                    <td><Link href={`/admin/products/${p.id}`} className="hover:text-signal">{p.title}</Link></td>
                    <td className="text-ash">{TYPE_LABELS[p.product_type] ?? p.product_type}</td>
                    <td><StatusBadge status={p.status} /></td>
                    <td className="text-right">{p.price_cents != null ? formatMoney(p.price_cents) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="text-sm text-ash">Not on any products yet. <Link href={`/admin/quick-publish?design=${design.id}`} className="text-bone underline">Quick Publish it</Link>.</p>
          )}
        </Section>
      </div>
    </div>
  );
}
