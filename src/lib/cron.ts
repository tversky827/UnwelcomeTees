import "server-only";
import { timingSafeEqual } from "node:crypto";
import { HttpError } from "@/lib/auth";

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
export function assertCron(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new HttpError(503, "CRON_SECRET not configured");
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new HttpError(401, "Unauthorized");
}
