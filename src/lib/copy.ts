import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { logger } from "@/lib/logger";

/**
 * Product copy: on-brand template generator (always available, instant) and
 * optional AI generation with Claude when ANTHROPIC_API_KEY is set.
 */
export interface CopyInput {
  designTitle: string;
  productType: string;      // tshirt | hoodie | ...
  productLabel?: string;    // e.g. "Unisex Heavy Blend Hoodie"
  collections?: string[];
  tags?: string[];
  notes?: string | null;
}

export interface GeneratedCopy {
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  captions: { instagram: string; tiktok: string; x: string; reddit: string };
}

const TYPE_NOUN: Record<string, string> = {
  tshirt: "Tee",
  premium_tshirt: "Heavyweight Tee",
  long_sleeve: "Long Sleeve",
  sweatshirt: "Crewneck",
  hoodie: "Hoodie",
  hat: "Hat",
  accessory: "",
  other: "",
};

const OPENERS = [
  "Say it without saying it.",
  "For people who stopped apologizing.",
  "Your HR department will hate this.",
  "Wear what everyone else is thinking.",
  "Conversation starter. Conversation ender.",
  "Not for everyone. Thankfully.",
];

function pick<T>(arr: T[], seed: string): T {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return arr[h % arr.length];
}

export function productTitle(designTitle: string, productType: string, productLabel?: string): string {
  const noun = TYPE_NOUN[productType] || productLabel?.split(" ").slice(-1)[0] || "";
  return noun ? `${designTitle} ${noun}` : designTitle;
}

export function templateCopy(input: CopyInput): GeneratedCopy {
  const title = productTitle(input.designTitle, input.productType, input.productLabel);
  const opener = pick(OPENERS, input.designTitle);
  const niche = input.collections?.length ? input.collections.join(" / ") : "the deeply unbothered";
  const fabric: Record<string, string> = {
    tshirt: "Soft, broken-in feel from day one. Printed on demand, so nobody else has yours yet.",
    premium_tshirt: "Heavyweight, structured and built to outlast your patience. Printed on demand.",
    long_sleeve: "Long sleeves for when you want to cover your arms but not your opinions.",
    sweatshirt: "Midweight fleece crewneck. Cozy enough for couch rot, sharp enough for errands.",
    hoodie: "Heavy blend fleece, roomy hood, kangaroo pocket for hiding your hands during awkward conversations.",
    hat: "Adjustable fit. Shades your face from the sun and from people.",
  };
  const description = [
    opener,
    `"${input.designTitle}" — made for ${niche}.`,
    fabric[input.productType] ?? "Made to order and printed just for you.",
    "• Printed on demand — less waste, more attitude\n• True-to-size unisex fit (see size chart)\n• Wash inside out, cold. Tumble dry low.",
  ].join("\n\n");
  const hashtags = ["unwelcome", ...(input.tags ?? []).slice(0, 4)].map((t) => `#${t.replace(/[^a-z0-9]/gi, "").toLowerCase()}`).join(" ");
  return {
    title,
    description,
    seoTitle: `${title} | UNWELCOME`,
    seoDescription: `${title}: ${opener} Edgy, sarcastic streetwear for ${niche}. Printed on demand, shipped fast.`.slice(0, 158),
    captions: {
      instagram: `${opener}\n\n${title} — link in bio.\n\n${hashtags}`,
      tiktok: `POV: you finally found a shirt that says it for you 💀 ${title} ${hashtags}`,
      x: `${opener} ${title}.`,
      reddit: `Made a "${input.designTitle}" ${TYPE_NOUN[input.productType]?.toLowerCase() || "design"} for ${niche}. Roast it or buy it, both are valid.`,
    },
  };
}

const copySchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "seoTitle", "seoDescription", "captions"],
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    seoTitle: { type: "string" },
    seoDescription: { type: "string" },
    captions: {
      type: "object",
      additionalProperties: false,
      required: ["instagram", "tiktok", "x", "reddit"],
      properties: {
        instagram: { type: "string" },
        tiktok: { type: "string" },
        x: { type: "string" },
        reddit: { type: "string" },
      },
    },
  },
} as const;

const SYSTEM = `You write product copy for UNWELCOME, an independent streetwear brand selling edgy, sarcastic, dark-humor apparel. Tagline: "Not for everyone. Thankfully."
Voice: irreverent, dry, confident, self-aware, slightly inappropriate — never hateful, never punching down at protected groups, no slurs.
Write a product title (design name + garment noun, max 60 chars), a 70–120 word description (short punchy paragraphs, then 3 bullet points on fit/printing/care using "•"), an SEO title (max 60 chars, ends with "| UNWELCOME"), an SEO meta description (max 155 chars), and social captions for Instagram, TikTok, X (max 240 chars) and Reddit (conversational, not salesy, no hashtags).
Do not invent materials, certifications or shipping promises beyond "printed on demand".`;

export async function generateCopy(input: CopyInput, opts: { useAI?: boolean } = {}): Promise<GeneratedCopy & { source: "ai" | "template" }> {
  const fallback = templateCopy(input);
  if (!opts.useAI || !process.env.ANTHROPIC_API_KEY) return { ...fallback, source: "template" };
  try {
    const client = new Anthropic();
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: copySchema } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            design_title: input.designTitle,
            garment: input.productLabel ?? input.productType,
            collections: input.collections ?? [],
            tags: input.tags ?? [],
            designer_notes: input.notes ?? "",
          }),
        },
      ],
    });
    if (response.stop_reason === "refusal") return { ...fallback, source: "template" };
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return { ...fallback, source: "template" };
    const parsed = JSON.parse(text.text) as GeneratedCopy;
    return { ...parsed, source: "ai" };
  } catch (err) {
    await logger.warn("copy", "AI copy generation failed; using template", { err });
    return { ...fallback, source: "template" };
  }
}
