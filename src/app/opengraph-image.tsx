import { ImageResponse } from "next/og";

export const alt = "UNWELCOME — Not for everyone. Thankfully.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0a0a0a", color: "#f2efe8", padding: 64 }}>
        <div style={{ fontSize: 22, color: "#8b8a85", letterSpacing: 6, textTransform: "uppercase" }}>Printed on demand · Zero apologies</div>
        <div style={{ display: "flex", fontSize: 190, fontWeight: 900, letterSpacing: -2, lineHeight: 1 }}>
          <span style={{ background: "#f2efe8", color: "#0a0a0a", padding: "0 12px" }}>UN</span>
          <span>WELCOME</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34 }}>
          <span>Not for everyone. Thankfully.</span>
          <span style={{ color: "#ff3b1f" }}>✕</span>
        </div>
      </div>
    ),
    size,
  );
}
