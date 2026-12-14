import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before matching routes:
 *  1. Refreshes the Supabase auth session cookie.
 *  2. Gates /admin and /account behind sign-in (role is re-checked server-side).
 *  3. Captures ?ref= referral codes and UTM params into first-party cookies.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = request.nextUrl;
  const needsAuth = url.pathname.startsWith("/admin") || url.pathname.startsWith("/account");

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
            Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
          },
        },
      },
    );
    const { data } = await supabase.auth.getClaims();
    if (needsAuth && !data?.claims) {
      const login = url.clone();
      login.pathname = "/login";
      login.search = `?next=${encodeURIComponent(url.pathname + url.search)}`;
      return NextResponse.redirect(login);
    }
  } else if (needsAuth) {
    const login = url.clone();
    login.pathname = "/login";
    login.search = "";
    return NextResponse.redirect(login);
  }

  const ref = url.searchParams.get("ref");
  if (ref && /^[a-z0-9_-]{2,40}$/i.test(ref)) {
    response.cookies.set("uw_ref", ref.toLowerCase(), { maxAge: 60 * 60 * 24 * 30, path: "/", sameSite: "lax" });
  }
  const utm: Record<string, string> = {};
  for (const k of ["utm_source", "utm_medium", "utm_campaign"]) {
    const v = url.searchParams.get(k);
    if (v) utm[k] = v.slice(0, 100);
  }
  if (Object.keys(utm).length) {
    response.cookies.set("uw_utm", JSON.stringify(utm), { maxAge: 60 * 60 * 24 * 30, path: "/", sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/webhooks|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
