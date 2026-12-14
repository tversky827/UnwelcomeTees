import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { getProvider } from "@/lib/fulfillment";
import { cached } from "@/lib/catalog-cache";

type Ctx = { params: Promise<{ id: string; providerId: string }> };

/** Variants (colors/sizes/print areas) + shipping for a blueprint × print provider. */
export const GET = route<Ctx>("admin.catalog.variants", async (_req, { params }) => {
  await assertAdmin();
  const p = await params;
  const bp = Number(p.id);
  const pp = Number(p.providerId);
  const provider = getProvider("printify");
  const [variants, shipping] = await Promise.all([
    cached(`printify:v:${bp}:${pp}`, 3600_000, () => provider.listVariants(bp, pp)),
    cached(`printify:s:${bp}:${pp}`, 3600_000, () => provider.getShipping(bp, pp)),
  ]);
  const colors = [...new Set(variants.map((v) => v.color).filter(Boolean))] as string[];
  const sizes = [...new Set(variants.map((v) => v.size).filter(Boolean))] as string[];
  const positions = [...new Set(variants.flatMap((v) => v.placeholders.map((ph) => ph.position)))];
  return { variants, colors, sizes, positions, shipping: { handlingDays: shipping.handlingDays, profile: shipping.profile } };
});
