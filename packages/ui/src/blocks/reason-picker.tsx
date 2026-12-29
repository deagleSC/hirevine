import { Check, Plus } from "lucide-react";
import { useId } from "react";

import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Button } from "@hirevine/ui/components/button";
import { Textarea } from "@hirevine/ui/components/textarea";

/** The note with a reason tapped in, or taken out again if it is already there. */
export function toggleReason(note: string, reason: string) {
  const line = `${reason}.`;
  if (note.includes(line)) return note.replace(line, "").replace(/ {2,}/g, " ").trim();
  const before = note.trim();
  return `${before}${before ? (/[.!?]$/.test(before) ? " " : ". ") : ""}${line}`;
}

/** Why a decision was made: tap a suggested reason, edit it, or write your own. */
export function ReasonPicker({ label, description, suggestions, value, onChange, maxLength = 500 }: {
  label: string;
  description?: string;
  /** Short reasons without a full stop, taken from the evidence. */
  suggestions: string[];
  value: string;
  onChange: (note: string) => void;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {suggestions.length ? (
        <div role="group" aria-label="Suggested reasons" className="flex flex-wrap gap-2">
          {suggestions.map((s) => {
            const on = value.includes(`${s}.`);
            const next = toggleReason(value, s);
            return (
              <Button
                key={s}
                type="button"
                size="sm"
                variant={on ? "secondary" : "outline"}
                aria-pressed={on}
                disabled={next.length > maxLength}
                className="h-auto min-h-8 max-w-full justify-start py-1.5 text-left font-normal whitespace-normal"
                onClick={() => onChange(next)}
              >
                {on ? <Check aria-hidden /> : <Plus aria-hidden />}
                {s}
              </Button>
            );
          })}
        </div>
      ) : null}
      <Textarea id={id} value={value} required maxLength={maxLength} rows={2} onChange={(e) => onChange(e.target.value)} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}
