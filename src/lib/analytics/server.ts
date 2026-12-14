import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

export const eventSchema = z.object({
  type: z.enum(["page_view", "product_view", "add_to_cart", "begin_checkout", "share", "newsletter_signup"]),
  sessionId: z.string().max(100).optional(),
  productId: z.string().uuid().optional().nullable(),
  designId: z.string().uuid().optional().nullable(),
  collectionId: z.string().uuid().optional().nullable(),
  quantity: z.number().int().min(0).max(100).optional(),
  valueCents: z.number().int().min(0).max(10_000_00).optional(),
  path: z.string().max(500).optional(),
  referrer: z.string().max(500).optional(),
});
export type AnalyticsEventInput = z.infer<typeof eventSchema>;

export async function recordEvent(
  e: AnalyticsEventInput,
  ctx: { userId?: string | null; referralCode?: string | null; utm?: Record<string, string> } = {},
) {
  await createAdminClient().from("analytics_events").insert({
    event_type: e.type,
    session_id: e.sessionId ?? null,
    user_id: ctx.userId ?? null,
    product_id: e.productId ?? null,
    design_id: e.designId ?? null,
    collection_id: e.collectionId ?? null,
    quantity: e.quantity ?? null,
    value_cents: e.valueCents ?? null,
    path: e.path ?? null,
    referrer: e.referrer ?? null,
    utm_source: ctx.utm?.utm_source ?? null,
    utm_medium: ctx.utm?.utm_medium ?? null,
    utm_campaign: ctx.utm?.utm_campaign ?? null,
    referral_code: ctx.referralCode ?? null,
  });
}

export function parseRange(searchParams: URLSearchParams | Record<string, string | string[] | undefined>) {
  const get = (k: string) => (searchParams instanceof URLSearchParams ? searchParams.get(k) : (searchParams[k] as string | undefined)) ?? undefined;
  const preset = get("range") ?? "30d";
  const now = new Date();
  let from: Date;
  let to = new Date(now.getTime() + 60_000);
  const f = get("from");
  const t = get("to");
  if (f && t) {
    from = new Date(f);
    to = new Date(new Date(t).getTime() + 24 * 3600 * 1000);
  } else {
    const days = preset === "today" ? 0 : preset === "7d" ? 7 : preset === "90d" ? 90 : preset === "365d" ? 365 : preset === "mtd" ? now.getUTCDate() - 1 : 30;
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days));
  }
  return { from: from.toISOString(), to: to.toISOString(), preset: f && t ? "custom" : preset };
}
