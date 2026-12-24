import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bell, House, Mic, MessagesSquare, Search, Send, UserRoundCheck } from "lucide-react";
import { ThemeProvider } from "next-themes";
import { expect, within } from "storybook/test";

import { AppPane, PaneSection } from "@hirevine/ui/blocks/app-pane";
import { AppShell } from "@hirevine/ui/blocks/app-shell";
import { StepBar, TaskSteps, TaskTime } from "@hirevine/ui/blocks/task";
import { Button } from "@hirevine/ui/components/button";

/** What a candidate needs to know about a task: how long is left, how long it takes, and what happens in it. */
const meta = { title: "Blocks/Candidate tasks" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const NOW = "2026-12-23T14:00:00Z";
const STEPS = [
  { icon: Mic, title: "Check your setup", detail: "Test your microphone below. The clock isn't running yet." },
  { icon: MessagesSquare, title: "Talk for 20 minutes", detail: "An AI interviewer asks about 4 topics from your experience." },
  { icon: UserRoundCheck, title: "A person reviews it", detail: "The hiring team reads a transcript. No audio or video is kept." },
];

/** An estimate, a timed task, and one due within the day, when the clock turns amber. */
export const Time: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <TaskTime deadline="2026-12-26T13:51:00Z" minutes={240} now={NOW} />
      <TaskTime deadline="2026-12-28T13:51:00Z" minutes={30} verb="Start by" work="timed" now={NOW} />
      <TaskTime deadline="2026-12-23T19:30:00Z" now={NOW} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.getByText("2 days left · about 4 hours of work")).toBeVisible();
    await expect(c.getByText("4 days left · 30 minutes, timed")).toBeVisible();
    await expect(c.getByText("5 hours left")).toBeVisible();
  },
};

/** Three steps before a task starts. Rules that can end it go in a warning note, not in a fourth step. */
export const Steps: Story = { render: () => <TaskSteps label="How the interview works" steps={STEPS} /> };

export const Progress: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-4">
      <StepBar done={0} total={5} />
      <StepBar done={3} total={5} />
    </div>
  ),
};

const shell = {
  product: "Candidate",
  user: { name: "Cal Candidate", email: "candidate@example.com" },
  onSignOut: () => {},
  nav: [
    { title: "My applications", short: "Applications", href: "#home", icon: House, active: true },
    { title: "Find jobs", short: "Jobs", href: "#jobs", icon: Search },
    { title: "Notifications", href: "#notifications", icon: Bell, count: 2, phoneOnly: true },
  ],
};

/** One task filling the shell: the body scrolls and the action stays at the foot. */
export const Pane: Story = {
  parameters: { layout: "fullscreen" },
  decorators: [(S) => <ThemeProvider attribute="class" defaultTheme="dark"><S /></ThemeProvider>],
  render: () => (
    <AppShell {...shell} title="Take-home assignment" crumbs={[{ title: "Application", href: "#application" }]} fill phoneNav="none">
      <AppPane
        foot={
          <>
            <span className="text-sm text-muted-foreground">You can't change it after you hand it in.</span>
            <Button><Send aria-hidden /> Hand in</Button>
          </>
        }
      >
        <TaskTime deadline="2026-12-26T13:51:00Z" minutes={240} now={NOW} />
        <PaneSection title="The brief" description="Written by the hiring team.">
          <p className="text-sm">Build a small payments API in Python with PostgreSQL.</p>
        </PaneSection>
      </AppPane>
    </AppShell>
  ),
};

/** On a phone, an app with a few destinations keeps them in a bar at the foot instead of behind a menu. */
export const PhoneTabs: Story = {
  name: "Phone tab bar",
  parameters: { layout: "fullscreen" },
  globals: { viewport: { value: "mobile" } },
  decorators: Pane.decorators,
  render: () => (
    <AppShell {...shell} title="My applications" phoneNav="tabs">
      <StepBar done={1} total={5} />
    </AppShell>
  ),
};
