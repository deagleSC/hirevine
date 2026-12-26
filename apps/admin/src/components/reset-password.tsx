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
      const body = `Hi ${data.user.display_name},\n\nUse this link to choose a new Hirevine password:\n${url}\n\nIt works once, until ${until}. If you didn't ask for it, ignore this message and your password stays the same.`;
      setMade({ until, link: { url, email: data.user.email, subject: "Choose a new Hirevine password", body } });
    },
  });
  if (user.role === "admin" || user.status !== "active") return null;
  return (
    <>
      <ReasonDialog
        trigger={<Button variant="outline" size="sm">Reset password</Button>}
        title={`Reset ${user.display_name}'s password?`}
        description="You get a link to send them, and they choose the new password. Their current one works until they do."
        confirmLabel="Make the link"
        onConfirm={(reason) => create.mutateAsync(reason)}
      />
      <LinkDialog
        link={made?.link ?? null}
        title="Send this link to its owner"
        description={`Email it to ${user.email} and nowhere else: whoever opens it can take over the account.`}
        hint={`Shown only now. It works once, until ${made?.until ?? ""}. A new link replaces it.`}
        onClose={() => setMade(null)}
      />
    </>
  );
}
