import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Design } from "@/lib/types";
import { signDesignUrls } from "@/lib/designs";

const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  storagePath: z.string().min(3).max(300),
  mimeType: z.string().max(50),
  width: z.number().int().positive().optional().nullable(),
  height: z.number().int().positive().optional().nullable(),
  fileSize: z.number().int().positive().optional().nullable(),
  hasTransparency: z.boolean().optional().nullable(),
  category: z.string().max(60).optional().nullable(),
  tags: z.array(z.string().trim().toLowerCase().max(40)).max(30).default([]),
});

export const GET = route("admin.designs.list", async (req) => {
  await assertAdmin();
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim();
  const status = url.searchParams.get("status");
  const category = url.searchParams.get("category");
  const tag = url.searchParams.get("tag");
  let query = createAdminClient().from("designs").select("*, products(id, title, status, product_type)").order("created_at", { ascending: false }).limit(200);
  if (q) query = query.or(`title.ilike.%${q.replace(/[%_,()]/g, "")}%,category.ilike.%${q.replace(/[%_,()]/g, "")}%`);
  if (status) query = query.eq("status", status);
  else query = query.neq("status", "archived");
  if (category) query = query.eq("category", category);
  if (tag) query = query.contains("tags", [tag]);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const designs = (data ?? []) as (Design & { products: unknown[] })[];
  const urls = await signDesignUrls(designs);
  return { designs: designs.map((d) => ({ ...d, previewUrl: urls[d.id] ?? null })) };
});

export const POST = route("admin.designs.create", async (req) => {
  const user = await assertAdmin();
  const input = createSchema.parse(await req.json());
  const { data, error } = await createAdminClient()
    .from("designs")
    .insert({
      title: input.title,
      storage_path: input.storagePath,
      mime_type: input.mimeType,
      width: input.width,
      height: input.height,
      file_size: input.fileSize,
      has_transparency: input.hasTransparency,
      category: input.category,
      tags: input.tags,
      status: "ready",
      created_by: user.id,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return { design: data };
});
