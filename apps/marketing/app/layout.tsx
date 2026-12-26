import "./globals.css";

import { THEME_SCRIPT } from "@hirevine/config/theme";
import { UiProvider } from "@hirevine/ui/blocks/theme-provider";
import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import type { ReactNode } from "react";

import { SiteAnalytics } from "@/components/site-analytics";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { CANDIDATE_URL, MANAGER_URL, SITE_NAME, siteUrl } from "@/lib/site";

const fontSans = Outfit({ subsets: ["latin"], variable: "--font-outfit" });

// What every page shares. Each page adds its own title, address and preview with pageMetadata().
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  applicationName: SITE_NAME,
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/favicon.svg", type: "image/svg+xml" }],
    apple: "/apple-touch-icon.png",
  },
  // Search results may show a large picture and as much of the text as they like.
  robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`dark ${fontSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-svh flex-col bg-background text-foreground antialiased">
        <UiProvider sites={[MANAGER_URL, CANDIDATE_URL]}>
          <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2">
            Skip to content
          </a>
          <SiteAnalytics />
          <SiteHeader />
          {/* A column, so a page can fill what the header and footer leave of the window. */}
          <main id="main" className="flex flex-1 flex-col">{children}</main>
          <SiteFooter />
        </UiProvider>
      </body>
    </html>
  );
}
