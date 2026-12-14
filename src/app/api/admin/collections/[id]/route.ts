import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { collectionSchema } from "@/lib/collections";
import { revalidateStorefront } from "@/lib/revalidate";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>("admin.collections.update", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const patch = collectionSchema.partial().parse(await req.json());
  const { data, error } = await createAdminClient().from("collections").update(patch).eq("id", id).select().single();
  if (error) throw new HttpError(error.code === "23505" ? 409 : 400, error.code === "23505" ? "Slug already in use" : error.message);
  revalidateStorefront();
  return { collection: data };
});

export const DELETE = route<Ctx>("admin.collections.delete", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  await createAdminClient().from("collections").delete().eq("id", id);
  revalidateStorefront();
  return { ok: true };
});
