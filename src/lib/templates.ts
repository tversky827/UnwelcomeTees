import { z } from "zod";
import { placementSchema } from "@/lib/publishing/publish";

export const templateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  product_type: z.string().min(1).max(40),
  blueprint_id: z.number().int().positive(),
  print_provider_id: z.number().int().positive(),
  blueprint_title: z.string().max(200).nullable().optional(),
  print_provider_title: z.string().max(200).nullable().optional(),
  brand: z.string().max(100).nullable().optional(),
  model: z.string().max(100).nullable().optional(),
  print_position: z.string().max(40).default("front"),
  placement: placementSchema,
  colors: z.array(z.string().max(60)).max(80).default([]),
  sizes: z.array(z.string().max(20)).max(30).default([]),
  default_collection_ids: z.array(z.string().uuid()).default([]),
  target_profit_cents: z.number().int().min(0).nullable().optional(),
  preview_image_url: z.string().url().nullable().optional(),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().default(0),
});

