import type { Meta, StoryObj } from "@storybook/react-vite";

import { TimeAgo } from "@hirevine/ui/blocks/time-ago";

const now = Date.parse("2026-12-23T14:00:00Z");
const meta = { title: "Blocks/TimeAgo", component: TimeAgo, args: { at: "2026-12-23T13:55:00Z", now } } satisfies Meta<typeof TimeAgo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Minutes: Story = {};
export const Days: Story = { args: { at: "2026-12-20T13:55:00Z" } };
export const OverAWeek: Story = { args: { at: "2026-12-01T13:55:00Z" } };
