import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { slugify, randomSuffix } from "@/lib/slug";

const schema = z.object({
  fileName: z.string().min(1).max(200),
  contentType: z.enum(["image/png", "image/jpeg", "image/svg+xml", "image/webp"]),
});

/**
 * Returns a signed upload URL so the browser uploads high-res artwork
 * directly to Supabase Storage (bypassing serverless body-size limits).
 */
export const POST = route("admin.designs.upload", async (req) => {
  const user = await assertAdmin();
  const { fileName, contentType } = schema.parse(await req.json());
  const ext = contentType === "image/png" ? "png" : contentType === "image/jpeg" ? "jpg" : contentType === "image/webp" ? "webp" : "svg";
  const base = slugify(fileName.replace(/\.[a-z0-9]+$/i, ""), 60);
  const path = `${new Date().toISOString().slice(0, 7)}/${base}-${randomSuffix(6)}.${ext}`;
  const { data, error } = await createAdminClient().storage.from("designs").createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Could not create upload URL");
  return { path, token: data.token, signedUrl: data.signedUrl, uploadedBy: user.id };
});
