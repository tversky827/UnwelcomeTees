import "server-only";
import { z } from "zod";

/**
 * Server-side environment. Never import this from client components —
 * the `server-only` import makes the build fail if you do.
 */
const serverSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),

  PRINTIFY_API_TOKEN: z.string().min(1).optional(),
  PRINTIFY_SHOP_ID: z.string().min(1).optional(),
  PRINTIFY_WEBHOOK_SECRET: z.string().min(1).optional(),
  PRINTIFY_API_BASE: z.string().url().default("https://api.printify.com"),

  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("UNWELCOME <orders@unwelcome.shop>"),

  ANTHROPIC_API_KEY: z.string().optional(),

  CRON_SECRET: z.string().min(16).optional(),
  ADMIN_EMAILS: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export class ConfigError extends Error {
  constructor(what: string) {
    super(`${what} is not configured. See .env.example and docs/INTEGRATIONS.md.`);
    this.name = "ConfigError";
  }
}

export function requireEnv<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const value = env()[key];
  if (value === undefined || value === null || value === "") throw new ConfigError(String(key));
  return value as NonNullable<ServerEnv[K]>;
}

export function siteUrl(path = ""): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path.startsWith("/") || path === "" ? path : `/${path}`}`;
}
