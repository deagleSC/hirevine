import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState, type ReactNode } from "react";
import { expect, userEvent, within } from "storybook/test";

import { PageTabs } from "@hirevine/ui/blocks/page-tabs";
import { StageBadge, StageStatusBadge } from "@hirevine/ui/blocks/stage-badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@hirevine/ui/components/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@hirevine/ui/components/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { useMotion } from "@hirevine/ui/hooks/use-motion";
import { MOTION_LEVELS } from "@hirevine/ui/lib/motion";

/** Every transition in the apps. Durations, easing and which ones run are set in `packages/ui/src/styles/motion.css`;
 *  each person picks Full, Reduced or Off in User preferences. */
const meta = { title: "Foundations/Motion" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Tries a level on this page only, without keeping it. */
function Level() {
  const level = useMotion();
  return (
    <div role="group" aria-label="Motion" className="flex gap-2">
      {MOTION_LEVELS.map((l) => (
        <Button key={l} size="sm" variant={l === level ? "secondary" : "ghost"} aria-pressed={l === level} onClick={() => (document.documentElement.dataset.motion = l)}>
          {l}
        </Button>
      ))}
    </div>
  );
}

function Replay({ name, children }: { name: string; children: ReactNode }) {
  const [run, setRun] = useState(0);
  return (
    <section aria-label={name} className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="type-section">{name}</h2>
        <Button size="sm" variant="outline" onClick={() => setRun(run + 1)}>Play {name.toLowerCase()}</Button>
      </div>
      <div key={run} className="overflow-hidden">{children}</div>
    </section>
  );
}

const PEOPLE = ["Aarav Kulkarni", "Meera Iyer", "Kabir Shah", "Diya Menon"];

export const Arriving: Story = {
  render: () => (
    <div className="flex max-w-2xl flex-col gap-10">
      <Level />
      <Replay name="Page">
        <div className="motion-page rounded-lg border p-6">A page's content, under a shell that stays (motion-page)</div>
      </Replay>
      <Replay name="Page tabs">
        <PageTabs label="Listing" Link={(p) => <a {...p} />} tabs={[{ title: "Candidates", href: "#candidates", active: true }, { title: "Analytics", href: "#analytics" }]} />
      </Replay>
      <Replay name="List">
        <ul className="motion-list divide-y rounded-lg border">
          {PEOPLE.map((p) => <li key={p} className="p-3">{p}</li>)}
        </ul>
      </Replay>
      <Replay name="Panel">
        <Card className="motion-panel"><CardHeader><CardTitle>Resume analysis</CardTitle><CardDescription>A panel beside or below the page (motion-panel)</CardDescription></CardHeader></Card>
      </Replay>
    </div>
  ),
};

function Changing() {
  const [moved, setMoved] = useState(false);
  return (
    <div className="flex max-w-2xl flex-col gap-10">
      <Level />
      <div className="flex items-center gap-4">
        <StageBadge type={moved ? "take_home" : "resume_analysis"} />
        <StageStatusBadge status={moved ? "invited" : "scored"} />
        <Button size="sm" variant="outline" onClick={() => setMoved(!moved)}>Move the candidate</Button>
      </div>
      <Tabs defaultValue="report">
        <TabsList><TabsTrigger value="report">Report</TabsTrigger><TabsTrigger value="resume">Resume</TabsTrigger></TabsList>
        <TabsContent value="report">Every score, with its evidence.</TabsContent>
        <TabsContent value="resume">The resume, as the AI saw it.</TabsContent>
      </Tabs>
      <Collapsible>
        <CollapsibleTrigger asChild><Button variant="outline" size="sm">Show the evidence</Button></CollapsibleTrigger>
        <CollapsibleContent><p className="pt-3">Built REST APIs in Python at 3k requests a second.</p></CollapsibleContent>
      </Collapsible>
      <div className="flex gap-3">
        <Dialog>
          <DialogTrigger asChild><Button variant="outline">Open a dialog</Button></DialogTrigger>
          <DialogContent><DialogTitle>Close this listing?</DialogTitle><DialogDescription>Nobody new can apply.</DialogDescription></DialogContent>
        </Dialog>
        <Sheet>
          <SheetTrigger asChild><Button variant="outline">Open a drawer</Button></SheetTrigger>
          <SheetContent><SheetHeader><SheetTitle>Decide</SheetTitle><SheetDescription>The evidence stays beside it.</SheetDescription></SheetHeader></SheetContent>
        </Sheet>
      </div>
    </div>
  );
}

const names = (el: Element) => el.getAnimations().map((a) => (a as CSSAnimation).animationName);

/** Things that change while you watch: a first look at a badge is still, a change to it isn't. */
export const Changes: Story = {
  render: () => <Changing />,
  play: async ({ canvasElement }) => {
    const root = document.documentElement;
    const before = root.dataset.motion;
    const canvas = within(canvasElement);
    try {
      root.dataset.motion = "full";
      await expect(names(canvas.getByText("Scored"))).toEqual([]);
      await userEvent.click(canvas.getByRole("button", { name: "Move the candidate" }));
      await expect(getComputedStyle(canvas.getByText("Invited")).animationName).toBe("motion-in");

      const text = canvas.getByText("Every score, with its evidence.");
      await expect(getComputedStyle(text).animationDuration).toBe("0.24s");
      root.dataset.motion = "reduced";
      await expect(getComputedStyle(text).animationDuration).toBe("0.24s");
      await expect(getComputedStyle(root).getPropertyValue("--motion-distance")).toBe("0px");
      root.dataset.motion = "off";
      await expect(parseFloat(getComputedStyle(text).animationDuration)).toBeLessThan(0.001);
    } finally {
      if (before) root.dataset.motion = before;
    }
  },
};
