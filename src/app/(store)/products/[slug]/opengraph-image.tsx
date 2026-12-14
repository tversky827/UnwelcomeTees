import { ImageResponse } from "next/og";
import { getProductBySlug } from "@/lib/catalog";
import { formatMoney } from "@/lib/money";

export const alt = "UNWELCOME product";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  const img = p?.product_images[0]?.src;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0a0a0a", color: "#f2efe8" }}>
        <div style={{ width: 560, height: 630, display: "flex", background: "#222" }}>
          {img && <img src={img} width={560} height={630} style={{ objectFit: "cover" }} alt="" />}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 56 }}>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 900, letterSpacing: 4 }}>
            <span style={{ background: "#f2efe8", color: "#0a0a0a", padding: "0 8px" }}>UN</span>
            <span>WELCOME</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 64, fontWeight: 900, lineHeight: 1, textTransform: "uppercase" }}>{p?.title ?? "Not for everyone."}</div>
            {p && <div style={{ marginTop: 24, fontSize: 36, color: "#c9c5bc" }}>{formatMoney(p.price_cents)}</div>}
          </div>
          <div style={{ fontSize: 22, color: "#8b8a85", letterSpacing: 3, textTransform: "uppercase" }}>Not for everyone. Thankfully.</div>
        </div>
      </div>
    ),
    size,
  );
}
