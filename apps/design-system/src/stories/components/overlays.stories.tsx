import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronsUpDown } from "lucide-react";

import { Button } from "@hirevine/ui/components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@hirevine/ui/components/command";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@hirevine/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@hirevine/ui/components/dropdown-menu";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@hirevine/ui/components/hover-card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@hirevine/ui/components/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@hirevine/ui/components/tooltip";

const meta = { title: "Components/Overlays" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const DialogExample: Story = {
  name: "Dialog",
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Close listing</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close this listing?</DialogTitle>
          <DialogDescription>Candidates in progress can finish their current stage.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button>Close listing</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};
export const SheetExample: Story = {
  name: "Sheet",
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">Open candidate</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Candidate</SheetTitle>
          <SheetDescription>Scores and evidence for each stage.</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
};
export const Menu: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">Actions</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Listing</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem>Copy link</DropdownMenuItem>
        <DropdownMenuItem>Duplicate</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
};
export const TooltipExample: Story = {
  name: "Tooltip",
  render: () => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline">Hover me</Button>
      </TooltipTrigger>
      <TooltipContent>Relative score is never shown to candidates</TooltipContent>
    </Tooltip>
  ),
};
export const HoverCardExample: Story = {
  name: "Hover card",
  render: () => (
    <HoverCard>
      <HoverCardTrigger asChild>
        <a href="#evidence" className="text-link">
          Evidence
        </a>
      </HoverCardTrigger>
      <HoverCardContent className="text-sm">"Led the migration of 40 services to Kubernetes."</HoverCardContent>
    </HoverCard>
  ),
};
export const CollapsibleExample: Story = {
  name: "Collapsible",
  render: () => (
    <Collapsible className="max-w-sm">
      <CollapsibleTrigger asChild>
        <Button variant="ghost">
          Why this score <ChevronsUpDown aria-hidden />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2 text-sm text-muted-foreground">Each criterion cites the line it came from.</CollapsibleContent>
    </Collapsible>
  ),
};
export const CommandPalette: Story = {
  render: () => (
    <Command className="max-w-sm rounded-lg border">
      <CommandInput placeholder="Search listings" aria-label="Search listings" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Listings">
          <CommandItem>Senior backend engineer</CommandItem>
          <CommandItem>Product designer</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  ),
};
