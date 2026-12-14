import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { syncProductFromProvider } from "@/lib/publishing/publish";
import { loadProductsWithProfit } from "@/lib/admin-products";
import { revalidateStorefront } from "@/lib/revalidate";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>("admin.products.sync", async (_req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  await syncProductFromProvider(id);
  revalidateStorefront();
  const [product] = await loadProductsWithProfit([id]);
  return { product };
});
