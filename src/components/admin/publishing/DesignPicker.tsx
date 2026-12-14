"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/fetcher";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { Dropzone } from "./Dropzone";
import { qualityWarnings, uploadDesign } from "./upload";
import { CHECKERBOARD, type DesignRow } from "./types";

/** Select an existing design or drop a new file (uploads immediately). */
export function DesignPicker({ design, onChange }: { design: DesignRow | null; onChange: (d: DesignRow) => void }) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  async function onFiles(files: File[]) {
    setUploading(true);
    setWarnings([]);
    try {
      const { design: d, info } = await uploadDesign(files[0]);
      setWarnings(qualityWarnings(info, files[0].type));
      onChange(d);
      toast("Design uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      {design ? (
        <div className="flex items-center gap-4">
          <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-sm border border-white/10" style={CHECKERBOARD}>
            {design.previewUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={design.previewUrl} alt={design.title} className="absolute inset-0 h-full w-full object-contain p-2" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-semibold">{design.title}</div>
            <div className="text-xs text-ash">
              {design.width && design.height ? `${design.width}×${design.height}px` : "Size unknown"}
              {design.has_transparency === false && <span className="text-warn"> · no transparency</span>}
              {design.width && design.width < 3000 && <span className="text-warn"> · low-res</span>}
            </div>
            {warnings.map((w) => <div key={w} className="text-xs text-warn">⚠ {w}</div>)}
            <div className="mt-2 flex gap-3 text-xs">
              <button className="text-fog underline hover:text-bone" onClick={() => setOpen(true)}>Choose another</button>
              <Dropzone onFiles={onFiles} multiple={false} disabled={uploading} className="!inline-flex !border-0 !p-0 text-fog underline hover:text-bone">
                {uploading ? <span className="inline-flex items-center gap-1"><Spinner /> Uploading…</span> : "Upload new"}
              </Dropzone>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Dropzone onFiles={onFiles} multiple={false} disabled={uploading}>
            {uploading ? <div className="flex items-center gap-2 text-fog"><Spinner /> Uploading…</div> : (
              <>
                <div className="display text-xl">Drop a new design</div>
                <div className="mt-1 text-xs text-ash">Transparent PNG, 4500px+</div>
              </>
            )}
          </Dropzone>
          <button onClick={() => setOpen(true)} className="flex flex-col items-center justify-center rounded-sm border-2 border-white/15 px-6 py-10 transition hover:border-white/40">
            <div className="display text-xl">Pick from library</div>
            <div className="mt-1 text-xs text-ash">Reuse an uploaded graphic</div>
          </button>
        </div>
      )}
      <LibraryModal open={open} onClose={() => setOpen(false)} onPick={(d) => { onChange(d); setOpen(false); setWarnings([]); }} />
    </div>
  );
}

function LibraryModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (d: DesignRow) => void }) {
  const [designs, setDesigns] = useState<DesignRow[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!open || designs) return;
    api<{ designs: DesignRow[] }>("/api/admin/designs").then((r) => setDesigns(r.designs)).catch((e) => toast.error(e.message));
  }, [open, designs]);
  const list = useMemo(() => (designs ?? []).filter((d) => !q || `${d.title} ${d.tags.join(" ")} ${d.category ?? ""}`.toLowerCase().includes(q.toLowerCase())), [designs, q]);
  return (
    <Modal open={open} onClose={onClose} title="Design library" className="!w-[min(96vw,960px)]">
      <div className="p-4">
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search designs" />
        {!designs ? (
          <div className="flex items-center gap-2 py-10 text-ash"><Spinner /> Loading…</div>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
            {list.map((d) => (
              <button key={d.id} onClick={() => onPick(d)} className="group text-left">
                <div className="relative aspect-square overflow-hidden rounded-sm border border-white/10 group-hover:border-signal group-focus-visible:border-signal" style={CHECKERBOARD}>
                  {d.previewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.previewUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain p-2" />
                  )}
                </div>
                <div className="mt-1 truncate text-xs">{d.title}</div>
                <div className="text-[10px] text-ash">{d.products?.length ?? 0} products</div>
              </button>
            ))}
            {!list.length && <p className="col-span-full py-6 text-sm text-ash">No designs found.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
