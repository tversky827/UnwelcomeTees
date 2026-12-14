"use client";
import { createClient } from "@/lib/supabase/client";
import { api } from "@/lib/fetcher";
import type { DesignRow } from "./types";

export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
export const MIN_PRINT_WIDTH = 3000;

export interface ImageInfo {
  width: number | null;
  height: number | null;
  hasTransparency: boolean | null;
}

/** Reads dimensions and scans a downscaled copy for transparent pixels. */
export async function analyzeImage(file: File): Promise<ImageInfo> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image"));
      el.src = url;
    });
    const width = img.naturalWidth || null;
    const height = img.naturalHeight || null;
    let hasTransparency: boolean | null = null;
    if (file.type === "image/jpeg") hasTransparency = false;
    else if (width && height) {
      const scale = Math.min(1, 256 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        try {
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          hasTransparency = false;
          for (let i = 3; i < data.length; i += 4) {
            if (data[i] < 250) { hasTransparency = true; break; }
          }
        } catch {
          hasTransparency = null;
        }
      }
    }
    return { width, height, hasTransparency };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function titleFromFileName(name: string): string {
  return name
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 120) || "Untitled design";
}

/** Upload artwork directly to storage via signed URL, then register the design row. */
export async function uploadDesign(file: File, opts: { title?: string; category?: string | null; tags?: string[] } = {}): Promise<{ design: DesignRow; info: ImageInfo }> {
  if (!ACCEPTED_TYPES.includes(file.type as (typeof ACCEPTED_TYPES)[number])) {
    throw new Error(`${file.name}: unsupported type (${file.type || "unknown"}). Use PNG, JPG, WebP or SVG.`);
  }
  const info = await analyzeImage(file).catch(() => ({ width: null, height: null, hasTransparency: null }));
  const signed = await api<{ path: string; token: string }>("/api/admin/designs/upload-url", {
    method: "POST",
    json: { fileName: file.name, contentType: file.type },
  });
  const supabase = createClient();
  const { error } = await supabase.storage.from("designs").uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(`${file.name}: upload failed — ${error.message}`);
  const { design } = await api<{ design: DesignRow }>("/api/admin/designs", {
    method: "POST",
    json: {
      title: opts.title ?? titleFromFileName(file.name),
      storagePath: signed.path,
      mimeType: file.type,
      width: info.width,
      height: info.height,
      fileSize: file.size,
      hasTransparency: info.hasTransparency,
      category: opts.category ?? null,
      tags: opts.tags ?? [],
    },
  });
  return { design: { ...design, previewUrl: URL.createObjectURL(file), products: [] }, info };
}

export function qualityWarnings(info: ImageInfo, mime: string): string[] {
  const w: string[] = [];
  if (info.width && info.width < MIN_PRINT_WIDTH && mime !== "image/svg+xml") w.push(`Only ${info.width}px wide — under ${MIN_PRINT_WIDTH}px may print soft.`);
  if (info.hasTransparency === false && mime !== "image/svg+xml") w.push("No transparency — the background will print as a box.");
  return w;
}
