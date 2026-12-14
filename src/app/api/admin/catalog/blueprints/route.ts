import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { getProvider } from "@/lib/fulfillment";
import { cached } from "@/lib/catalog-cache";
import { inferProductType } from "@/lib/pricing";

export const GET = route("admin.catalog.blueprints", async (req) => {
  await assertAdmin();
  const q = new URL(req.url).searchParams.get("q")?.toLowerCase().trim();
  const provider = getProvider("printify");
  const all = await cached("printify:blueprints", 6 * 3600_000, () => provider.listBlueprints());
  const list = all
    .filter((b) => !q || `${b.title} ${b.brand} ${b.model}`.toLowerCase().includes(q))
    .map((b) => ({ ...b, productType: inferProductType(b.title, b.brand) }));
  return { blueprints: list.slice(0, 300), total: list.length };
});
