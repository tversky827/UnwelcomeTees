import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "@/lib/auth";
import { ConfigError } from "@/lib/env";
import { logger, errorMessage } from "@/lib/logger";
import { ProviderError } from "@/lib/fulfillment/types";

type Handler<C> = (req: Request, ctx: C) => Promise<Response | unknown>;

/**
 * Wraps a route handler with consistent JSON error handling + logging.
 * Return a plain object to send it as JSON, or a Response for full control.
 */
export function route<C = unknown>(scope: string, handler: Handler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const result = await handler(req, ctx);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
      }
      if (err instanceof ZodError) {
        return NextResponse.json({ error: "Invalid request", details: err.issues }, { status: 400 });
      }
      if (err instanceof ConfigError) {
        return NextResponse.json({ error: err.message }, { status: 503 });
      }
      if (err instanceof ProviderError) {
        await logger.error(scope, err.message, { status: err.status, details: err.details });
        return NextResponse.json({ error: err.message, details: err.details }, { status: err.status && err.status < 500 ? 422 : 502 });
      }
      await logger.error(scope, errorMessage(err), { err });
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
  };
}
