import type { Meta, StoryObj } from "@storybook/react-vite";
import { BarChart3, BriefcaseBusiness, House, ListChecks } from "lucide-react";
import { ThemeProvider } from "next-themes";

import { Card, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { AppShell } from "@hirevine/ui/blocks/app-shell";

const meta = {
  title: "Blocks/App shell",
  component: AppShell,
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <ThemeProvider attribute="class" defaultTheme="dark"><Story /></ThemeProvider>],
  args: {
    product: "Hiring",
    title: "Home",
    nav: [
      { title: "Home", href: "#home", icon: House, active: true },
      { title: "Listings", href: "#listings", icon: ListChecks },
      { title: "Analytics", href: "#analytics", icon: BarChart3 },
    ],
    user: { name: "Asha Rao", email: "asha@example.com", subtitle: "Acme" },
    onSignOut: () => {},
    children: (
      <Card>
        <CardHeader>
          <CardTitle>Welcome back</CardTitle>
          <CardDescription>The main area scrolls on its own; the sidebar and top bar stay put.</CardDescription>
        </CardHeader>
      </Card>
    ),
  },
} satisfies Meta<typeof AppShell>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Desktop: Story = {};
export const Collapsed: Story = { args: { defaultOpen: false } };

/** Items with a `group` sit in their own section of the sidebar. */
export const Sections: Story = {
  args: {
    product: "Admin",
    nav: [
      { title: "Overview", href: "#home", icon: House, active: true },
      { title: "Listings", href: "#listings", icon: ListChecks },
      { title: "Observability", href: "#observability", icon: BarChart3, group: "Engineering", count: 2, countLabel: "need a look" },
    ],
  },
};

/** A page with nothing to show yet: the empty state sits under the heading, where the list will be. */
export const EmptyPage: Story = {
  name: "Empty page",
  args: {
    product: "Candidate",
    title: "My applications",
    nav: [{ title: "My applications", href: "#home", icon: House, active: true }],
    user: { name: "Cal Candidate", email: "candidate@example.com" },
    children: (
      <div className="flex flex-col gap-8">
        <h2 className="font-heading text-3xl font-semibold tracking-tight">Hi, Cal Candidate</h2>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BriefcaseBusiness aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No applications yet</EmptyTitle>
            <EmptyDescription>When you apply to a job on Hirevine, every step and its deadline shows up here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    ),
  },
};
