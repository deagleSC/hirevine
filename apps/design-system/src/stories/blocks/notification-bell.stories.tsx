import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { NotificationBell, type BellNotification } from "@hirevine/ui/blocks/notification-bell";

const NOW = Date.parse("2026-12-17T10:00:00Z");
const ITEMS: BellNotification[] = [
  { id: "1", title: "New application", body: "Asha Rao applied to Backend Engineer.", link: "#", read: false, created_at: "2026-12-17T09:58:00Z" },
  { id: "2", title: "Resume scored", body: "Asha Rao scored 72 on Backend Engineer. Recommended to advance.", link: "#", read: false, created_at: "2026-12-17T09:40:00Z" },
  { id: "3", title: "Needs review", body: "We couldn't score Vikram S's resume. Score it by hand.", link: "#", read: true, created_at: "2026-12-16T12:00:00Z" },
];

const meta = {
  title: "Blocks/Notification bell",
  component: NotificationBell,
  args: { items: ITEMS, unread: 2, onMarkAllRead: fn(), now: NOW },
} satisfies Meta<typeof NotificationBell>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Unread: Story = {};
export const Empty: Story = { args: { items: [], unread: 0 } };
/** The live stream dropped: the list is refreshed by polling and says so. */
export const Offline: Story = { args: { live: false } };

export const Open: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Notifications, 2 unread" }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText("Resume scored")).toBeInTheDocument();
    await userEvent.click(body.getByRole("button", { name: /Mark all as read/ }));
    await expect(args.onMarkAllRead).toHaveBeenCalled();
  },
};
