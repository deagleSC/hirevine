import type { Meta, StoryObj } from "@storybook/react-vite";

import { StageBadge, StageStatusBadge, type StageStatus, type StageType } from "@hirevine/ui/blocks/stage-badge";

const TYPES: StageType[] = ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"];
const STATUSES: StageStatus[] = ["invited", "in_progress", "submitted", "scored", "failed", "missed", "advanced", "stopped", "withdrawn"];

const meta = {
  title: "Blocks/Stage badge",
  component: StageBadge,
  args: { type: "resume_analysis" },
  argTypes: { type: { control: "select", options: TYPES } },
} satisfies Meta<typeof StageBadge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** One colour per stage: violet for the AI screen, teal for take-home and assessment, rose for the interview. */
export const AllStages: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {TYPES.map((t) => (
          <StageBadge key={t} type={t} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {TYPES.map((t) => (
          <StageBadge key={t} type={t} short />
        ))}
      </div>
    </div>
  ),
};

/** Where a stage run stands. Every status has an icon, so colour is never the only signal. */
export const Statuses: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {STATUSES.map((s) => (
        <StageStatusBadge key={s} status={s} />
      ))}
    </div>
  ),
};
