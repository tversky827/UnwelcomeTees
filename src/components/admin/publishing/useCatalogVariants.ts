"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/fetcher";
import type { VariantsResponse } from "./types";

const cache = new Map<string, Promise<VariantsResponse>>();

export function fetchVariants(blueprintId: number, printProviderId: number): Promise<VariantsResponse> {
  const key = `${blueprintId}:${printProviderId}`;
  let p = cache.get(key);
  if (!p) {
    p = api<VariantsResponse>(`/api/admin/catalog/blueprints/${blueprintId}/providers/${printProviderId}`);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Variants/colors/sizes/print areas for a blueprint × provider (memoized per session). */
export function useCatalogVariants(blueprintId: number | null, printProviderId: number | null) {
  const key = blueprintId && printProviderId ? `${blueprintId}:${printProviderId}` : null;
  const [state, setState] = useState<{ key: string; data: VariantsResponse | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!blueprintId || !printProviderId) return;
    const k = `${blueprintId}:${printProviderId}`;
    let cancelled = false;
    fetchVariants(blueprintId, printProviderId)
      .then((d) => { if (!cancelled) setState({ key: k, data: d, error: null }); })
      .catch((e) => { if (!cancelled) setState({ key: k, data: null, error: (e as Error).message }); });
    return () => { cancelled = true; };
  }, [blueprintId, printProviderId]);
  const current = key && state?.key === key ? state : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: Boolean(key) && !current };
}

export function printAreaFor(data: VariantsResponse | null, position: string): { width: number; height: number } | null {
  if (!data) return null;
  for (const v of data.variants) {
    const ph = v.placeholders.find((p) => p.position === position) ?? v.placeholders[0];
    if (ph) return { width: ph.width, height: ph.height };
  }
  return null;
}
