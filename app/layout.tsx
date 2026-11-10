import type { Metadata, Viewport } from "next";
import { AwwwardsBadge } from "@/components/ui/awwwards-badge";
import "./globals.css";

const TITLE = "Reli Studio — immersive web experiences";
const DESCRIPTION =
  "Websites where filmed things become 3D you can touch. Scroll-driven, under glass. Shirrel is a creative developer working in WebGL, 3D, and scroll-driven motion. Availability for Q4 launches.";

// The site lives at reliwebgl.com; the studio's mail lives at reli.studio.
// Every absolute URL resolves against the site; the mailto stays where the
// inbox is.
export const metadata: Metadata = {
  metadataBase: new URL("https://reliwebgl.com"),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    siteName: "Reli Studio",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0806",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          href="/fonts/grofler-piscaro.woff2"
          crossOrigin="anonymous"
        />
        {/* the models' decoder, fetched beside them rather than after them */}
        <link
          rel="preload"
          as="fetch"
          href="/draco/draco_wasm_wrapper.js"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          as="fetch"
          href="/draco/draco_decoder.wasm"
          crossOrigin="anonymous"
        />
        {/* the models and the clip, asked for before the scripts that load them have run */}
        {["/models/bee-phone.glb", "/models/blossom-phone.glb", "/video/bee-1100.mp4"].map((href) => (
          <link
            key={href}
            rel="preload"
            as="fetch"
            href={href}
            media="(pointer: coarse)"
            crossOrigin="anonymous"
          />
        ))}
        {["/models/bee.glb", "/models/blossom.glb", "/video/bee-1600.mp4"].map((href) => (
          <link
            key={href}
            rel="preload"
            as="fetch"
            href={href}
            media="not all and (pointer: coarse)"
            crossOrigin="anonymous"
          />
        ))}
      </head>
      <body>
        <a
          href="#read"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded focus:bg-[var(--color-ink)] focus:px-4 focus:py-2 focus:text-[var(--color-ground)]"
        >
          Skip the opening
        </a>
        {children}
        <AwwwardsBadge />
      </body>
    </html>
  );
}
