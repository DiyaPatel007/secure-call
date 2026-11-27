import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "DAU LMS & Secure Call",
  description: "Self-hosted Learning Management System and end-to-end encrypted live classes for Dhirubhai Ambani University (formerly DA-IICT)",
  icons: {
    icon: "/dau.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#12100e",
};

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var t = localStorage.getItem('lms-theme') || 'system';
    var r = (t === 'light' || t === 'dark')
      ? t
      : (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.dataset.theme = r;
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
