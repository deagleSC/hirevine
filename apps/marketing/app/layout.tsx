import "./globals.css";

import { THEME_SCRIPT } from "@hirevine/config/theme";
import { UiProvider } from "@hirevine/ui/blocks/theme-provider";
import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import type { ReactNode } from "react";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { CANDIDATE_URL, KEYWORDS, MANAGER_URL, SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/site";

const fontSans = Outfit({ subsets: ["latin"], variable: "--font-outfit" });
const TITLE = `${SITE_NAME}: hiring that shows its work`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: TITLE, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  keywords: KEYWORDS,
  applicationName: SITE_NAME,
  icons: { icon: "/app-logo.png", apple: "/app-logo.png" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    images: [{ url: "/share.png", width: 2400, height: 1260, alt: "Hiring that shows its work. A candidate's four scores beside the evidence for them." }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: SITE_DESCRIPTION, images: ["/share.png"] },
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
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
          <SiteHeader />
          <main id="main" className="flex-1">{children}</main>
          <SiteFooter />
        </UiProvider>
      </body>
    </html>
  );
}
