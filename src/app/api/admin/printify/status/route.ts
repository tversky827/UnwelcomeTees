import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { getPrintify } from "@/lib/fulfillment";
import { errorMessage } from "@/lib/logger";

/** Connection test: lists shops for the token and confirms PRINTIFY_SHOP_ID. */
export const GET = route("admin.printify.status", async () => {
  await assertAdmin();
  if (!process.env.PRINTIFY_API_TOKEN) return { connected: false, error: "PRINTIFY_API_TOKEN is not set" };
  try {
    const shops = await getPrintify().listShops();
    const shopId = process.env.PRINTIFY_SHOP_ID;
    const shop = shops.find((s) => String(s.id) === shopId);
    return {
      connected: true,
      shops,
      shopId: shopId ?? null,
      shopFound: Boolean(shop),
      hint: !shopId ? "Set PRINTIFY_SHOP_ID to one of the shop ids below (use an 'API' / custom integration shop)." : !shop ? "PRINTIFY_SHOP_ID does not match any shop for this token." : null,
    };
  } catch (err) {
    return { connected: false, error: errorMessage(err) };
  }
});
