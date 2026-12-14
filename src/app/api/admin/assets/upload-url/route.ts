import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { randomSuffix, slugify } from "@/lib/slug";

const schema = z.object({ fileName: z.string().max(200), folder: z.enum(["collections", "brand", "og"]).default("collections") });

/** Signed upload into the public-assets bucket (collection covers, etc.). */
export const POST = route("admin.assets.upload", async (req) => {
  await assertAdmin();
  const { fileName, folder } = schema.parse(await req.json());
  const ext = (fileName.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${folder}/${slugify(fileName.replace(/\.[^.]+$/, ""), 50)}-${randomSuffix(6)}.${ext}`;
  const db = createAdminClient();
  const { data, error } = await db.storage.from("public-assets").createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "upload url failed");
  const { data: pub } = db.storage.from("public-assets").getPublicUrl(path);
  return { path, token: data.token, signedUrl: data.signedUrl, publicUrl: pub.publicUrl };
});
