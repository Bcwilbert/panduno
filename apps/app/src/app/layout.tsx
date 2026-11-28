import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const fredoka = localFont({ src: "./fonts/fredoka.woff2", variable: "--font-fredoka", weight: "300 700", display: "swap" });
const corpo = localFont({ src: "./fonts/figtree.woff2", variable: "--font-corpo", weight: "300 900", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Panduno", template: "%s · Panduno" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#4c3429" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${fredoka.variable} ${corpo.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
