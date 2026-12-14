import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

type Level = "debug" | "info" | "warn" | "error";

function serializeError(err: unknown): Record<string, unknown> | undefined {
  if (!err) return undefined;
  if (err instanceof Error) {
    const anyErr = err as Error & { status?: number; details?: unknown };
    return { name: err.name, message: err.message, status: anyErr.status, details: anyErr.details, stack: err.stack?.split("\n").slice(0, 6).join("\n") };
  }
  return { value: String(err) };
}

/**
 * Structured logger. Always writes JSON to stdout (Vercel captures it) and
 * persists warn/error entries to `app_logs` so they surface in Admin → Logs.
 * Persisting never throws.
 */
async function log(level: Level, scope: string, message: string, context?: Record<string, unknown>) {
  const entry = { level, scope, message, ...context, ts: new Date().toISOString() };
  const line = JSON.stringify(entry, (_k, v) => (v instanceof Error ? serializeError(v) : v));
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);

  if (level === "warn" || level === "error") {
    try {
      const ctx = context ? JSON.parse(JSON.stringify(context, (_k, v) => (v instanceof Error ? serializeError(v) : v))) : null;
      await createAdminClient().from("app_logs").insert({ level, scope, message: message.slice(0, 2000), context: ctx });
    } catch {
      /* never let logging break the request */
    }
  }
}

export const logger = {
  debug: (scope: string, message: string, context?: Record<string, unknown>) => log("debug", scope, message, context),
  info: (scope: string, message: string, context?: Record<string, unknown>) => log("info", scope, message, context),
  warn: (scope: string, message: string, context?: Record<string, unknown>) => log("warn", scope, message, context),
  error: (scope: string, message: string, context?: Record<string, unknown>) => log("error", scope, message, context),
};

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try { return JSON.stringify(err); } catch { return String(err); }
}
