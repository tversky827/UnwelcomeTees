import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { getProvider } from "@/lib/fulfillment";
import { siteUrl } from "@/lib/env";

/** Registers Printify order/product webhooks pointing at this deployment. */
export const POST = route("admin.printify.webhooks", async () => {
  await assertAdmin();
  if (!process.env.PRINTIFY_WEBHOOK_SECRET) throw new HttpError(400, "Set PRINTIFY_WEBHOOK_SECRET first so webhooks can be verified.");
  const base = siteUrl();
  if (base.includes("localhost") && process.env.E2E !== "1") throw new HttpError(400, "NEXT_PUBLIC_SITE_URL must be a public https URL (use a tunnel for local testing).");
  const results = await getProvider("printify").registerWebhooks(base);
  return { url: `${base}/api/webhooks/printify`, results };
});
