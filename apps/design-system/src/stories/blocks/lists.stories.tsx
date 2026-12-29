import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { PageHead } from "@hirevine/ui/blocks/page-head";
import { PersonAvatar } from "@hirevine/ui/blocks/person-avatar";
import { TableCard, TableCardHead } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";

/** A page that is one list: its heading, a card that fills the screen and scrolls inside, and the pages under it. */
const meta = { title: "Blocks/Lists", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const PEOPLE = Array.from({ length: 12 }, (_, i) => ({ name: ["Meera Pillai", "Saanvi Kulkarni", "Vivaan Gupta", "Aarav Sharma"][i % 4]!, role: i ? "Member" : "Admin" }));

export const Page: Story = {
  render: function Render() {
    const [page, setPage] = useState(1);
    return (
      <div className="flex h-120 flex-col gap-4">
        <PageHead title="Team" description="Everyone here sees the same listings and candidates." actions={<Button><Plus aria-hidden /> Invite member</Button>} />
        <TableCard className="min-h-0 flex-1" head={<TableCardHead title="Members" />} foot={<TablePager page={page} pageSize={6} total={PEOPLE.length} onPage={setPage} label="Pages of members" />}>
          <Table fill>
            <TableHeader>
              <TableRow><TableHead>Name</TableHead><TableHead>Role</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {PEOPLE.slice((page - 1) * 6, page * 6).map((p, i) => (
                <TableRow key={i}>
                  <TableCell><span className="flex items-center gap-3"><PersonAvatar name={p.name} /> {p.name}</span></TableCell>
                  <TableCell><Badge variant="info">{p.role}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableCard>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Next page" }));
    await expect(c.getByText("7 to 12 of 12")).toBeVisible();
    await expect(c.getByRole("button", { name: "Next page" })).toBeDisabled();
  },
};

/** Two or three ways to see the same thing. Pages use tabs. */
export const Choice: Story = {
  render: function Render() {
    const [value, setValue] = useState<"all" | "unread">("all");
    return <Toggle label="Show" value={value} onChange={setValue} options={[{ value: "all", label: "All" }, { value: "unread", label: "Unread", count: 3 }]} />;
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const unread = c.getByRole("button", { name: /Unread/ });
    await userEvent.click(unread);
    await expect(unread).toHaveAttribute("aria-pressed", "true");
  },
};
