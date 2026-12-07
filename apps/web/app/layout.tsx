import type { Metadata, Viewport } from "next";

import { AuthProvider } from "@/lib/auth-provider";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("http://localhost:3000"),
  title: {
    default: "ZarX Exchange — ترمینال معاملات پیپر",
    template: "%s · ZarX Exchange",
  },
  description:
    "صرافی کریپتوی ZarX؛ موتور تطبیق Rust، دفتر سفارش زنده، پورتفوی پیپر و دستیار هوش مصنوعی متصل به MCP. بدون پول واقعی.",
  applicationName: "ZarX Exchange",
  icons: {
    icon: "/favicon.svg",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "ZarX Exchange",
    description:
      "ترمینال معاملات کریپتو با موتور تطبیق Rust و دستیار هوش مصنوعی متصل به MCP.",
    type: "website",
    locale: "fa_IR",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#070b14",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
