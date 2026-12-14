import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { setProductStatus, updateProductPricing } from "@/lib/publishing/publish";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidateStorefront } from "@/lib/revalidate";
import { errorMessage } from "@/lib/logger";

const schema = z.object({
  productIds: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(["publish", "unpublish", "archive", "feature", "unfeature", "reprice", "add_collection"]),
  targetProfitCents: z.number().int().min(0).optional(),
  collectionId: z.string().uuid().optional(),
});

export const POST = route("admin.products.bulk", async (req) => {
  await assertAdmin();
  const input = schema.parse(await req.json());
  const db = createAdminClient();
  const results: { id: string; ok: boolean; error?: string }[] = [];
  for (const id of input.productIds) {
    try {
      switch (input.action) {
        case "publish": await setProductStatus(id, "active"); break;
        case "unpublish": await setProductStatus(id, "draft"); break;
        case "archive": await setProductStatus(id, "archived"); break;
        case "feature": await db.from("products").update({ is_featured: true }).eq("id", id); break;
        case "unfeature": await db.from("products").update({ is_featured: false }).eq("id", id); break;
        case "reprice": await updateProductPricing(id, { targetProfitCents: input.targetProfitCents ?? 1200 }); break;
        case "add_collection":
          if (input.collectionId) await db.from("product_collections").upsert({ product_id: id, collection_id: input.collectionId });
          break;
      }
      results.push({ id, ok: true });
    } catch (err) {
      results.push({ id, ok: false, error: errorMessage(err) });
    }
  }
  revalidateStorefront();
  return { results };
});
