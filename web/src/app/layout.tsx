import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DAU Secure Call",
  description: "End-to-end encrypted meetings and online classes for Dhirubhai Ambani University (formerly DA-IICT)",
  icons: {
    icon: "/dau.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#12100e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
