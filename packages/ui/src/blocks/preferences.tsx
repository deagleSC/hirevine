import { Check } from "lucide-react";
import { useTheme } from "next-themes";
import { RadioGroup } from "radix-ui";
import { useId, useSyncExternalStore, type ReactNode } from "react";

import { useMotion } from "@hirevine/ui/hooks/use-motion";
import { chooseConfirm, confirmMode, watchConfirm, type ConfirmMode } from "@hirevine/ui/lib/confirm";
import { chooseMotion, type MotionLevel } from "@hirevine/ui/lib/motion";
import { cn } from "@hirevine/ui/lib/utils";

/** One setting: what it's for on the left, its choices on the right. */
function Setting({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-x-12 gap-y-4 py-8 first:pt-0 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="type-section">{title}</h2>
        <p className="type-body text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

interface Choice<T extends string> {
  value: T;
  label: string;
  hint: string;
  picture?: ReactNode;
}

/** Choices as keys: the chosen one is pressed in and ticked. */
function Choices<T extends string>({ labelledBy, value, onChange, items }: { labelledBy: string; value: T; onChange: (value: T) => void; items: Choice<T>[] }) {
  const id = useId();
  return (
    <RadioGroup.Root
      aria-labelledby={labelledBy}
      value={value}
      onValueChange={(v) => onChange(v as T)}
      className={cn("grid max-w-3xl gap-4", items.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}
    >
      {items.map((item) => (
        <RadioGroup.Item
          key={item.value}
          value={item.value}
          aria-labelledby={`${id}-${item.value}`}
          aria-describedby={`${id}-${item.value}-hint`}
          className="group/choice flex flex-col gap-4 rounded-xl bg-card p-4 text-left shadow-raised transition-shadow outline-none hover:shadow-raised-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:bg-muted data-[state=checked]:shadow-pressed"
        >
          {item.picture}
          <span className="flex items-start justify-between gap-3">
            <span className="flex flex-col gap-0.5">
              <span id={`${id}-${item.value}`} className="font-medium">{item.label}</span>
              <span id={`${id}-${item.value}-hint`} className="text-sm text-muted-foreground">{item.hint}</span>
            </span>
            <span className="grid size-5 shrink-0 place-items-center rounded-full shadow-well group-data-[state=checked]/choice:bg-primary group-data-[state=checked]/choice:text-primary-foreground group-data-[state=checked]/choice:shadow-key">
              <RadioGroup.Indicator asChild>
                <Check className="size-3" aria-hidden />
              </RadioGroup.Indicator>
            </span>
          </span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

/** A small page in the theme itself, whatever theme the rest is in. */
function Sample({ theme, className }: { theme: "light" | "dark"; className?: string }) {
  return (
    <span className={cn(theme === "dark" ? "dark" : "light-sample", "flex flex-1 gap-2 bg-background p-3", className)}>
      <span className="w-1/4 rounded-md shadow-well" />
      <span className="flex flex-1 flex-col gap-2">
        <span className="h-2 w-1/2 rounded-full bg-foreground/60" />
        <span className="h-6 rounded-md bg-card shadow-raised-sm" />
        <span className="h-3 w-1/3 rounded-full bg-primary" />
      </span>
    </span>
  );
}

function ThemePicture({ value }: { value: "light" | "dark" | "system" }) {
  return (
    <span aria-hidden className="flex h-24 overflow-hidden rounded-lg shadow-raised-sm">
      {value === "system" ? (
        <>
          <Sample theme="light" className="*:first:hidden" />
          <Sample theme="dark" className="*:first:hidden" />
        </>
      ) : (
        <Sample theme={value} />
      )}
    </span>
  );
}

/** A ball in a track, moving the way everything else will. */
function MotionPicture({ value }: { value: MotionLevel }) {
  return (
    <span aria-hidden className="flex h-10 items-center rounded-full bg-muted px-2 shadow-well">
      <span className={cn("size-6 rounded-full bg-primary shadow-key", { full: "motion-sample-full", reduced: "motion-sample-reduced", off: "" }[value])} />
    </span>
  );
}

/** Theme, motion and how to confirm a destructive action. Each is kept in this browser and applies at once, so there
 *  is nothing to save. The same page in every app. */
export function PreferencesPanel() {
  const id = useId();
  const { theme, setTheme } = useTheme();
  const motion = useMotion();
  const confirm = useSyncExternalStore(watchConfirm, confirmMode, () => "hold" as const);
  return (
    <div className="flex flex-col divide-y">
      <Setting id={`${id}-theme`} title="Theme" description="Sets the appearance of the application on this device.">
        <Choices
          labelledBy={`${id}-theme`}
          value={(theme ?? "dark") as "light" | "dark" | "system"}
          onChange={setTheme}
          items={[
            { value: "light", label: "Light", hint: "Suited to bright environments", picture: <ThemePicture value="light" /> },
            { value: "dark", label: "Dark", hint: "Reduced glare in low light", picture: <ThemePicture value="dark" /> },
            { value: "system", label: "System", hint: "Follows your device setting", picture: <ThemePicture value="system" /> },
          ]}
        />
      </Setting>
      <Setting id={`${id}-motion`} title="Motion" description="Controls animations and transitions. Until you choose, your device setting applies.">
        <Choices<MotionLevel>
          labelledBy={`${id}-motion`}
          value={motion}
          onChange={chooseMotion}
          items={[
            { value: "full", label: "Full", hint: "All animations and transitions", picture: <MotionPicture value="full" /> },
            { value: "reduced", label: "Reduced", hint: "Fades only, without movement", picture: <MotionPicture value="reduced" /> },
            { value: "off", label: "Off", hint: "Changes appear immediately", picture: <MotionPicture value="off" /> },
          ]}
        />
      </Setting>
      <Setting id={`${id}-confirm`} title="Destructive actions" description="Determines how you confirm actions that are difficult to reverse, such as removing a team member.">
        <Choices<ConfirmMode>
          labelledBy={`${id}-confirm`}
          value={confirm}
          onChange={chooseConfirm}
          items={[
            { value: "hold", label: "Press and hold", hint: "Hold the button for one second. Prevents accidental actions" },
            { value: "press", label: "Single press", hint: "Press the button once. Suited to assistive devices" },
          ]}
        />
      </Setting>
    </div>
  );
}
