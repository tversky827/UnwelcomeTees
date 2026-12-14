import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { getProvider } from "@/lib/fulfillment";
import { cached } from "@/lib/catalog-cache";
import { inferProductType } from "@/lib/pricing";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>("admin.catalog.blueprint", async (_req, { params }) => {
  await assertAdmin();
  const id = Number((await params).id);
  const provider = getProvider("printify");
  const [blueprint, providers] = await Promise.all([
    cached(`printify:bp:${id}`, 6 * 3600_000, () => provider.getBlueprint(id)),
    cached(`printify:bp:${id}:pps`, 6 * 3600_000, () => provider.listPrintProviders(id)),
  ]);
  return { blueprint: { ...blueprint, productType: inferProductType(blueprint.title, blueprint.brand) }, providers };
});
