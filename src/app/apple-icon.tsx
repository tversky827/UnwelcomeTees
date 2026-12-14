import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0a0a" }}>
        <svg width="140" height="140" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="22" fill="none" stroke="#f2efe8" strokeWidth="6" />
          <path d="M17 47 47 17" stroke="#ff3b1f" strokeWidth="6" />
        </svg>
      </div>
    ),
    size,
  );
}
