import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { AuthForm, type AuthMode, type AuthValues } from "@hirevine/ui/blocks/auth-form";
import { AuthLayout } from "@hirevine/ui/blocks/auth-layout";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { ApiError, errorMessage, linkCode } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";
import { FullScreenSpinner } from "@hirevine/web-core/screens";

import { api, auth } from "../api";
import { APP_URLS } from "../env";
import { unwrap } from "../lib/http";

const listings = (n: number) => (n === 1 ? "1 listing" : `${n} listings`);

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-center font-heading text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  );
}

/** Where an invite link lands: sign up (or in) with the address it was sent to, and its listings are added. */
export function InvitePage({ tagline }: { tagline: string }) {
  useTabTitle("Your invite");
  const [code] = useState(linkCode);
  const [mode, setMode] = useState<AuthMode>("sign-up");
  const [authError, setAuthError] = useState<string | null>(null);
  const me = useAuth();
  const offer = useQuery({
    queryKey: ["invite", code],
    queryFn: () => unwrap(api.POST("/v1/invites/check", { body: { code } })),
    enabled: code !== "",
    // It is used up by redeeming it, so a second look would call it dead.
    staleTime: Infinity,
    refetchOnReconnect: false,
    retry: (n, err) => !(err instanceof ApiError && err.status < 500) && n < 2,
  });
  const redeem = useMutation({ mutationFn: () => unwrap(api.POST("/v1/invites/redeem", { body: { code } })) });

  async function submit(v: AuthValues) {
    setAuthError(null);
    try {
      const user =
        mode === "sign-up"
          ? await auth.signUp({ email: v.email, password: v.password, displayName: v.displayName, role: "manager", workspaceName: v.workspaceName })
          : await auth.signIn(v.email, v.password);
      // If this fails the page shows why, with a button to try again.
      if (user.role === "manager") redeem.mutate();
    } catch (err) {
      setAuthError(errorMessage(err));
    }
  }

  const content = () => {
    if (redeem.data) {
      return (
        <Message title={`${listings(redeem.data.listings)} added`}>
          <Note tone="success" title={`You can have ${listings(redeem.data.listings_quota)} published in all`} />
          <Button asChild>
            <Link to="/">Go to your listings</Link>
          </Button>
        </Message>
      );
    }
    if (!code || offer.error) {
      return (
        <Message title={offer.error ? errorMessage(offer.error) : "This invite link isn't right"}>
          <p className="text-center text-muted-foreground">
            {(offer.error instanceof ApiError && offer.error.detail) || "Open the whole link from the message you got, or ask us for a new one."}
          </p>
          <Button asChild>
            <a href={`${APP_URLS.marketing}/contact?topic=listings`}>Contact support</a>
          </Button>
          <Button asChild variant="ghost">
            <Link to="/">Go to your listings</Link>
          </Button>
        </Message>
      );
    }
    if (!offer.data) return null;
    const { email, listings: n } = offer.data;
    if (me.status === "signed-in" && (me.user.role !== "manager" || me.user.email.toLowerCase() !== email)) {
      return (
        <Message title="This invite is for another account">
          <p className="text-center text-muted-foreground">
            It was sent to {email}, and you're signed in as {me.user.email}. Sign out to use it.
          </p>
          <Button onClick={() => void auth.signOut()}>Sign out</Button>
        </Message>
      );
    }
    if (me.status === "signed-in") {
      return (
        <Message title={`Add ${listings(n)} to ${me.user.workspace?.name ?? "your workspace"}`}>
          {redeem.error ? <Note tone="danger" title={errorMessage(redeem.error)} /> : null}
          <p className="text-center text-muted-foreground">Your invite adds them to the listings you already have.</p>
          <Button disabled={redeem.isPending} onClick={() => redeem.mutate()}>
            Add {listings(n)}
          </Button>
        </Message>
      );
    }
    const signUp = mode === "sign-up";
    return (
      <AuthForm
        key={mode}
        mode={mode}
        withWorkspace
        email={email}
        title={signUp ? "You're invited to Hirevine" : "Sign in to use your invite"}
        description={signUp ? `Create your hiring account and get ${listings(n)} on top of the free plan's.` : `Your invite adds ${listings(n)} to your workspace.`}
        error={authError}
        onSubmit={submit}
        footer={
          <>
            {signUp ? "Already have an account?" : "New to Hirevine?"}{" "}
            <button
              type="button"
              className="rounded-sm text-link outline-none hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => {
                setAuthError(null);
                setMode(signUp ? "sign-in" : "sign-up");
              }}
            >
              {signUp ? "Sign in" : "Create an account"}
            </button>
          </>
        }
      />
    );
  };

  if (me.status === "loading" || (code && offer.isPending)) return <FullScreenSpinner label="Opening your invite" />;
  return (
    <AuthLayout tagline={tagline} homeHref={APP_URLS.marketing}>
      {content()}
    </AuthLayout>
  );
}
