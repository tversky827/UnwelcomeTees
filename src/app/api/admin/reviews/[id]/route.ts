import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidateStorefront } from "@/lib/revalidate";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>("admin.reviews.update", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const { is_approved } = z.object({ is_approved: z.boolean() }).parse(await req.json());
  await createAdminClient().from("reviews").update({ is_approved }).eq("id", id);
  revalidateStorefront();
  return { ok: true };
});

export const DELETE = route<Ctx>("admin.reviews.delete", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  await createAdminClient().from("reviews").delete().eq("id", id);
  revalidateStorefront();
  return { ok: true };
});
