import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Design } from "@/lib/types";

export async function signDesignUrls(designs: Pick<Design, "id" | "storage_path" | "preview_path">[], expiresIn = 3600) {
  if (!designs.length) return {} as Record<string, string>;
  const { data } = await createAdminClient().storage.from("designs").createSignedUrls(designs.map((d) => d.preview_path ?? d.storage_path), expiresIn);
  const out: Record<string, string> = {};
  designs.forEach((d, i) => { if (data?.[i]?.signedUrl) out[d.id] = data[i].signedUrl; });
  return out;
}
