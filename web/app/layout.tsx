import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/fraunces/full-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { Logo } from "@/components/Logo";

const description =
  "An OpenAI-compatible API you pay for in naira by bank transfer. Served by three Bittensor subnets: Chutes, Desearch and Engy.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://terreno.world"),
  title: { default: "Terreno — AI APIs, priced in naira", template: "%s — Terreno" },
  description,
  openGraph: { title: "Terreno — AI APIs, priced in naira", description, siteName: "Terreno", type: "website" },
  twitter: { card: "summary_large_image", title: "Terreno — AI APIs, priced in naira", description },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf6ee" },
    { media: "(prefers-color-scheme: dark)", color: "#171412" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="site">
          <div className="wrap">
            <Link href="/" className="home" aria-label="Terreno home">
              <Logo />
            </Link>
            <nav className="site" aria-label="Main">
              <Link className="link opt" href="/#prices">Prices</Link>
              <Link className="link opt" href="/docs">Docs</Link>
              <Link className="link" href="/dashboard">Dashboard</Link>
              <Link className="btn small" href="/signup">Get an API key</Link>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site">
          <div className="wrap cols">
            <div style={{ maxWidth: 420 }}>
              <Logo size={24} />
              <p style={{ margin: "12px 0 0" }}>
                AI APIs, priced in naira. Inference by Chutes (Bittensor SN64) with Engy (SN53) as backup, search by Desearch (SN22).
              </p>
            </div>
            <div className="links">
              <Link href="/docs">Quickstart</Link>
              <Link href="/#prices">Prices</Link>
              <Link href="/docs#mcp">MCP for agents</Link>
              <Link href="/dashboard">Dashboard</Link>
              <a href="https://github.com/Onasachi/Terreno">GitHub</a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
