import type { Metadata } from "next";

import { PageHero, Prose } from "@/components/page-hero";

export const metadata: Metadata = {
  title: "Privacy",
  description: "Privacy for this website and for the Hirevine apps.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <>
      <PageHero eyebrow="Legal" title="Privacy" intro="Last updated 23 December 2026. Draft for the preview, pending legal review." />
      <Prose>
        <h2>This website</h2>
        <p>
          This marketing site does not use cookies, analytics or tracking, and has no forms. Your browser may store your light or
          dark theme choice locally. Our hosting provider (Vercel) keeps standard server logs, such as IP addresses and request
          times, to operate and secure the service.
        </p>
        <h2>The Hirevine apps</h2>
        <p>
          When you sign up as a hiring team or apply to a job, the Hirevine apps process your account details, applications,
          resumes, take-homes, assessment answers and interview transcripts to run each hiring step. Personal details are removed from resume text
          before any AI model reads it, and interview audio and video are never stored. Automatic deletion after a role closes
          is not switched on yet; it comes before Hirevine opens for live hiring.
        </p>
        <p>
          Candidates read how AI is used on their application, and agree to it, before they apply.
        </p>
        <h2>Your choices</h2>
        <ul>
          <li>Candidates can withdraw an application, and their consent with it, any time before the outcome.</li>
          <li>Hiring teams control their listings and can close them at any time.</li>
        </ul>
      </Prose>
    </>
  );
}
