import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { templateSchema } from "@/lib/templates";

export const GET = route("admin.templates.list", async () => {
  await assertAdmin();
  const { data, error } = await createAdminClient().from("product_templates").select("*").order("sort_order").order("created_at");
  if (error) throw new Error(error.message);
  return { templates: data };
});

export const POST = route("admin.templates.create", async (req) => {
  await assertAdmin();
  const input = templateSchema.parse(await req.json());
  const { data, error } = await createAdminClient().from("product_templates").insert({ ...input, provider: "printify" }).select().single();
  if (error) throw new Error(error.message);
  return { template: data };
});
