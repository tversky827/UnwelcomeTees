import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface SessionUser {
  id: string;
  email: string | null;
  role: "customer" | "admin";
  fullName: string | null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role, full_name").eq("id", user.id).maybeSingle();
  let role: SessionUser["role"] = profile?.role === "admin" ? "admin" : "customer";

  // Bootstrap: emails listed in ADMIN_EMAILS are promoted on first admin visit.
  const allow = (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (role !== "admin" && user.email && allow.includes(user.email.toLowerCase())) {
    await createAdminClient().from("profiles").upsert({ id: user.id, email: user.email, role: "admin" });
    role = "admin";
  }
  return { id: user.id, email: user.email ?? null, role, fullName: profile?.full_name ?? null };
}

/** For admin pages/layouts: redirects non-admins away. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin");
  if (user.role !== "admin") redirect("/account?error=not_admin");
  return user;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

/** For admin API routes: throws 401/403 instead of redirecting. */
export async function assertAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Sign in required");
  if (user.role !== "admin") throw new HttpError(403, "Admin only");
  return user;
}
