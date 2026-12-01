import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "DAU LMS & Secure Call",
  description: "Self-hosted Learning Management System and end-to-end encrypted live classes for Dhirubhai Ambani University (formerly DA-IICT)",
  icons: {
    icon: "/dau-mark.png",
  },
};

// The ERP font. next/font downloads it at build time and serves it from this server,
// so visitors never contact Google.
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });

export const viewport: Viewport = {
  themeColor: "#2b2f33", // ERP charcoal (browser bar on phones)
};

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var t = localStorage.getItem('lms-theme') || 'light';
    var r = (t === 'light' || t === 'dark')
      ? t
      : (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.dataset.theme = r;
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${montserrat.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
