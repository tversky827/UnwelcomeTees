import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{2,40}$/),
  name: z.string().trim().min(1).max(100),
  email: z.string().email().nullable().optional().or(z.literal("").transform(() => null)),
  commission_percent: z.number().min(0).max(100).default(0),
});

export const GET = route("admin.referrals.list", async () => {
  await assertAdmin();
  const { data } = await createAdminClient().from("referral_codes").select("*").order("created_at", { ascending: false });
  return { referrals: data ?? [] };
});

export const POST = route("admin.referrals.create", async (req) => {
  await assertAdmin();
  const input = schema.parse(await req.json());
  const { data, error } = await createAdminClient().from("referral_codes").insert(input).select().single();
  if (error) throw new HttpError(error.code === "23505" ? 409 : 400, error.code === "23505" ? "Code exists" : error.message);
  return { referral: data };
});
