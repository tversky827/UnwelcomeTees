import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { deleteProduct } from "@/lib/publishing/publish";

const schema = z.object({ productIds: z.array(z.string().uuid()).min(1).max(24) });

/** Throw away drafts (also deletes them at the provider). */
export const POST = route("admin.publish.discard", async (req) => {
  await assertAdmin();
  const { productIds } = schema.parse(await req.json());
  for (const id of productIds) await deleteProduct(id, { removeFromProvider: true });
  return { ok: true };
});
