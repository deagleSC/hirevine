import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { LinkDialog, type OneTimeLink } from "@hirevine/ui/blocks/link-dialog";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Button } from "@hirevine/ui/components/button";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { APP_URLS } from "../env";
import { dateTime } from "../lib/format";

type User = Pick<Schemas["AdminUser"], "id" | "email" | "display_name" | "role" | "status">;

/** Makes a one-time link the person uses to choose a new password. The admin sends it, and never sees the password. */
export function ResetPassword({ user }: { user: User }) {
  const [made, setMade] = useState<{ link: OneTimeLink; until: string } | null>(null);
  const create = useMutation({
    mutationFn: (reason: string) =>
      unwrap(api.POST("/v1/admin/users/{user_id}/password-reset", { params: { path: { user_id: user.id } }, body: { reason } })),
    onSuccess: (data) => {
      const url = `${data.user.role === "candidate" ? APP_URLS.candidate : APP_URLS.manager}/reset-password#${data.token}`;
      const until = dateTime(data.expires_at);
      const body = `Hello ${data.user.display_name},\n\nUse this link to set a new Hirevine password:\n${url}\n\nThe link can be used once and expires on ${until}. If you did not request this, you can ignore this message and your password will not change.`;
      setMade({ until, link: { url, email: data.user.email, subject: "Set a new Hirevine password", body } });
    },
  });
  if (user.role === "admin" || user.status !== "active") return null;
  return (
    <>
      <ReasonDialog
        trigger={<Button variant="ghost" size="sm">Reset password</Button>}
        title={`Reset ${user.display_name}'s password?`}
        description="Generates a link for you to send to the user, who then sets a new password. The current password remains valid until then."
        confirmLabel="Generate link"
        onConfirm={(reason) => create.mutateAsync(reason)}
      />
      <LinkDialog
        link={made?.link ?? null}
        title="Send this link to the account owner"
        description={`Send it only to ${user.email}. Anyone who opens it can take control of the account.`}
        hint={`This link is shown only once. It can be used once and expires on ${made?.until ?? ""}. Generating a new link replaces it.`}
        onClose={() => setMade(null)}
      />
    </>
  );
}
