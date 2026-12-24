import type { Metadata } from "next";

import { CONTACT_EMAIL, LINKS, SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/site";

/** The pictures in public/share, 2400 by 1260. `pnpm screens:marketing share` retakes them. */
const SHARE = {
  home: "Hiring that shows its work. A candidate’s four scores beside the evidence for them.",
  "hiring-teams": "Screen every applicant fairly. Decide every hire yourself. The candidates board in Hirevine.",
  jobseekers: "Apply once. Know where you stand. An application and its outcome on a phone.",
  "responsible-ai": "Screening you can explain to every candidate. Four measured results.",
};

type Page = {
  /** Without the site's name, which is added, unless `wholeTitle` is set. About 50 characters fit in search results. */
  title: string;
  wholeTitle?: boolean;
  /** Up to about 155 characters. */
  description: string;
  path: string;
  share?: keyof typeof SHARE;
};

/** Everything a page says about itself to search engines and link previews. Next.js replaces `openGraph` as a whole
 *  instead of merging it, so a page that only set its title would be shared as the home page. */
export function pageMetadata({ title, wholeTitle, description, path, share = "home" }: Page): Metadata {
  const full = wholeTitle ? title : `${title} | ${SITE_NAME}`;
  const image = { url: `/share/${share}.png`, width: 2400, height: 1260, alt: SHARE[share] };
  return {
    title: { absolute: full },
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN", title: full, description, url: path, images: [image] },
    twitter: { card: "summary_large_image", title: full, description, images: [image] },
  };
}

const organization = () => ({ "@id": `${siteUrl()}/#organization` });

/** Who runs the site and what it's called, once, on the home page. */
export function siteSchema() {
  const url = siteUrl();
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        ...organization(),
        name: SITE_NAME,
        url,
        logo: `${url}/icon-512.png`,
        description: SITE_DESCRIPTION,
        email: CONTACT_EMAIL,
        contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: CONTACT_EMAIL, url: `${url}/contact` },
        sameAs: [LINKS.github],
      },
      { "@type": "WebSite", "@id": `${url}/#website`, name: SITE_NAME, url, inLanguage: "en-IN", publisher: organization() },
    ],
  };
}

export function appSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: siteUrl(),
    description: SITE_DESCRIPTION,
    publisher: organization(),
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  };
}
