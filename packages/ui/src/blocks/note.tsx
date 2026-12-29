import { CircleAlert, CircleCheck, Info, Sparkles, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@hirevine/ui/components/alert";
import { cn } from "@hirevine/ui/lib/utils";

export type NoteTone = "info" | "warning" | "success" | "destructive" | "ai";

const ICONS: Record<NoteTone, LucideIcon> = {
  info: Info,
  warning: TriangleAlert,
  success: CircleCheck,
  destructive: CircleAlert,
  ai: Sparkles,
};

/** A callout on a solid background in its type's colour: blue explains, yellow needs attention, green is good news, red
 *  stops progress, indigo is about how AI is used. The icon sits in the heading, so colour is never the only signal.
 *  Say only what is known. `action` is one outline button; on a phone it goes under the text. */
export function Note({ tone = "info", icon, title, action, className, children }: { tone?: NoteTone; icon?: LucideIcon; title: string; action?: ReactNode; className?: string; children?: ReactNode }) {
  const Icon = icon ?? ICONS[tone];
  return (
    <Alert variant={tone} className={cn(action && "sm:grid-cols-[0_1fr_auto]", className)}>
      <AlertTitle>
        <Icon aria-hidden />
        {title}
      </AlertTitle>
      {children ? <AlertDescription><div className="space-y-1">{children}</div></AlertDescription> : null}
      {action ? <div className="col-start-2 mt-2 sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:mt-0 sm:ml-4 sm:self-center">{action}</div> : null}
    </Alert>
  );
}
