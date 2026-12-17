import type { Meta, StoryObj } from "@storybook/react-vite";
import { BarChart3, House, ListChecks } from "lucide-react";
import { ThemeProvider } from "next-themes";

import { Card, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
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
