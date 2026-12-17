import { CircleAlert, CircleCheck, Info, Sparkles, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@hirevine/ui/components/alert";

export type NoteTone = "warning" | "success" | "info" | "ai" | "danger";

const TONES: Record<NoteTone, { variant: "warning" | "success" | "info" | "violet" | "danger"; icon: LucideIcon }> = {
  warning: { variant: "warning", icon: TriangleAlert },
  success: { variant: "success", icon: CircleCheck },
  info: { variant: "info", icon: Info },
  ai: { variant: "violet", icon: Sparkles },
  danger: { variant: "danger", icon: CircleAlert },
};

/** A colour-coded callout: amber warns, green is good news, blue explains, violet is an AI notice,
 *  red is a blocker. The icon sits in the heading, so colour is never the only signal. */
export function Note({ tone = "info", title, children }: { tone?: NoteTone; title: string; children?: ReactNode }) {
  const { variant, icon: Icon } = TONES[tone];
  return (
    <Alert variant={variant}>
      <AlertTitle>
        <Icon aria-hidden />
        {title}
      </AlertTitle>
      {children ? <AlertDescription>{children}</AlertDescription> : null}
    </Alert>
  );
}
