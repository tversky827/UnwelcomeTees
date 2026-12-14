import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** CSV export of active subscribers (for import into your email tool). */
export const GET = route("admin.newsletter.export", async () => {
  await assertAdmin();
  const { data } = await createAdminClient().from("newsletter_subscribers").select("email, source, referral_code, created_at").is("unsubscribed_at", null).order("created_at");
  const csv = ["email,source,referral_code,created_at", ...(data ?? []).map((r) => [r.email, r.source ?? "", r.referral_code ?? "", r.created_at].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="subscribers-${new Date().toISOString().slice(0, 10)}.csv"` } });
});
