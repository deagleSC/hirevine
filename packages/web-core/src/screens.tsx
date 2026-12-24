// Screens every role app shares: sign-in and sign-up, and the guard that keeps each app to its role.
// Router-agnostic: apps pass `navigate` and their own link for switching between the two forms.
import { ArrowRight, LogOut } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Spinner } from "@hirevine/ui/components/spinner";
import { AuthForm, type AuthMode, type AuthValues } from "@hirevine/ui/blocks/auth-form";
import { AuthLayout } from "@hirevine/ui/blocks/auth-layout";
import { HirevineLogo } from "@hirevine/ui/blocks/hirevine-mark";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";

import { appFor, ROLE_LABEL, type AppUrls } from "./apps";
import type { Role } from "./auth";
import { errorMessage } from "./errors";
import { useAuth, useAuthClient } from "./react";

export interface AuthPageProps {
  mode: AuthMode;
  role: Role;
  tagline: string;
  title: string;
  description?: string;
  /** The link to the other form, or null when the role can't sign up (admin). */
  switchLink?: ReactNode;
  onDone: () => void;
  marketingUrl?: string;
}

export function AuthPage({ mode, role, tagline, title, description, switchLink, onDone, marketingUrl = "/" }: AuthPageProps) {
  useTabTitle(title);
  const auth = useAuthClient();
  const [error, setError] = useState<string | null>(null);

  async function submit(v: AuthValues) {
    setError(null);
    try {
      if (mode === "sign-up") {
        if (role === "admin") throw new Error("Admins can't sign up");
        await auth.signUp({ email: v.email, password: v.password, displayName: v.displayName, role, workspaceName: v.workspaceName });
      } else {
        await auth.signIn(v.email, v.password);
      }
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  // Passwords can't be reset by email yet, so the way back in is through us.
  const footer =
    mode === "sign-in" && role !== "admin" ? (
      <div className="flex flex-col gap-2">
        <div>{switchLink}</div>
        <div>
          Can't sign in?{" "}
          <a href={`${marketingUrl.replace(/\/$/, "")}/contact?topic=account`} className="text-link hover:opacity-80">
            Contact support
          </a>
        </div>
      </div>
    ) : (
      switchLink
    );

  return (
    <AuthLayout tagline={tagline} homeHref={marketingUrl}>
      <AuthForm mode={mode} withWorkspace={role === "manager"} title={title} description={description} error={error} onSubmit={submit} footer={footer} />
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
        <h1 className="font-heading text-2xl font-semibold tracking-tight">We can't find that page</h1>
        <p className="text-muted-foreground">The link may be old, or the address has a typo.</p>
      </div>
      <Button asChild>
        <a href={homeHref}>{homeLabel}</a>
      </Button>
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
          <h1 className="font-heading text-2xl font-semibold tracking-tight">This app is for {ROLE_LABEL[role]}s</h1>
          <p className="text-muted-foreground">
            You're signed in as {state.user.email}, a {ROLE_LABEL[theirs]} account. Open your own app, or sign out to use another account.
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
