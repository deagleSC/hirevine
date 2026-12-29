/** Site-wide constants and URLs for the Hirevine marketing site. */

export const SITE_NAME = "Hirevine";
export const SITE_DESCRIPTION =
  "AI candidate screening software that reviews resumes, take-homes, assessments and interviews, quotes its evidence, and leaves every decision to your team.";

function url(name: string, fallback: string): string {
  return (process.env[name]?.trim() || fallback).replace(/\/+$/, "");
}

export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3002";
}

const dev = process.env.NODE_ENV !== "production";
export const MANAGER_URL = url("NEXT_PUBLIC_MANAGER_URL", dev ? "http://localhost:5173" : "https://hirevine-manager.vercel.app");
export const CANDIDATE_URL = url("NEXT_PUBLIC_CANDIDATE_URL", dev ? "http://localhost:5174" : "https://hirevine-candidate.vercel.app");
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || "supratik.deagle@gmail.com";

/** PostHog's project key ("phc_…"), which is public. Empty, as in development, means the site counts nobody and asks
 *  nothing. */
export const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() || (dev ? "" : "phc_qtuDJtzZo6zRatHD6FwpWM32PmCcECkr8z8ZfESUbWUk");
/** Where visits are sent: PostHog's servers in the EU. */
export const POSTHOG_HOST = "https://eu.i.posthog.com";

export const LINKS = {
  /** Hiring teams come on by invite, so their first step is to write to us. */
  requestAccess: "/hiring-teams#contact",
  managerSignIn: `${MANAGER_URL}/sign-in`,
  browseJobs: `${CANDIDATE_URL}/jobs`,
  candidateSignUp: `${CANDIDATE_URL}/sign-up`,
  candidateSignIn: `${CANDIDATE_URL}/sign-in`,
  managerSupport: `${MANAGER_URL}/support`,
  candidateSupport: `${CANDIDATE_URL}/support`,
  github: "https://github.com/deagleSC/hirevine",
};

/** Shared page container. */
export const CONTAINER = "mx-auto w-full max-w-[90rem] px-4 sm:px-6 lg:px-12";

export const HIRING = "/hiring-teams";
export const JOBSEEKERS = "/jobseekers";

export const AUDIENCES = [
  { label: "For hiring teams", href: HIRING },
  { label: "For jobseekers", href: JOBSEEKERS },
];

/** Every page links to the others by what they are about. */
export const FOOTER = [
  {
    title: "Product",
    links: [
      { label: "AI screening for hiring teams", href: HIRING },
      { label: "Pricing", href: `${HIRING}#pricing` },
      { label: "Request access", href: LINKS.requestAccess },
    ],
  },
  {
    title: "Jobseekers",
    links: [
      { label: "How it works", href: JOBSEEKERS },
      { label: "Browse open roles", href: LINKS.browseJobs },
      { label: "Create an account", href: LINKS.candidateSignUp },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Responsible AI", href: "/responsible-ai" },
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
      { label: "GitHub", href: LINKS.github },
    ],
  },
];

/** Measured on synthetic data with the production code paths (docs/engineering, phases 2 and 4, on openai/gpt-oss-120b). */
export const RESULTS = [
  { value: "0.981", label: "Rank agreement with labelled resumes", note: "12 resumes in 3 bands. 1 is perfect agreement.", chart: { kind: "meter", share: 0.981 } },
  { value: "0%", label: "Bias variants over tolerance", note: "42 swaps of names and gendered signals. None moved a score beyond run-to-run noise.", chart: { kind: "dots", total: 42, filled: 0 } },
  { value: "100%", label: "Planted prompt injections flagged", note: "12 of 12 caught. None raised a score beyond noise.", chart: { kind: "dots", total: 12, filled: 12 } },
  { value: "1.7", label: "Points: the largest change when an assessment is graded again", note: "On a scale of 0 to 100. Our limit, at the end of the bar, is 5.", chart: { kind: "meter", share: 1.7 / 5 } },
] as const;

export type Result = (typeof RESULTS)[number];
