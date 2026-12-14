import { route } from "@/lib/api";
import { assertAdmin, HttpError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { collectionSchema } from "@/lib/collections";
import { revalidateStorefront } from "@/lib/revalidate";

export const GET = route("admin.collections.list", async () => {
  await assertAdmin();
  const { data, error } = await createAdminClient().from("collections").select("*, product_collections(count)").order("sort_order");
  if (error) throw new Error(error.message);
  return { collections: data };
});

export const POST = route("admin.collections.create", async (req) => {
  await assertAdmin();
  const input = collectionSchema.parse(await req.json());
  const db = createAdminClient();
  const { data: last } = await db.from("collections").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await db.from("collections").insert({ ...input, sort_order: (last?.sort_order ?? 0) + 1 }).select().single();
  if (error) throw new HttpError(error.code === "23505" ? 409 : 400, error.code === "23505" ? "A collection with that slug exists" : error.message);
  revalidateStorefront();
  return { collection: data };
});
