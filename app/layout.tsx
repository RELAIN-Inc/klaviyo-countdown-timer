import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const inter = localFont({
  src: [
    { path: "../assets/fonts/inter-latin-400-normal.woff2", weight: "400" },
    { path: "../assets/fonts/inter-latin-600-normal.woff2", weight: "600" },
    { path: "../assets/fonts/inter-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-body",
  fallback: ["Helvetica", "sans-serif"],
  adjustFontFallback: false,
});

const montserrat = localFont({
  src: [
    { path: "../assets/fonts/montserrat-latin-700-normal.woff2", weight: "700" },
    { path: "../assets/fonts/montserrat-latin-900-normal.woff2", weight: "900" },
  ],
  variable: "--font-display",
  fallback: ["Arial Black", "sans-serif"],
  adjustFontFallback: false,
});

// Every page depends on the login and on settings that can change after the build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Countdown timer for Klaviyo",
  description: "Create a countdown timer GIF for your emails and copy the HTML into Klaviyo.",
  robots: { index: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${montserrat.variable}`}>
      <body>{children}</body>
    </html>
  );
}
