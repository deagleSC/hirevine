import type { Meta, StoryObj } from "@storybook/react-vite";

import { Note } from "@hirevine/ui/blocks/note";

const meta = {
  title: "Blocks/Note",
  component: Note,
  args: { tone: "info", title: "Scores are suggestions", children: "You decide who moves forward." },
  argTypes: { tone: { control: "select", options: ["info", "success", "warning", "ai", "danger"] } },
} satisfies Meta<typeof Note>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = {};
export const AllTones: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-3">
      <Note tone="warning" title="Interview due in 2 days">Finish before Friday 6 PM IST.</Note>
      <Note tone="success" title="Listing published">Candidates can apply now.</Note>
      <Note tone="info" title="How scores work">Each criterion cites the line it came from.</Note>
      <Note tone="ai" title="AI summary">Generated from the resume and the rubric only.</Note>
      <Note tone="destructive" title="Couldn't publish">Your plan allows 2 listings.</Note>
    </div>
  ),
};
