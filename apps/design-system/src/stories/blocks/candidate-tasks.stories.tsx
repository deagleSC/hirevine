import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bell, ListChecks, Mic, MessagesSquare, Search, Send, UserRoundCheck } from "lucide-react";
import { ThemeProvider } from "next-themes";
import { expect, within } from "storybook/test";

import { AssessmentTimer } from "@hirevine/ui/blocks/assessment";
import { PaneSection } from "@hirevine/ui/blocks/pane-section";
import { StepBar, TaskSteps, TaskTime } from "@hirevine/ui/blocks/task";
import { TaskShell, TopShell } from "@hirevine/ui/blocks/top-shell";
import { Button } from "@hirevine/ui/components/button";

/** What a candidate needs to know about a task: how long is left, how long it takes, and what happens in it. */
const meta = { title: "Blocks/Candidate tasks" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const NOW = "2026-12-23T14:00:00Z";
const STEPS = [
  { icon: Mic, title: "Check your devices", detail: "Test your microphone below. The clock isn't running yet." },
  { icon: MessagesSquare, title: "Talk for 20 minutes", detail: "An AI interviewer asks about 4 topics from your experience." },
  { icon: UserRoundCheck, title: "Reviewed by the hiring team", detail: "The hiring team reads a transcript. No audio or video is kept." },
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
  account: { user: { name: "Cal Candidate", email: "candidate@example.com" }, onSignOut: () => {}, preferencesHref: "#preferences" },
  nav: [
    { title: "Jobs", href: "#jobs", icon: Search },
    { title: "Applications", href: "#applications", icon: ListChecks, active: true },
    { title: "Inbox", href: "#inbox", icon: Bell, count: 2, phoneOnly: true },
  ],
};

/** A page with one main action: the page scrolls and the action stays at the foot. */
export const Page: Story = {
  parameters: { layout: "fullscreen" },
  decorators: [(S) => <ThemeProvider attribute="class" defaultTheme="dark"><S /></ThemeProvider>],
  render: () => (
    <TopShell
      {...shell}
      title="Take-home assignment"
      back={{ title: "Senior Backend Engineer", href: "#application" }}
      foot={
        <>
          <span className="text-sm text-muted-foreground max-sm:hidden">Submissions cannot be changed.</span>
          <Button className="max-sm:w-full"><Send aria-hidden /> Submit</Button>
        </>
      }
    >
      <TaskTime deadline="2026-12-26T13:51:00Z" minutes={240} now={NOW} />
      <PaneSection title="The brief" description="Written by the hiring team.">
        <p className="text-sm">Build a small payments API in Python with PostgreSQL.</p>
      </PaneSection>
    </TopShell>
  ),
};

/** On a phone the pages are in a bar at the foot instead of behind a menu. */
export const PhoneTabs: Story = {
  name: "Phone tab bar",
  parameters: { layout: "fullscreen" },
  globals: { viewport: { value: "mobile" } },
  decorators: Page.decorators,
  render: () => (
    <TopShell {...shell} title="Applications">
      <StepBar done={1} total={5} />
    </TopShell>
  ),
};

/** A task with a clock has nothing to wander off to: its name, the time left, and the way back. */
export const Timed: Story = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <TaskShell title="Online assessment" context="Senior Backend Engineer" homeHref="#application" end={<AssessmentTimer secondsLeft={1458} />}>
      <p className="p-6 text-sm">One question at a time.</p>
    </TaskShell>
  ),
};
