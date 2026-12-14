import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { finalizeDrafts, finalizeRequestSchema } from "@/lib/publishing/publish";
import { revalidateStorefront } from "@/lib/revalidate";

export const maxDuration = 300;

/** Step 2 of Quick Publish: apply price edits and go live. */
export const POST = route("admin.publish.finalize", async (req) => {
  await assertAdmin();
  const input = finalizeRequestSchema.parse(await req.json());
  const results = await finalizeDrafts(input);
  revalidateStorefront();
  return { results };
});
