import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidateStorefront } from "@/lib/revalidate";

const schema = z.object({ ids: z.array(z.string().uuid()).min(1).max(500) });

export const POST = route("admin.collections.reorder", async (req) => {
  await assertAdmin();
  const { ids } = schema.parse(await req.json());
  const db = createAdminClient();
  await Promise.all(ids.map((id, i) => db.from("collections").update({ sort_order: i + 1 }).eq("id", id)));
  revalidateStorefront();
  return { ok: true };
});
