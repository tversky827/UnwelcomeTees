import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { templateSchema } from "@/lib/templates";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>("admin.templates.update", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const patch = templateSchema.partial().parse(await req.json());
  const { data, error } = await createAdminClient().from("product_templates").update(patch).eq("id", id).select().single();
  if (error) throw new Error(error.message);
  return { template: data };
});

export const DELETE = route<Ctx>("admin.templates.delete", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  await createAdminClient().from("product_templates").delete().eq("id", id);
  return { ok: true };
});
