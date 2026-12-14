import type { NextConfig } from "next";

const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : "*.supabase.co";

const nextConfig: NextConfig = {
  // Decision: Cache Components is disabled. Almost every route here is either
  // per-user (cart, account, admin) or revalidated on-demand via revalidatePath
  // after admin edits, so the previous caching model is simpler and predictable.
  cacheComponents: false,
  // Tailwind CSS v4 via its Turbopack loader (create-next-app default).
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images-api.printify.com" },
      { protocol: "https", hostname: "images.printify.com" },
      { protocol: "https", hostname: "pfy-prod-image-storage.s3.us-east-2.amazonaws.com" },
      { protocol: "https", hostname: supabaseHost },
      // Local development / e2e (e.g. http://localhost:54321 Supabase, fake provider mockups)
      ...(process.env.NODE_ENV !== "production" || process.env.E2E === "1"
        ? [{ protocol: "http" as const, hostname: "localhost" }, { protocol: "http" as const, hostname: "127.0.0.1" }]
        : []),
    ],
    dangerouslyAllowLocalIP: process.env.E2E === "1",
  },
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
