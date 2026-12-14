"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/fetcher";
import { toast } from "@/components/ui/Toast";
import { Button, Spinner } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/admin/ui";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { Dropzone } from "./Dropzone";
import { TagInput } from "./TagInput";
import { qualityWarnings, uploadDesign } from "./upload";
import { CHECKERBOARD, type DesignRow } from "./types";

interface UploadItem { key: string; name: string; status: "uploading" | "done" | "error"; message?: string; warnings?: string[] }

export function DesignLibrary() {
  const [designs, setDesigns] = useState<DesignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [editing, setEditing] = useState<DesignRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      const res = await api<{ designs: DesignRow[] }>(`/api/admin/designs?${params}`);
      setDesigns(res.designs);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { void load(); }, [load]);

  const categories = useMemo(() => [...new Set(designs.map((d) => d.category).filter(Boolean) as string[])].sort(), [designs]);
  const tags = useMemo(() => [...new Set(designs.flatMap((d) => d.tags))].sort(), [designs]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return designs.filter((d) =>
      (!term || d.title.toLowerCase().includes(term) || d.tags.some((t) => t.includes(term)) || (d.category ?? "").toLowerCase().includes(term)) &&
      (!category || d.category === category) &&
      (!tag || d.tags.includes(tag)),
    );
  }, [designs, q, category, tag]);

  async function onFiles(files: File[]) {
    const items = files.map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, name: f.name, status: "uploading" as const }));
    setUploads((u) => [...items, ...u].slice(0, 30));
    // Upload 3 at a time
    let idx = 0;
    const worker = async () => {
      while (idx < files.length) {
        const i = idx++;
        const file = files[i];
        const key = items[i].key;
        try {
          const { design, info } = await uploadDesign(file);
          const warnings = qualityWarnings(info, file.type);
          setDesigns((d) => [design, ...d]);
          setUploads((u) => u.map((x) => (x.key === key ? { ...x, status: "done", warnings } : x)));
        } catch (e) {
          setUploads((u) => u.map((x) => (x.key === key ? { ...x, status: "error", message: (e as Error).message } : x)));
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  async function patch(id: string, body: Partial<DesignRow>) {
    try {
      const { design } = await api<{ design: DesignRow }>(`/api/admin/designs/${id}`, { method: "PATCH", json: body });
      setDesigns((list) => list.map((d) => (d.id === id ? { ...d, ...design, previewUrl: d.previewUrl, products: d.products } : d)));
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  }

  async function remove(d: DesignRow) {
    const used = d.products?.length ?? 0;
    if (!confirm(used ? `"${d.title}" is used by ${used} product(s). It will be archived, not deleted. Continue?` : `Delete "${d.title}" permanently?`)) return;
    try {
      const res = await api<{ archived?: boolean }>(`/api/admin/designs/${d.id}`, { method: "DELETE" });
      if (res.archived) {
        setDesigns((list) => list.map((x) => (x.id === d.id ? { ...x, status: "archived" as const } : x)).filter((x) => status === "archived" || x.status !== "archived"));
        toast("Archived");
      } else {
        setDesigns((list) => list.filter((x) => x.id !== d.id));
        toast("Deleted");
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <Dropzone onFiles={onFiles} />

      {uploads.length > 0 && (
        <div className="admin-card divide-y divide-white/5">
          <div className="flex items-center justify-between px-4 py-2">
            <span className="label text-ash">Uploads</span>
            <button className="label text-ash hover:text-bone" onClick={() => setUploads((u) => u.filter((x) => x.status === "uploading"))}>Clear finished</button>
          </div>
          {uploads.map((u) => (
            <div key={u.key} className="flex items-start gap-3 px-4 py-2 text-sm">
              <span className="w-5 pt-0.5">{u.status === "uploading" ? <Spinner /> : u.status === "done" ? <span className="text-ok">✓</span> : <span className="text-bad">✕</span>}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate">{u.name}</div>
                {u.message && <div className="text-xs text-bad">{u.message}</div>}
                {u.warnings?.map((w) => <div key={w} className="text-xs text-warn">⚠ {w}</div>)}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, tag, category…" className="max-w-xs" aria-label="Search designs" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36" aria-label="Status filter">
          <option value="">Active</option>
          <option value="ready">Ready</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </Select>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-40" aria-label="Category filter">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Select value={tag} onChange={(e) => setTag(e.target.value)} className="w-36" aria-label="Tag filter">
          <option value="">All tags</option>
          {tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
        <span className="ml-auto text-xs text-ash">{filtered.length} design{filtered.length === 1 ? "" : "s"}</span>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-ash"><Spinner /> Loading designs…</div>
      ) : filtered.length === 0 ? (
        <EmptyState title={designs.length ? "No matches" : "No designs yet"}>
          {designs.length ? "Try clearing filters." : "Drop your first graphic above. Then Quick Publish it onto tees, hoodies and more in one go."}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {filtered.map((d) => (
            <div key={d.id} className="admin-card group flex flex-col overflow-hidden">
              <Link href={`/admin/designs/${d.id}`} className="relative block aspect-square" style={CHECKERBOARD}>
                {d.previewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={d.previewUrl} alt={d.title} loading="lazy" className="absolute inset-0 h-full w-full object-contain p-3" />
                )}
                <div className="absolute left-2 top-2 flex gap-1">
                  <StatusBadge status={d.status} />
                  {d.is_featured && <span className="label rounded-sm bg-signal px-1.5 py-0.5 !text-[10px] text-ink">Featured</span>}
                </div>
                {d.width && d.width < 3000 && d.mime_type !== "image/svg+xml" && (
                  <span className="label absolute bottom-2 left-2 rounded-sm bg-warn/90 px-1.5 py-0.5 !text-[10px] text-ink" title="Low resolution for print">{d.width}px</span>
                )}
              </Link>
              <div className="flex flex-1 flex-col gap-1 p-3">
                <div className="truncate text-sm font-semibold" title={d.title}>{d.title}</div>
                <div className="truncate text-[11px] text-ash">
                  {d.category ?? "Uncategorized"} · {d.products?.length ?? 0} product{(d.products?.length ?? 0) === 1 ? "" : "s"}
                  {d.width && d.height ? ` · ${d.width}×${d.height}` : ""}
                </div>
                {d.tags.length > 0 && <div className="truncate text-[11px] text-fog">{d.tags.map((t) => `#${t}`).join(" ")}</div>}
                <div className="mt-auto flex items-center gap-2 pt-2">
                  <Link href={`/admin/quick-publish?design=${d.id}`} className="label flex-1 rounded-sm bg-bone px-2 py-1.5 text-center !text-[10px] text-ink hover:bg-white">Quick Publish →</Link>
                  <button className="label text-ash hover:text-bone !text-[10px]" onClick={() => setEditing(d)}>Edit</button>
                  <button className={cn("text-sm", d.is_featured ? "text-signal" : "text-ash hover:text-bone")} title="Toggle featured" aria-label="Toggle featured" onClick={() => patch(d.id, { is_featured: !d.is_featured })}>★</button>
                  <button className="text-sm text-ash hover:text-bad" title="Archive / delete" aria-label="Archive or delete" onClick={() => remove(d)}>✕</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <DesignEditModal key={editing?.id ?? "none"} design={editing} categories={categories} onClose={() => setEditing(null)} onSave={async (body) => { if (editing && (await patch(editing.id, body))) { setEditing(null); toast("Saved"); } }} />
    </div>
  );
}

function DesignEditModal({ design, categories, onClose, onSave }: { design: DesignRow | null; categories: string[]; onClose: () => void; onSave: (b: Partial<DesignRow>) => Promise<void> }) {
  // Parent remounts this via `key={design.id}`, so initial state is enough.
  const [title, setTitle] = useState(design?.title ?? "");
  const [category, setCategory] = useState(design?.category ?? "");
  const [tags, setTags] = useState<string[]>(design?.tags ?? []);
  const [status, setStatus] = useState<DesignRow["status"]>(design?.status ?? "ready");
  const [notes, setNotes] = useState(design?.notes ?? "");
  const [saving, setSaving] = useState(false);
  return (
    <Modal open={!!design} onClose={onClose} title="Edit design">
      <form
        className="space-y-4 p-5"
        onSubmit={async (e) => { e.preventDefault(); setSaving(true); await onSave({ title, category: category || null, tags, status, notes: notes || null }); setSaving(false); }}
      >
        <DesignFields title={title} setTitle={setTitle} category={category} setCategory={setCategory} tags={tags} setTags={setTags} categories={categories} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label mb-1.5 block text-fog">Status</span>
            <Select value={status} onChange={(e) => setStatus(e.target.value as DesignRow["status"])}>
              <option value="ready">Ready</option><option value="draft">Draft</option><option value="archived">Archived</option>
            </Select>
          </label>
        </div>
        <label className="block"><span className="label mb-1.5 block text-fog">Notes (used by AI copy)</span>
          <textarea className="admin-input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Joke context, audience, references…" />
        </label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button loading={saving}>Save</Button></div>
      </form>
    </Modal>
  );
}

export function DesignFields({ title, setTitle, category, setCategory, tags, setTags, categories }: {
  title: string; setTitle: (v: string) => void; category: string; setCategory: (v: string) => void; tags: string[]; setTags: (v: string[]) => void; categories: string[];
}) {
  return (
    <>
      <label className="block"><span className="label mb-1.5 block text-fog">Title</span>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
      </label>
      <label className="block"><span className="label mb-1.5 block text-fog">Category</span>
        <Input value={category} onChange={(e) => setCategory(e.target.value)} list="design-categories" placeholder="e.g. Office, Gym, Finance" maxLength={60} />
        <datalist id="design-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <div><span className="label mb-1.5 block text-fog">Tags</span><TagInput value={tags} onChange={setTags} /></div>
    </>
  );
}
