"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input, Label, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { slugify } from "@/lib/slug";
import { createClient } from "@/lib/supabase/client";
import type { Collection } from "@/lib/types";

export type CollectionRow = Collection & { productCount: number };

type Draft = {
  slug: string; title: string; tagline: string; description: string; cover_image_url: string; accent_color: string;
  seo_title: string; seo_description: string; is_published: boolean; is_featured: boolean; is_limited: boolean;
  drop_starts_at: string; drop_ends_at: string;
};

const EMPTY: Draft = {
  slug: "", title: "", tagline: "", description: "", cover_image_url: "", accent_color: "", seo_title: "", seo_description: "",
  is_published: true, is_featured: false, is_limited: false, drop_starts_at: "", drop_ends_at: "",
};

/** ISO → value for <input type="datetime-local"> in the browser's local zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

function toDraft(c: CollectionRow): Draft {
  return {
    slug: c.slug, title: c.title, tagline: c.tagline ?? "", description: c.description ?? "", cover_image_url: c.cover_image_url ?? "",
    accent_color: c.accent_color ?? "", seo_title: c.seo_title ?? "", seo_description: c.seo_description ?? "",
    is_published: c.is_published, is_featured: c.is_featured, is_limited: c.is_limited,
    drop_starts_at: toLocalInput(c.drop_starts_at), drop_ends_at: toLocalInput(c.drop_ends_at),
  };
}

function dropState(c: Collection): string | null {
  const now = Date.now();
  if (c.drop_starts_at && new Date(c.drop_starts_at).getTime() > now) return `Drops ${new Date(c.drop_starts_at).toLocaleString()}`;
  if (c.drop_ends_at && new Date(c.drop_ends_at).getTime() < now) return "Drop ended";
  if (c.drop_ends_at) return `Ends ${new Date(c.drop_ends_at).toLocaleString()}`;
  return null;
}

export function CollectionsManager({ initial }: { initial: CollectionRow[] }) {
  const [rows, setRows] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CollectionRow | "new" | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  async function persistOrder(next: CollectionRow[]) {
    const prev = rows;
    setRows(next);
    setSavingOrder(true);
    try {
      await api("/api/admin/collections/reorder", { method: "POST", json: { ids: next.map((r) => r.id) } });
    } catch (e) {
      setRows(prev);
      toast.error((e as Error).message);
    } finally {
      setSavingOrder(false);
    }
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= rows.length || from === to) return;
    const next = [...rows];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    void persistOrder(next);
  }

  async function remove(c: CollectionRow) {
    if (!confirm(`Delete "${c.title}"? Products stay published but are removed from this collection.`)) return;
    try {
      await api(`/api/admin/collections/${c.id}`, { method: "DELETE" });
      setRows((r) => r.filter((x) => x.id !== c.id));
      toast("Collection deleted");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function onSaved(c: Collection) {
    setRows((r) => {
      const i = r.findIndex((x) => x.id === c.id);
      if (i === -1) return [...r, { ...c, productCount: 0 }];
      const next = [...r];
      next[i] = { ...c, productCount: r[i].productCount };
      return next;
    });
    setEditing(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-ash">{rows.length} collections{savingOrder ? " · saving order…" : ""}</span>
        <Button onClick={() => setEditing("new")}>New collection</Button>
      </div>
      <ol className="admin-card divide-y divide-white/5 p-0">
        {rows.map((c, i) => {
          const drop = dropState(c);
          return (
            <li
              key={c.id}
              draggable
              onDragStart={(e) => { setDragId(c.id); e.dataTransfer.effectAllowed = "move"; }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const from = rows.findIndex((r) => r.id === dragId);
                if (from !== -1) move(from, i);
                setDragId(null);
              }}
              onDragEnd={() => setDragId(null)}
              className={`flex flex-wrap items-center gap-3 px-4 py-3 ${dragId === c.id ? "opacity-40" : ""}`}
            >
              <span className="cursor-grab select-none text-ash" aria-hidden title="Drag to reorder">⋮⋮</span>
              <div className="flex flex-col">
                <button className="text-xs text-ash hover:text-bone disabled:opacity-20" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${c.title} up`}>▲</button>
                <button className="text-xs text-ash hover:text-bone disabled:opacity-20" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${c.title} down`}>▼</button>
              </div>
              <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-sm bg-graphite" style={c.accent_color ? { borderBottom: `3px solid ${c.accent_color}` } : undefined}>
                {c.cover_image_url && <Image src={c.cover_image_url} alt="" fill sizes="64px" className="object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{c.title}</span>
                  {!c.is_published && <Badge tone="neutral">Hidden</Badge>}
                  {c.is_featured && <Badge tone="signal">Featured</Badge>}
                  {c.is_limited && <Badge tone="warn">Limited</Badge>}
                </div>
                <div className="truncate text-xs text-ash">/{c.slug} · {c.productCount} product{c.productCount === 1 ? "" : "s"}{drop ? ` · ${drop}` : ""}</div>
              </div>
              <div className="flex gap-1.5">
                <Link href={`/collections/${c.slug}`} target="_blank" className="label px-2 py-2 text-ash hover:text-bone">View ↗</Link>
                <Button size="sm" variant="secondary" onClick={() => setEditing(c)}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => remove(c)}>Delete</Button>
              </div>
            </li>
          );
        })}
        {!rows.length && <li className="px-4 py-10 text-center text-sm text-ash">No collections yet.</li>}
      </ol>
      {editing && (
        <CollectionForm
          collection={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

function CollectionForm({ collection, onClose, onSaved }: { collection: CollectionRow | null; onClose: () => void; onSaved: (c: Collection) => void }) {
  const [d, setD] = useState<Draft>(collection ? toDraft(collection) : EMPTY);
  const [slugTouched, setSlugTouched] = useState(Boolean(collection));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file");
    if (file.size > 10 * 1024 * 1024) return toast.error("Max 10 MB");
    setUploading(true);
    try {
      const { path, token, publicUrl } = await api<{ path: string; token: string; publicUrl: string }>("/api/admin/assets/upload-url", {
        method: "POST", json: { fileName: file.name, folder: "collections" },
      });
      const { error } = await createClient().storage.from("public-assets").uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      set("cover_image_url", publicUrl);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      ...d,
      tagline: d.tagline || null, description: d.description || null, seo_title: d.seo_title || null, seo_description: d.seo_description || null,
      drop_starts_at: d.drop_starts_at ? new Date(d.drop_starts_at).toISOString() : null,
      drop_ends_at: d.drop_ends_at ? new Date(d.drop_ends_at).toISOString() : null,
    };
    try {
      const { collection: saved } = collection
        ? await api<{ collection: Collection }>(`/api/admin/collections/${collection.id}`, { method: "PATCH", json: body })
        : await api<{ collection: Collection }>("/api/admin/collections", { method: "POST", json: body });
      toast(collection ? "Saved" : "Collection created");
      onSaved(saved);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={collection ? `Edit ${collection.title}` : "New collection"} side>
      <form onSubmit={save} className="space-y-4">
        <div><Label htmlFor="c-title">Title</Label>
          <Input id="c-title" required value={d.title} onChange={(e) => setD((x) => ({ ...x, title: e.target.value, slug: slugTouched ? x.slug : slugify(e.target.value) }))} /></div>
        <div><Label htmlFor="c-slug">URL slug</Label>
          <Input id="c-slug" required value={d.slug} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} />
          <p className="mt-1 text-xs text-ash">/collections/{d.slug || "…"}{collection && d.slug !== collection.slug ? " — changing this breaks existing links" : ""}</p></div>
        <div><Label htmlFor="c-tag">Tagline</Label><Input id="c-tag" maxLength={140} value={d.tagline} onChange={(e) => set("tagline", e.target.value)} /></div>
        <div><Label htmlFor="c-desc">Description</Label><Textarea id="c-desc" rows={4} value={d.description} onChange={(e) => set("description", e.target.value)} /></div>
        <div>
          <Label htmlFor="c-cover">Cover image</Label>
          {d.cover_image_url && (
            <div className="relative mb-2 aspect-[16/7] overflow-hidden rounded-sm bg-graphite">
              <Image src={d.cover_image_url} alt="" fill sizes="480px" className="object-cover" />
            </div>
          )}
          <div className="flex items-center gap-2">
            <input id="c-cover" type="file" accept="image/*" className="text-xs text-ash file:mr-2 file:rounded-sm file:border-0 file:bg-graphite file:px-3 file:py-1.5 file:text-bone"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} disabled={uploading} />
            {uploading && <span className="text-xs text-ash">Uploading…</span>}
            {d.cover_image_url && <button type="button" className="label text-ash hover:text-bone" onClick={() => set("cover_image_url", "")}>Remove</button>}
          </div>
        </div>
        <div className="flex items-end gap-3">
          <div className="flex-1"><Label htmlFor="c-accent">Accent color</Label><Input id="c-accent" placeholder="#ff3b1f" value={d.accent_color} onChange={(e) => set("accent_color", e.target.value)} /></div>
          <input type="color" aria-label="Pick accent color" value={/^#[0-9a-f]{6}$/i.test(d.accent_color) ? d.accent_color : "#ff3b1f"} onChange={(e) => set("accent_color", e.target.value)} className="h-10 w-12 cursor-pointer rounded-sm border border-white/15 bg-transparent" />
        </div>
        <div className="space-y-2">
          <Checkbox label="Published (visible on storefront)" checked={d.is_published} onChange={(e) => set("is_published", e.target.checked)} />
          <Checkbox label="Featured on homepage" checked={d.is_featured} onChange={(e) => set("is_featured", e.target.checked)} />
          <Checkbox label="Limited drop (shows a countdown / 'limited' tag)" checked={d.is_limited} onChange={(e) => set("is_limited", e.target.checked)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="c-ds">Drop starts</Label><Input id="c-ds" type="datetime-local" value={d.drop_starts_at} onChange={(e) => set("drop_starts_at", e.target.value)} /></div>
          <div><Label htmlFor="c-de">Drop ends</Label><Input id="c-de" type="datetime-local" value={d.drop_ends_at} onChange={(e) => set("drop_ends_at", e.target.value)} /></div>
        </div>
        <details className="rounded-sm border border-white/10 p-3">
          <summary className="label cursor-pointer text-fog">SEO</summary>
          <div className="mt-3 space-y-3">
            <div><Label htmlFor="c-st">SEO title</Label><Input id="c-st" maxLength={120} value={d.seo_title} onChange={(e) => set("seo_title", e.target.value)} placeholder={`${d.title} — UNWELCOME`} /></div>
            <div><Label htmlFor="c-sd">SEO description</Label><Textarea id="c-sd" maxLength={300} rows={3} value={d.seo_description} onChange={(e) => set("seo_description", e.target.value)} /></div>
          </div>
        </details>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={uploading}>{collection ? "Save" : "Create"}</Button>
        </div>
      </form>
    </Modal>
  );
}
