import type { Metadata, Viewport } from "next";
import { Anton, Archivo, Space_Mono } from "next/font/google";
import { CartProvider } from "@/components/cart/CartProvider";
import { Toaster } from "@/components/ui/Toast";
import { AnalyticsScripts } from "@/components/analytics/AnalyticsScripts";
import "./globals.css";

const anton = Anton({ variable: "--font-anton", weight: "400", subsets: ["latin"], display: "swap" });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], display: "swap" });
const spaceMono = Space_Mono({ variable: "--font-space-mono", weight: ["400", "700"], subsets: ["latin"], display: "swap" });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "UNWELCOME — Not for everyone. Thankfully.", template: "%s | UNWELCOME" },
  description: "Edgy, sarcastic, dark-humor streetwear for people who stopped apologizing. Printed on demand. Not for everyone. Thankfully.",
  applicationName: "UNWELCOME",
  openGraph: { type: "website", siteName: "UNWELCOME", locale: "en_US" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0a0a0a", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anton.variable} ${archivo.variable} ${spaceMono.variable}`}>
      <body className="min-h-dvh">
        <CartProvider>
          {children}
          <Toaster />
        </CartProvider>
        <AnalyticsScripts />
      </body>
    </html>
  );
}
