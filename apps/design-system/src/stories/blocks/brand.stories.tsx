import type { Meta, StoryObj } from "@storybook/react-vite";

import { HirevineLogo, HirevineMark } from "@hirevine/ui/blocks/hirevine-mark";

const meta = { title: "Blocks/Brand", component: HirevineMark } satisfies Meta<typeof HirevineMark>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Mark: Story = { args: { size: 64, title: "Hirevine" } };
export const Logo: Story = { render: () => <HirevineLogo /> };
