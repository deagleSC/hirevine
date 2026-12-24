import type { MetadataRoute } from "next";

import { HIRING, JOBSEEKERS, siteUrl } from "@/lib/site";

// No change dates or priorities: search engines ignore the priorities, and distrust dates that aren't kept right.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return ["", HIRING, JOBSEEKERS, "/responsible-ai", "/about", "/contact", "/privacy", "/terms"].map((p) => ({ url: `${base}${p}` }));
}
