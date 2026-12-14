import { z } from "zod";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { generateCopy } from "@/lib/copy";

const schema = z.object({
  designTitle: z.string().min(1).max(120),
  productType: z.string().default("tshirt"),
  productLabel: z.string().max(120).optional(),
  collections: z.array(z.string()).max(10).default([]),
  tags: z.array(z.string()).max(20).default([]),
  notes: z.string().max(1000).optional(),
  useAI: z.boolean().default(true),
});

export const POST = route("admin.copy", async (req) => {
  await assertAdmin();
  const { useAI, ...input } = schema.parse(await req.json());
  return generateCopy(input, { useAI });
});
