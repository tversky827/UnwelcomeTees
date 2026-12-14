import { z } from "zod";

export const collectionSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes").max(80),
  title: z.string().trim().min(1).max(100),
  tagline: z.string().max(140).nullable().optional(),
  description: z.string().max(4000).nullable().optional(),
  cover_image_url: z.string().url().nullable().optional().or(z.literal("").transform(() => null)),
  accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional().or(z.literal("").transform(() => null)),
  seo_title: z.string().max(120).nullable().optional(),
  seo_description: z.string().max(300).nullable().optional(),
  is_published: z.boolean().default(true),
  is_featured: z.boolean().default(false),
  is_limited: z.boolean().default(false),
  drop_starts_at: z.string().datetime().nullable().optional(),
  drop_ends_at: z.string().datetime().nullable().optional(),
});
