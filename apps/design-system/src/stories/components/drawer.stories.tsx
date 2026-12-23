import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@hirevine/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@hirevine/ui/components/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@hirevine/ui/components/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@hirevine/ui/components/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@hirevine/ui/components/sheet";
import { Textarea } from "@hirevine/ui/components/textarea";

/** On phones every overlay is a drawer from the bottom. Each story opens one at phone width and checks where it sits. */
const meta = {
  title: "Components/Drawer (phones)",
  globals: { viewport: { value: "mobile" } },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

// While a menu is open Radix hides the page behind it from screen readers and traps focus inside, so its
// trigger can't be reached. axe only sees that it is hidden and focusable.
const behindMenu = { a11y: { config: { rules: [{ id: "aria-hidden-focus", enabled: false }] } } };

const drawer = () => document.querySelector<HTMLElement>("[data-drawer]");

async function opensFromTheBottom(name: string, role = "button") {
  await userEvent.click(within(document.body).getByRole(role, { name }));
  await waitFor(() => {
    const box = drawer()!.getBoundingClientRect();
    expect(Math.round(box.bottom)).toBe(window.innerHeight);
    expect(Math.round(box.width)).toBe(document.documentElement.clientWidth);
    expect(Math.round(box.left)).toBe(0);
  }, { timeout: 2000 });
}

export const AsDialog: Story = {
  name: "Dialog",
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Stop candidate</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop Meera Pillai?</DialogTitle>
          <DialogDescription>They hear when you release outcomes.</DialogDescription>
        </DialogHeader>
        <Textarea aria-label="Why?" />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button>Stop</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const body = within(document.body);
    await opensFromTheBottom("Stop candidate");
    // Typed text is never lost without asking.
    await userEvent.type(body.getByLabelText("Why?"), "Missed the brief");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await body.findByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(body.getByLabelText("Why?")).toHaveValue("Missed the brief"));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await body.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(drawer()).toBeNull());
    await opensFromTheBottom("Stop candidate");
  },
};

export const AsSheet: Story = {
  name: "Sheet",
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">Ask about candidates</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Ask about candidates</SheetTitle>
          <SheetDescription>Where people are and how they scored.</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
  play: () => opensFromTheBottom("Ask about candidates"),
};

export const AsMenu: Story = {
  name: "Menu",
  parameters: behindMenu,
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">Actions</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Copy link</DropdownMenuItem>
        <DropdownMenuItem>Duplicate</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: () => opensFromTheBottom("Actions"),
};

export const AsPopover: Story = {
  name: "Popover",
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">Notifications</Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" aria-label="Notifications">
        <p className="text-sm">Nothing yet.</p>
      </PopoverContent>
    </Popover>
  ),
  play: () => opensFromTheBottom("Notifications"),
};

export const AsPicker: Story = {
  name: "Picker",
  parameters: behindMenu,
  render: () => (
    <Select defaultValue="30">
      <SelectTrigger aria-label="Notice period">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="0">Immediate</SelectItem>
        <SelectItem value="30">30 days</SelectItem>
        <SelectItem value="60">60 days</SelectItem>
      </SelectContent>
    </Select>
  ),
  play: () => opensFromTheBottom("Notice period", "combobox"),
};
