import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Foundations/Typography" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Scale: Story = {
  render: () => (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="font-heading text-4xl font-bold tracking-tight">Hiring that shows its work.</p>
      <p className="font-heading text-3xl font-semibold tracking-tight">Page title (h2)</p>
      <p className="font-heading text-2xl font-semibold tracking-tight">Section (h3)</p>
      <p className="font-heading text-xl font-semibold tracking-tight">Sub-section (h4)</p>
      <p className="text-xl text-muted-foreground">Lead: intro under a page title.</p>
      <p className="leading-7">Body: every AI score cites the line of the resume it came from, so you can check it in a glance.</p>
      <p className="text-sm">Component text (text-sm)</p>
      <p className="text-xs font-medium">Badges and timestamps (text-xs)</p>
      <code className="w-fit rounded bg-muted px-1.5 py-0.5 font-mono text-sm">01J9Z3 · Fira Code for IDs and code</code>
    </div>
  ),
};
