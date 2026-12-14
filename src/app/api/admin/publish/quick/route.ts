import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createDrafts, draftRequestSchema, finalizeDrafts } from "@/lib/publishing/publish";
import { revalidateStorefront } from "@/lib/revalidate";

export const maxDuration = 300;

/** One click: create all products from the design and publish immediately. */
export const POST = route("admin.publish.quick", async (req) => {
  await assertAdmin();
  const input = draftRequestSchema.parse(await req.json());
  const drafts = await createDrafts(input);
  const ok = drafts.filter((d) => d.ok);
  const published = ok.length ? await finalizeDrafts({ products: ok.map((d) => ({ productId: d.productId! })) }) : [];
  revalidateStorefront();
  return { drafts, published };
});
