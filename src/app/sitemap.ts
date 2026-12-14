import type { MetadataRoute } from "next";
import { createPublicClient, isSupabaseConfigured } from "@/lib/supabase/public";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const now = new Date();
  const staticPages = ["", "/shop", "/new-arrivals", "/best-sellers", "/collections", "/drops", "/about", "/contact",
    "/policies/shipping", "/policies/returns", "/policies/privacy", "/policies/terms"].map((p) => ({
    url: `${site}${p}`, lastModified: now, changeFrequency: "daily" as const, priority: p === "" ? 1 : 0.6,
  }));
  if (!isSupabaseConfigured()) return staticPages;
  const db = createPublicClient();
  const [{ data: products }, { data: collections }] = await Promise.all([
    db.from("products").select("slug, updated_at").eq("status", "active").limit(5000),
    db.from("collections").select("slug, updated_at").eq("is_published", true),
  ]);
  return [
    ...staticPages,
    ...(collections ?? []).map((c) => ({ url: `${site}/collections/${c.slug}`, lastModified: new Date(c.updated_at), changeFrequency: "weekly" as const, priority: 0.8 })),
    ...(products ?? []).map((p) => ({ url: `${site}/products/${p.slug}`, lastModified: new Date(p.updated_at), changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
