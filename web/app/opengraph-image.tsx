import { ImageResponse } from "next/og";

export const alt = "Terreno — AI APIs, priced in naira";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#1b3b2e", color: "#fbf6ee", padding: 72 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <circle cx="16" cy="16" r="16" fill="#fbf6ee" />
            <path d="M8.2 9.4h13.2v3.5h-4.85v10.7h-3.5V12.9H8.2z" fill="#1b3b2e" />
            <circle cx="22.2" cy="21.7" r="2.3" fill="#c65d3b" />
          </svg>
          <div style={{ fontSize: 52, fontWeight: 700, letterSpacing: -2 }}>terreno</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -4, lineHeight: 1.02 }}>Build with AI.</div>
          <div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -4, lineHeight: 1.02, display: "flex" }}>
            Pay in&nbsp;<span style={{ color: "#f0b49c" }}>naira</span>.
          </div>
          <div style={{ fontSize: 32, color: "#b8cbbf", marginTop: 28 }}>
            An OpenAI-compatible API served by Bittensor subnets. Top up by bank transfer.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
