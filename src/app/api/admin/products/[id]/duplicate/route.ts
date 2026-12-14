import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { duplicateProduct, placementSchema } from "@/lib/publishing/publish";

type Ctx = { params: Promise<{ id: string }> };
export const maxDuration = 120;

const schema = z.object({
  blueprintId: z.number().int().positive().optional(),
  printProviderId: z.number().int().positive().optional(),
  productType: z.string().optional(),
  colors: z.array(z.string()).optional(),
  sizes: z.array(z.string()).optional(),
  placement: placementSchema.optional(),
  title: z.string().max(140).optional(),
}).default({});

export const POST = route<Ctx>("admin.products.duplicate", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const overrides = schema.parse(await req.json().catch(() => ({})));
  const result = await duplicateProduct(id, overrides);
  if (!result.ok) throw new HttpError(422, result.error ?? "Duplicate failed");
  return result;
});
