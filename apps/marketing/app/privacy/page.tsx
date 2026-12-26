import { PageHeading, Prose } from "@/components/page-parts";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Privacy",
  description: "What Hirevine’s website and apps keep about you, what is removed before any AI reads a resume, and how to ask for a copy or deletion.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <>
      <PageHeading title="Privacy" intro="Last updated 25 December 2026. Draft for the preview, pending legal review." />
      <Prose>
        <h2>This website</h2>
        <p>
          This site&apos;s contact form sends us
          your name, email address and message, and the form for hiring teams also your company and its size. We keep
          them to answer you. If you choose the light or dark theme,
          your browser stores that choice, and links to our apps pass it on. Our hosting provider (Vercel) keeps standard server logs, such as IP addresses and request
          times, to operate and secure the service.
        </p>
        <h2 id="cookies" className="scroll-mt-20">Cookies and counting visits</h2>
        <p>
          We ask before counting visits with PostHog, an analytics company. If you decline, or don&apos;t answer, nothing is
          sent and nothing is stored. If you accept, PostHog&apos;s code sets a cookie that lasts up to a year and stores
          an ID in your browser. PostHog then tells us which pages are visited, how people found the site, their
          approximate location and type of device, and clicks on &ldquo;Contact us&rdquo; and &ldquo;Sign in&rdquo;. It keeps this on
          servers in the European Union. We don&apos;t use it for advertising, we don&apos;t record your screen, and we
          never send it what you type in a form.
        </p>
        <p>
          You can change your answer with &ldquo;Cookie choices&rdquo; at the foot of every page. Declining there stops the
          counting and removes the cookie and the ID. The Hirevine apps don&apos;t count visits this way.
        </p>
        <h2>The Hirevine apps</h2>
        <p>
          When you join as a hiring team or apply to a job, the Hirevine apps process your account details, applications,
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
          <li>Hiring teams control their listings and can close them at any time. Their admins decide who in the organisation has an account.</li>
          <li>
            To ask for a copy of your data, a correction or its deletion, contact support from the app, or use the{" "}
            <a href="/contact?topic=data">contact form</a> with the address on your account.
          </li>
        </ul>
      </Prose>
    </>
  );
}
