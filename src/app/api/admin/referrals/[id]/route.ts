import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>("admin.referrals.update", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const patch = z.object({ is_active: z.boolean().optional(), commission_percent: z.number().min(0).max(100).optional() }).parse(await req.json());
  const { data } = await createAdminClient().from("referral_codes").update(patch).eq("id", id).select().single();
  return { referral: data };
});
