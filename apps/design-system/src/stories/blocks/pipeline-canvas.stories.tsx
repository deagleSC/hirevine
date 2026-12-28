import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bot, ClipboardCheck, FileCode2, FileSearch, Trophy } from "lucide-react";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { PipelineCanvas, PipelineStageConfig, type PipelineStage } from "@hirevine/ui/blocks/pipeline-canvas";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";

const STAGES: PipelineStage[] = [
  { id: "resume_analysis", title: "Resume analysis", description: "Scores each resume against your criteria.", icon: FileSearch,
    details: ["6 criteria", "2 must-have", "Threshold 60", "Weight 25%"] },
  { id: "take_home", title: "Take-home assignment", description: "A short assignment submitted as a repo or document.", icon: FileCode2,
    details: ["5 days", "3 rubric items", "Threshold 60"] },
  { id: "online_assessment", title: "Online assessment", description: "A timed test of multiple-choice and short questions.", icon: ClipboardCheck,
    details: ["20 questions", "30 min", "mixed"], changed: true },
  { id: "ai_interview", title: "AI interview", description: "A spoken interview with Hirevine's AI interviewer.", icon: Bot,
    details: ["20 min", "3 focus areas"] },
  { id: "outcome", title: "Outcome", description: "Ranks candidates for you to release.", icon: Trophy, details: ["Ranked shortlist"] },
];

function Editor({ initial = null }: { initial?: string | null }) {
  const [selected, setSelected] = useState<string | null>(initial);
  const [minutes, setMinutes] = useState(30);
  const [saved, setSaved] = useState(30);
  const stage = STAGES.find((s) => s.id === selected);
  return (
    <div className="h-[640px] rounded-lg border">
      <PipelineCanvas stages={STAGES} selectedId={selected} onSelect={setSelected}>
        {stage ? (
          <PipelineStageConfig
            title={stage.title}
            dirty={minutes !== saved}
            onApply={() => setSaved(minutes)}
            onDiscard={() => (minutes !== saved ? setMinutes(saved) : setSelected(null))}
            onRemove={stage.id === "resume_analysis" || stage.id === "outcome" ? undefined : () => setSelected(null)}
          >
            <Field>
              <FieldLabel htmlFor="minutes">Time limit</FieldLabel>
              <Input id="minutes" type="number" value={minutes} onChange={(e) => setMinutes(e.target.valueAsNumber)} className="w-28" />
              <FieldDescription>10 to 120 minutes</FieldDescription>
            </Field>
          </PipelineStageConfig>
        ) : null}
      </PipelineCanvas>
    </div>
  );
}

const meta = {
  title: "Blocks/Pipeline canvas",
  component: Editor,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Editor>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The whole pipeline, with the stage the AI changed marked "Changed". */
export const Overview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The canvas keeps a stage hidden until it has measured it, so it's in the page before it's visible.
    await waitFor(() => expect(canvas.getByText("Adjusted")).toBeVisible());
    await waitFor(() => expect(canvas.getByText("Applications open")).toBeVisible());
  },
};

/** Selecting a stage opens its config in the bottom half, with a pinned footer. */
export const StageSelected: Story = {
  args: { initial: "online_assessment" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByLabelText("Time limit");
    // The panel fades in, and a button at opacity 0 does not count as visible.
    await waitFor(() => expect(canvas.getByRole("button", { name: "Remove stage" })).toBeVisible());
    await userEvent.clear(input);
    await userEvent.type(input, "45");
    await expect(canvas.getByRole("button", { name: "Discard" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Apply" })).toBeEnabled();
  },
};
