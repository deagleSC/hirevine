import type { ReactNode } from "react";

import { Checkbox } from "@hirevine/ui/components/checkbox";

export interface Person {
  id: string;
  name: string;
  /** Beside the name: the stage they're at, their score. */
  detail?: ReactNode;
}

/** Everyone an action touches, by name, so nobody is a number in a confirmation. With `onToggle`, each can be
 *  left out. Long lists scroll inside the box. */
export function PeopleList({ label, people, included, onToggle }: {
  label: string;
  people: Person[];
  /** The ids still included. Everyone, when it isn't given. */
  included?: Set<string>;
  onToggle?: (id: string, on: boolean) => void;
}) {
  return (
    // Focusable, because a keyboard can't scroll it otherwise when nothing inside takes focus.
    <div role="group" aria-label={label} tabIndex={onToggle ? undefined : 0} className="max-h-56 overflow-y-auto rounded-lg border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <ul className="divide-y text-sm">
        {people.map((p) => (
          <li key={p.id}>
            {onToggle ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 hover:bg-accent">
                <Checkbox
                  checked={included?.has(p.id) ?? true}
                  onCheckedChange={(v) => onToggle(p.id, v === true)}
                  aria-label={`Include ${p.name}`}
                />
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                {p.detail ? <span className="flex shrink-0 items-center gap-2 text-muted-foreground tabular-nums">{p.detail}</span> : null}
              </label>
            ) : (
              <div className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                {p.detail ? <span className="flex shrink-0 items-center gap-2 text-muted-foreground tabular-nums">{p.detail}</span> : null}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
