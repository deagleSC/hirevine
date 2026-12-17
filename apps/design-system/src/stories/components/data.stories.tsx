import type { Meta, StoryObj } from "@storybook/react-vite";

import { Avatar, AvatarFallback } from "@hirevine/ui/components/avatar";
import { ScrollArea } from "@hirevine/ui/components/scroll-area";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";

const meta = { title: "Components/Data" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const rows = [
  ["Asha Rao", "Resume", 86],
  ["Vikram Iyer", "Assessment", 74],
  ["Neha Kapoor", "Interview", 91],
] as const;

export const DataTable: Story = {
  render: () => (
    <Table>
      <TableCaption>Candidates on this listing</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Stage</TableHead>
          <TableHead className="text-right">Score</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([name, stage, score]) => (
          <TableRow key={name}>
            <TableCell>{name}</TableCell>
            <TableCell>{stage}</TableCell>
            <TableCell className="text-right tabular-nums">{score}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
};
export const Avatars: Story = {
  render: () => (
    <div className="flex gap-3">
      <Avatar>
        <AvatarFallback>AR</AvatarFallback>
      </Avatar>
      <Avatar className="size-10">
        <AvatarFallback>VI</AvatarFallback>
      </Avatar>
    </div>
  ),
};
export const Scrolling: Story = {
  render: () => (
    <ScrollArea className="h-40 w-64 rounded-md border" aria-label="Turns">
      <div className="p-4 text-sm">
        {Array.from({ length: 20 }, (_, i) => (
          <p key={i}>Interview turn {i + 1}</p>
        ))}
      </div>
    </ScrollArea>
  ),
};
