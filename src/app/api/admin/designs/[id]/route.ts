import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { signDesignUrls } from "@/lib/designs";
import type { Design } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  category: z.string().max(60).nullable().optional(),
  tags: z.array(z.string().trim().toLowerCase().max(40)).max(30).optional(),
  status: z.enum(["draft", "ready", "archived"]).optional(),
  is_featured: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const GET = route<Ctx>("admin.designs.get", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const { data } = await createAdminClient().from("designs").select("*, products(id, title, slug, status, product_type, price_cents)").eq("id", id).maybeSingle();
  if (!data) throw new HttpError(404, "Design not found");
  const urls = await signDesignUrls([data as Design]);
  const { data: full } = await createAdminClient().storage.from("designs").createSignedUrl((data as Design).storage_path, 3600);
  return { design: { ...data, previewUrl: urls[(data as Design).id] ?? null, originalUrl: full?.signedUrl ?? null } };
});

export const PATCH = route<Ctx>("admin.designs.update", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const patch = patchSchema.parse(await req.json());
  const { data, error } = await createAdminClient().from("designs").update(patch).eq("id", id).select().single();
  if (error) throw new Error(error.message);
  return { design: data };
});

/** Deletes the design only if no products use it; otherwise archive it. */
export const DELETE = route<Ctx>("admin.designs.delete", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const db = createAdminClient();
  const { count } = await db.from("products").select("id", { count: "exact", head: true }).eq("design_id", id);
  if ((count ?? 0) > 0) {
    await db.from("designs").update({ status: "archived" }).eq("id", id);
    return { archived: true };
  }
  const { data } = await db.from("designs").select("storage_path, preview_path").eq("id", id).single();
  if (data) await db.storage.from("designs").remove([data.storage_path, data.preview_path].filter(Boolean) as string[]);
  await db.from("designs").delete().eq("id", id);
  return { deleted: true };
});
