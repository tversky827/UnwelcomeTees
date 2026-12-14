import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { eventSchema, recordEvent } from "@/lib/analytics/server";
import { rateLimit } from "@/lib/rate-limit";

/** First-party analytics beacon (navigator.sendBeacon). Always 204 so it never surfaces errors. */
export async function POST(req: Request) {
  try {
    rateLimit(req, "events", 240, 60_000);
    const text = await req.text();
    const body = JSON.parse(text);
    const events = (Array.isArray(body) ? body : [body]).slice(0, 20).map((e) => eventSchema.parse(e));
    const jar = await cookies();
    let utm: Record<string, string> = {};
    try { utm = JSON.parse(jar.get("uw_utm")?.value ?? "{}"); } catch {}
    const referralCode = jar.get("uw_ref")?.value ?? null;
    for (const e of events) await recordEvent(e, { utm, referralCode });
  } catch {
    /* ignore malformed / rate-limited beacons */
  }
  return new NextResponse(null, { status: 204 });
}
