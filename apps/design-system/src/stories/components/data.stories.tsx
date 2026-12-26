import type { Meta, StoryObj } from "@storybook/react-vite";

import { FileText } from "lucide-react";

import { Avatar, AvatarFallback } from "@hirevine/ui/components/avatar";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@hirevine/ui/components/item";
import { Kbd } from "@hirevine/ui/components/kbd";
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
/** A row or tile that names something and says a little about it, such as a document in the admin app's docs. */
export const Items: Story = {
  render: () => (
    <ul className="grid max-w-2xl gap-3 sm:grid-cols-2">
      {[["Deployment", "How does it get to production?"], ["Performance", "How fast is it, and how do I measure a change?"]].map(([title, about]) => (
        <li key={title}>
          <Item asChild variant="outline" className="h-full items-start bg-card">
            <a href="#item">
              <ItemMedia variant="icon"><FileText aria-hidden /></ItemMedia>
              <ItemContent>
                <ItemTitle>{title}</ItemTitle>
                <ItemDescription>{about}</ItemDescription>
              </ItemContent>
            </a>
          </Item>
        </li>
      ))}
    </ul>
  ),
};
export const Shortcut: Story = { render: () => <p className="text-sm">Search the docs <Kbd>⌘K</Kbd></p> };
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
