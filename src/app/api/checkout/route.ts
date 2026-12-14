import { cookies } from "next/headers";
import { route } from "@/lib/api";
import { checkoutSchema, createCheckout } from "@/lib/checkout";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

export const POST = route("checkout", async (req) => {
  rateLimit(req, "checkout", 20, 60_000);
  const input = checkoutSchema.parse(await req.json());
  const user = await getSessionUser().catch(() => null);
  const jar = await cookies();
  let attribution: Record<string, string> = {};
  try {
    attribution = JSON.parse(jar.get("uw_utm")?.value ?? "{}");
  } catch {}
  const { url, orderId } = await createCheckout(input, {
    userId: user?.id ?? null,
    email: user?.email ?? null,
    referralCode: jar.get("uw_ref")?.value ?? null,
    attribution,
  });
  return { url, orderId };
});
