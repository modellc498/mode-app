import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter, Jost } from "next/font/google";
import "./globals.css";
import "./story-controls.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const display = Cormorant_Garamond({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

const splashSans = Jost({
  subsets: ["latin"],
  display: "block",
  variable: "--font-splash-sans",
  weight: "300",
  preload: true,
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "MODE — Matching Outfit Design Engine",
  description:
    "A high-fidelity fashion atelier: digitize garments, match outfits, and follow houses in real time.",
  applicationName: "MODE",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "MODE",
  },
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#050308",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable} ${splashSans.variable} h-full antialiased`} data-theme="dark" style={{ backgroundColor: "#050308" }} suppressHydrationWarning>
      <head>
        {/* Launch fix: start the splash image downloads with the HTML, before any JS runs */}
        <link rel="preload" as="image" href="/splash-nebula.jpg" fetchPriority="high" />
        <link rel="preload" as="image" href="/splash-stars.jpg" fetchPriority="high" />
        <link rel="preload" as="image" href="/splash-sphere.png" fetchPriority="high" />
        <link rel="preload" as="image" href="/splash-nebula-lens.jpg" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(()=>{try{document.documentElement.dataset.splashLock="1";document.documentElement.dataset.theme="dark";document.documentElement.style.colorScheme="dark";document.documentElement.style.backgroundColor="#050308";if(window.__MODE_NATIVE__)document.documentElement.dataset.native="1";}catch(e){}})();`,
          }}
        />
      </head>
      <body className="atelier-field min-h-full text-[var(--text)]" style={{ backgroundColor: "#050308" }}>{children}</body>
    </html>
  );
}
