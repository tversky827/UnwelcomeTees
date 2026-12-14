import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createDrafts, draftRequestSchema } from "@/lib/publishing/publish";
import { loadProductsWithProfit } from "@/lib/admin-products";

export const maxDuration = 300;

/** Step 1 of Quick Publish: create provider products as drafts, return mockups + profit. */
export const POST = route("admin.publish.drafts", async (req) => {
  await assertAdmin();
  const input = draftRequestSchema.parse(await req.json());
  const results = await createDrafts(input);
  const products = await loadProductsWithProfit(results.filter((r) => r.ok).map((r) => r.productId!));
  return { results, products };
});
