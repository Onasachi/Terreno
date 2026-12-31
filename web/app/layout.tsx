import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Terreno — AI APIs billed in naira",
  description:
    "An OpenAI-compatible API you pay for in naira. Every request is served by a Bittensor subnet.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site">
          <div className="wrap">
            <Link href="/" className="brand">
              terreno<span>.</span>
            </Link>
            <nav className="site">
              <Link href="/docs">Docs</Link>
              <Link href="/#prices">Prices</Link>
              <Link href="/dashboard">Dashboard</Link>
            </nav>
          </div>
        </header>
        <main>
          <div className="wrap">{children}</div>
        </main>
        <footer className="site">
          <div className="wrap">
            Terreno routes requests to Bittensor subnets: Chutes (SN64) for inference and Desearch (SN22) for
            search. Prices are in naira and include the exchange rate shown on every request.
          </div>
        </footer>
      </body>
    </html>
  );
}
