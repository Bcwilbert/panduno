import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const fredoka = localFont({
  src: "./fonts/fredoka.woff2",
  variable: "--font-fredoka",
  weight: "300 700",
  display: "swap",
});
const corpo = localFont({
  src: "./fonts/figtree.woff2",
  variable: "--font-corpo",
  weight: "300 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Panduno · Central", template: "%s · Panduno Central" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${fredoka.variable} ${corpo.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
