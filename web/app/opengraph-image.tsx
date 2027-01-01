import { ImageResponse } from "next/og";

export const alt = "Terreno — AI APIs, priced in naira";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0b3d2e", color: "#f7f4ec", padding: 72 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="8" fill="#3ccb8e" />
            <path d="M7 8.5h14.5v4.6h-5v11.4h-4.6V13.1H7z" fill="#04130c" />
            <circle cx="22.6" cy="22.1" r="2.6" fill="#f08a5d" />
          </svg>
          <div style={{ fontSize: 52, fontWeight: 700, letterSpacing: -2 }}>terreno</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -4, lineHeight: 1.02 }}>Build with AI.</div>
          <div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -4, lineHeight: 1.02, display: "flex" }}>
            Pay in&nbsp;<span style={{ color: "#3ccb8e" }}>naira</span>.
          </div>
          <div style={{ fontSize: 32, color: "#a9c2b5", marginTop: 28 }}>
            An OpenAI-compatible API served by Bittensor subnets. Top up by bank transfer.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
