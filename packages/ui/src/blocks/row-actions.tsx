import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@hirevine/ui/components/tooltip";
import { cn } from "@hirevine/ui/lib/utils";

/** The actions column of a table whose rows open on click: icon buttons that don't open the row. */
export function RowActions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-end gap-1", className)} onClick={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

/** One icon action with its name as the tooltip and accessible label. Pass `asChild` content (a link)
 *  as `children`, or `onClick` for a button. */
export function RowAction({ label, icon: Icon, onClick, children, disabled }: {
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  /** A link element to render as the button, such as a router link. Its content is replaced by the icon. */
  children?: (icon: ReactNode) => ReactNode;
  disabled?: boolean;
}) {
  const icon = <Icon aria-hidden />;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {children ? (
          <Button asChild variant="ghost" size="icon" aria-label={label} className="size-8">
            {children(icon)}
          </Button>
        ) : (
          <Button variant="ghost" size="icon" aria-label={label} className="size-8" onClick={onClick} disabled={disabled}>
            {icon}
          </Button>
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
