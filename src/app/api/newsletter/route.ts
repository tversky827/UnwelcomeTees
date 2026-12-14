import { cookies } from "next/headers";
import { z } from "zod";
import { route } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(200), source: z.string().max(50).optional() });

export const POST = route("newsletter", async (req) => {
  rateLimit(req, "newsletter", 5, 60_000);
  const { email, source } = schema.parse(await req.json());
  const jar = await cookies();
  const { error } = await createAdminClient()
    .from("newsletter_subscribers")
    .upsert({ email, source: source ?? "site", referral_code: jar.get("uw_ref")?.value ?? null, unsubscribed_at: null }, { onConflict: "email", ignoreDuplicates: false });
  if (error && error.code !== "23505") throw new Error(error.message);
  await createAdminClient().from("analytics_events").insert({ event_type: "newsletter_signup", path: source ?? "site" });
  return { ok: true };
});
