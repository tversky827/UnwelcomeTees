import { z } from "zod";
import { route } from "@/lib/api";
import { discountAmount, validateDiscountCode } from "@/lib/checkout";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({ code: z.string().trim().min(1).max(40), subtotalCents: z.number().int().min(0) });

/** Cart preview of a discount code. Checkout re-validates server-side. */
export const POST = route("discount", async (req) => {
  rateLimit(req, "discount", 15, 60_000);
  const { code, subtotalCents } = schema.parse(await req.json());
  const dc = await validateDiscountCode(code, subtotalCents);
  return { code: dc.code, kind: dc.kind, value: dc.value, amountCents: discountAmount(dc, subtotalCents), description: dc.description };
});
