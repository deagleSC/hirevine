// Screens every role app shares: sign-in and sign-up, and the guard that keeps each app to its role.
// Router-agnostic: apps pass `navigate` and their own link for switching between the two forms.
import { ArrowRight, LogOut } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Note } from "@hirevine/ui/blocks/note";
import { AuthForm, NewPasswordForm, type AuthMode, type AuthValues } from "@hirevine/ui/blocks/auth-form";
import { AuthLayout, type Tagline } from "@hirevine/ui/blocks/auth-layout";
import { HirevineLogo } from "@hirevine/ui/blocks/hirevine-mark";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";

import { appFor, ROLE_LABEL, type AppUrls } from "./apps";
import type { Role } from "./auth";
import { ApiError, errorMessage } from "./errors";
import { linkCode } from "./link";
import { reportCrash } from "./monitoring";
import { reloadIfOutdated } from "./new-version";
import { useAuth, useAuthClient } from "./react";

export interface AuthPageProps {
  mode: AuthMode;
  role: Role;
  tagline: Tagline;
  title: string;
  description?: string;
  /** The link to the other form, at the top. Left out when the role can't sign up (admin). */
  switchLink?: ReactNode;
  /** Under the form, below the line about support or terms: a way on for someone who is in the wrong place. */
  aside?: ReactNode;
  onDone: () => void;
  marketingUrl?: string;
}

export function AuthPage({ mode, role, tagline, title, description, switchLink, aside, onDone, marketingUrl = "/" }: AuthPageProps) {
  useTabTitle(title);
  const auth = useAuthClient();
  const [error, setError] = useState<string | null>(null);

  async function submit(v: AuthValues) {
    setError(null);
    try {
      if (mode === "sign-up") {
        // Hiring accounts open from an invite (the manager app's own page), and admins from the command line.
        if (role !== "candidate") throw new Error("Self-registration is available to candidates only");
        await auth.signUp({ email: v.email, password: v.password, displayName: v.displayName, role });
      } else {
        await auth.signIn(v.email, v.password);
      }
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const site = marketingUrl.replace(/\/$/, "");
  const link = "text-link hover:opacity-80";
  const footer =
    role === "admin" ? null : (
      <div className="flex flex-col gap-5">
        {mode === "sign-up" ? (
          <p className="text-xs">
            By continuing, you agree to our <a href={`${site}/terms`} className={link}>Terms</a> and <a href={`${site}/privacy`} className={link}>Privacy policy</a>.
          </p>
        ) : (
          // Passwords can't be reset by email yet, so the way back in is through us.
          <p>
            Trouble signing in? <a href={contactUrl(marketingUrl)} className={link}>Contact support</a>
          </p>
        )}
        {aside ? <p className="border-t pt-5">{aside}</p> : null}
      </div>
    );

  return (
    <AuthLayout tagline={tagline} action={switchLink} homeHref={marketingUrl}>
      <AuthForm mode={mode} title={title} description={description} error={error} onSubmit={submit} footer={footer} />
    </AuthLayout>
  );
}

const contactUrl = (marketingUrl: string) => `${marketingUrl.replace(/\/$/, "")}/contact?topic=account`;

/** Where a password reset link lands. The link carries a one-time token after the #, so servers never see it. */
export function ResetPasswordPage({ tagline, marketingUrl = "/", signInHref = "/sign-in" }: { tagline: Tagline; marketingUrl?: string; signInHref?: string }) {
  const [token] = useState(linkCode);
  const [state, setState] = useState<"form" | "saved" | "ended">(token ? "form" : "ended");
  const [error, setError] = useState<string | null>(null);
  const auth = useAuthClient();
  const title = state === "saved" ? "Password changed" : state === "ended" ? "This link is no longer valid" : "Set a new password";
  useTabTitle(title);

  async function submit(password: string) {
    setError(null);
    try {
      await auth.resetPassword(token, password);
      setState("saved");
    } catch (err) {
      if (err instanceof ApiError && err.code === "reset_link_ended") setState("ended");
      else setError(errorMessage(err));
    }
  }

  return (
    <AuthLayout tagline={tagline} homeHref={marketingUrl}>
      <div className="flex flex-col gap-6">
        <h1 className="text-center font-heading text-2xl font-semibold tracking-tight">{title}</h1>
        {state === "form" ? <NewPasswordForm error={error} onSubmit={submit} /> : null}
        {state === "saved" ? (
          <>
            <Note tone="success" title="Sign in with your new password." />
            <Button asChild>
              <a href={signInHref}>Sign in</a>
            </Button>
          </>
        ) : null}
        {state === "ended" ? (
          <>
            <p className="text-center text-muted-foreground">It has already been used, has expired or is incomplete. Contact us to request a new one.</p>
            <Button asChild>
              <a href={contactUrl(marketingUrl)}>Contact support</a>
            </Button>
          </>
        ) : null}
      </div>
    </AuthLayout>
  );
}

export function FullScreenSpinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex h-svh items-center justify-center" role="status" aria-live="polite">
      <Spinner className="size-6" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** An address the app doesn't have: says so and gives a way back, instead of a blank page. */
export function NotFoundScreen({ homeHref = "/", homeLabel }: { homeHref?: string; homeLabel: string }) {
  useTabTitle("Page not found");
  return (
    <main className="flex h-svh flex-col items-center justify-center gap-6 p-6 text-center">
      <HirevineLogo />
      <div className="max-w-md space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Page not found</h1>
        <p className="text-muted-foreground">The page may have moved, or the address may be incorrect.</p>
      </div>
      <Button asChild>
        <a href={homeHref}>{homeLabel}</a>
      </Button>
    </main>
  );
}

/** A screen that crashed. A tab from before a release reloads by itself, because the new version fixes it; anything else
 *  is reported and leaves the person a way on, instead of the router's bare error text. */
export function CrashScreen({ error, homeHref = "/", homeLabel }: { error: unknown; homeHref?: string; homeLabel: string }) {
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    void reloadIfOutdated().then((reloading) => {
      if (reloading) return;
      reportCrash(error);
      setChecking(false);
    });
  }, [error]);
  if (checking) return <FullScreenSpinner />;
  return (
    <main role="alert" className="flex h-svh flex-col items-center justify-center gap-6 p-6 text-center">
      <HirevineLogo />
      <div className="max-w-md space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">This page could not be displayed</h1>
        <p className="text-muted-foreground">Your saved work is not affected. Reload the page, and contact support if the problem continues.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Button variant="outline" asChild>
          <a href={homeHref}>{homeLabel}</a>
        </Button>
      </div>
    </main>
  );
}

/** Renders children only for a signed-in user with `role`. Signed out: `onSignedOut` (go to sign-in).
 *  Another role: a screen that links to that role's own app. */
export function RoleGate({ role, urls, onSignedOut, children }: { role: Role; urls: AppUrls; onSignedOut: () => void; children: ReactNode }) {
  const state = useAuth();
  const auth = useAuthClient();
  const signedOut = state.status === "signed-out";
  useEffect(() => {
    if (signedOut) onSignedOut();
  }, [signedOut, onSignedOut]);
  if (state.status === "loading") return <FullScreenSpinner />;
  if (state.status === "signed-out") return <FullScreenSpinner label="Redirecting to sign-in" />;
  if (state.user.role !== role) {
    const theirs = state.user.role;
    return (
      <main className="flex h-svh flex-col items-center justify-center gap-6 p-6 text-center">
        <HirevineLogo />
        <div className="max-w-md space-y-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">This application is for {ROLE_LABEL[role]}s</h1>
          <p className="text-muted-foreground">
            You are signed in as {state.user.email}, a {ROLE_LABEL[theirs]} account. Open the application for your account, or sign out to use a different one.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <a href={appFor(theirs, urls)}>
              Open the {ROLE_LABEL[theirs]} app <ArrowRight aria-hidden />
            </a>
          </Button>
          <Button variant="outline" onClick={() => void auth.signOut()}>
            <LogOut aria-hidden /> Sign out
          </Button>
        </div>
      </main>
    );
  }
  return <>{children}</>;
}
