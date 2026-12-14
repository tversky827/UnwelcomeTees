import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>("admin.discounts.update", async (req, { params }) => {
  await assertAdmin();
  const { id } = await params;
  const { is_active } = z.object({ is_active: z.boolean() }).parse(await req.json());
  const db = createAdminClient();
  const { data } = await db.from("discount_codes").update({ is_active }).eq("id", id).select().single();
  if (data?.stripe_promotion_code_id) await getStripe().promotionCodes.update(data.stripe_promotion_code_id, { active: is_active });
  return { discount: data };
});
