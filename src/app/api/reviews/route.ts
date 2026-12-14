import { z } from "zod";
import { route } from "@/lib/api";
import { getSessionUser, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  productId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10).max(4000),
  authorName: z.string().trim().min(1).max(60),
});

/** Signed-in customers can review; reviews are held for moderation. */
export const POST = route("reviews", async (req) => {
  rateLimit(req, "reviews", 5, 60_000);
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Sign in to leave a review");
  const input = schema.parse(await req.json());
  const db = createAdminClient();
  const { count } = await db
    .from("order_items")
    .select("id, orders!inner(user_id, payment_status)", { count: "exact", head: true })
    .eq("product_id", input.productId)
    .eq("orders.user_id", user.id)
    .in("orders.payment_status", ["paid", "partially_refunded"]);
  const { error } = await db.from("reviews").insert({
    product_id: input.productId,
    user_id: user.id,
    author_name: input.authorName,
    rating: input.rating,
    title: input.title || null,
    body: input.body,
    verified_purchase: (count ?? 0) > 0,
    is_approved: false,
  });
  if (error) throw new Error(error.message);
  return { ok: true, pending: true };
});
