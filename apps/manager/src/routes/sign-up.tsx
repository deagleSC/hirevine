import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { AuthForm, type AuthValues } from "@hirevine/ui/blocks/auth-form";
import { AuthLayout, type Tagline } from "@hirevine/ui/blocks/auth-layout";
import { Button } from "@hirevine/ui/components/button";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { ApiError, errorMessage, linkCode, unwrap } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";
import { FullScreenSpinner } from "@hirevine/web-core/screens";

import { api, auth } from "../api";
import { APP_URLS } from "../env";

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-center font-heading text-2xl font-semibold tracking-tight text-balance">{title}</h1>
      {children}
    </div>
  );
}

/** Where an invite's link lands, and the only way to a hiring account. Without a live invite it says why, and how to
 *  get one. The link's code sits after the #, so servers never see it. */
export function SignUpPage({ tagline, onDone }: { tagline: Tagline; onDone: () => void }) {
  useTabTitle("Create your hiring account");
  const [code] = useState(linkCode);
  const [error, setError] = useState<string | null>(null);
  const me = useAuth();
  const offer = useQuery({
    queryKey: ["invite", code],
    queryFn: () => unwrap(api.POST("/v1/identity/invites/check", { body: { code } })),
    enabled: code !== "",
    // Signing up uses the invite, so a second look would call it dead.
    staleTime: Infinity,
    refetchOnReconnect: false,
    retry: (n, err) => !(err instanceof ApiError && err.status < 500) && n < 2,
  });

  async function submit(v: AuthValues) {
    setError(null);
    try {
      await auth.signUp({ email: v.email, password: v.password, displayName: v.displayName, role: "manager", inviteCode: code });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const content = () => {
    if (!code || offer.error) {
      const failed = offer.error;
      const detail = failed instanceof ApiError ? failed.detail : undefined;
      return (
        <Message title={failed ? errorMessage(failed) : "Hiring accounts require an invitation"}>
          <p className="text-center text-balance text-muted-foreground">
            {failed
              ? (detail ?? "Please try the link again in a minute.")
              : "If your organisation uses Hirevine, ask an administrator for an invitation. Otherwise, request access and tell us what you are hiring for."}
          </p>
          <Button asChild>
            <a href={`${APP_URLS.marketing}/hiring-teams#contact`}>Request access</a>
          </Button>
        </Message>
      );
    }
    if (!offer.data) return null;
    const { email, organisation, new_organisation, listings, role } = offer.data;
    if (me.status === "signed-in") {
      return (
        <Message title="This invitation is for a new account">
          <p className="text-center text-muted-foreground">
            It was sent to {email}, and you are signed in as {me.user.email}. Sign out to accept it.
          </p>
          <Button onClick={() => void auth.signOut()}>Sign out</Button>
        </Message>
      );
    }
    return (
      <AuthForm
        mode="sign-up"
        email={email}
        title={new_organisation ? `Set up ${organisation} on Hirevine` : `Join ${organisation} on Hirevine`}
        description={
          new_organisation
            ? `You will be the first administrator, with ${listings === 1 ? "1 listing" : `${listings} listings`} to publish.`
            : role === "admin"
              ? "You will have administrator access, including team management."
              : "You will be able to create listings, review candidates and make decisions."
        }
        error={error}
        onSubmit={submit}
        footer={
          <p className="text-xs">
            By continuing, you agree to our <a href={`${APP_URLS.marketing}/terms`} className="text-link hover:opacity-80">Terms</a> and{" "}
            <a href={`${APP_URLS.marketing}/privacy`} className="text-link hover:opacity-80">Privacy policy</a>.
          </p>
        }
      />
    );
  };

  if (me.status === "loading" || (code && offer.isPending)) return <FullScreenSpinner label="Opening your invitation" />;
  return (
    <AuthLayout tagline={tagline} action={<Button asChild variant="ghost"><Link to="/sign-in">Sign in</Link></Button>} homeHref={APP_URLS.marketing}>
      {content()}
    </AuthLayout>
  );
}
