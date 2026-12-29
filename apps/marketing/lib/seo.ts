import type { Metadata } from "next";

import { CONTACT_EMAIL, HIRING, LINKS, SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/site";

/** The pictures in public/share, 1200 by 630: the logo, and on the audience pages the product with it. No words, because
 *  the title is shown right below. `pnpm screens:marketing share` retakes them. */
const SHARE = {
  home: "The Hirevine logo",
  "hiring-teams": "The Hirevine logo above a candidate’s report",
  jobseekers: "The Hirevine logo above three phones: applications, an AI interview and an outcome",
};

type Page = {
  /** Without the site's name, which is added, unless `wholeTitle` is set. Up to 60 characters with it. */
  title: string;
  wholeTitle?: boolean;
  /** Up to 160 characters. */
  description: string;
  path: string;
  share?: keyof typeof SHARE;
};

/** Everything a page says about itself to search engines and link previews. Next.js replaces `openGraph` as a whole
 *  instead of merging it, so a page that only set its title would be shared as the home page. */
export function pageMetadata({ title, wholeTitle, description, path, share = "home" }: Page): Metadata {
  const full = wholeTitle ? title : `${title} | ${SITE_NAME}`;
  const image = { url: `/share/${share}.png`, width: 1200, height: 630, alt: SHARE[share] };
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
    url: `${siteUrl()}${HIRING}`,
    description: SITE_DESCRIPTION,
    publisher: organization(),
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  };
}

/** Where a page sits, for the line above its title in search results. */
export function breadcrumbs(name: string, path: string) {
  const url = siteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: url },
      { "@type": "ListItem", position: 2, name, item: `${url}${path}` },
    ],
  };
}

export function pageSchema(type: "AboutPage" | "ContactPage", name: string, path: string) {
  return { "@context": "https://schema.org", "@type": type, name, url: `${siteUrl()}${path}`, isPartOf: { "@id": `${siteUrl()}/#website` }, about: organization() };
}
