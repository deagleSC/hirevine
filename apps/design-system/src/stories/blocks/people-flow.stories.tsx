import type { Meta, StoryObj } from "@storybook/react-vite";
import { Send, UserCheck } from "lucide-react";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import type { LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { NeedsYou } from "@hirevine/ui/blocks/needs-you";
import { PageTabs } from "@hirevine/ui/blocks/page-tabs";
import { PeopleList } from "@hirevine/ui/blocks/people-list";
import { QueueNav } from "@hirevine/ui/blocks/queue-nav";
import { ReasonPicker } from "@hirevine/ui/blocks/reason-picker";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { Badge } from "@hirevine/ui/components/badge";

const Link: LinkComponent = ({ children, ...props }) => <a {...props}>{children}</a>;

/** The parts that take a manager from "someone is waiting" to a decision, and on to the next person. */
const meta = { title: "Blocks/Reviewing people" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** The top of the manager's home: longest wait first, and only that one is orange. */
export const NeedsYouList: Story = {
  render: () => (
    <NeedsYou
      Link={Link}
      items={[
        { id: "1", icon: UserCheck, title: "5 candidates to decide on", detail: "Senior Backend Engineer, 3 recommended to advance", action: "Review", href: "#review" },
        { id: "2", icon: Send, title: "4 candidates waiting to hear the outcome", detail: "Product Designer. Read the messages, then release them together.", action: "Open outcome", href: "#outcome" },
      ]}
    />
  ),
};

export const NothingNeedsYou: Story = { render: () => <NeedsYou Link={Link} items={[]} /> };

/** A listing's four pages. The count is people waiting, and is read out with what it counts. */
export const ListingTabs: Story = {
  render: () => (
    <PageTabs
      label="Senior Backend Engineer"
      Link={Link}
      tabs={[
        { title: "Listing", href: "#listing" },
        { title: "Candidates", href: "#candidates", active: true, count: 5, countLabel: "awaiting your decision" },
        { title: "Analytics", href: "#analytics" },
        { title: "Outcome", href: "#outcome", count: 0 },
      ]}
      end={<Badge variant="success">Published v2</Badge>}
    />
  ),
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement);
    await expect(nav.getByRole("link", { name: /^Candidates\s*, 5 awaiting your decision$/ })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Outcome" })).not.toHaveAttribute("aria-current");
  },
};

export const NextCandidate: Story = {
  render: () => (
    <QueueNav Link={Link} previous={{ name: "Meera Pillai", href: "#meera" }} next={{ name: "Vivaan Gupta", href: "#vivaan" }}>
      2 of 5 awaiting your decision
    </QueueNav>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: /Next.*Vivaan Gupta/ })).toHaveAttribute("href", "#vivaan");
  },
};

const PEOPLE = [
  { id: "a", name: "Meera Pillai", detail: "Interview, 82" },
  { id: "b", name: "Saanvi Kulkarni", detail: "Assessment, 91" },
  { id: "c", name: "Vivaan Gupta", detail: "Take-home, 75" },
];

/** In a bulk decision everyone is named, and anyone can be left out. */
export const NamedPeople: Story = {
  render: function Render() {
    const [included, setIncluded] = useState(new Set(PEOPLE.map((p) => p.id)));
    return (
      <div className="flex max-w-md flex-col gap-3">
        <PeopleList
          label="Candidates to advance"
          people={PEOPLE}
          included={included}
          onToggle={(id, on) => setIncluded((s) => new Set(on ? [...s, id] : [...s].filter((x) => x !== id)))}
        />
        <p className="text-sm">{included.size} of {PEOPLE.length}</p>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByText("Saanvi Kulkarni"));
    await expect(c.getByRole("checkbox", { name: "Include Saanvi Kulkarni" })).not.toBeChecked();
    await expect(c.getByText("2 of 3")).toBeVisible();
  },
};

/** Reasons come from the evidence. Tap to add one, tap again to take it out, or type. */
export const OneTapReasons: Story = {
  render: function Render() {
    const [note, setNote] = useState("");
    return (
      <div className="max-w-md">
        <ReasonPicker
          label="Why?"
          description="Required. Your team sees it in the candidate's history; the candidate doesn't."
          suggestions={["Scored 82, at or above the threshold of 60", "Strong on PostgreSQL data modelling"]}
          value={note}
          onChange={setNote}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const box = c.getByLabelText("Why?");
    const strong = c.getByRole("button", { name: "Strong on PostgreSQL data modelling" });
    await userEvent.type(box, "Good fit");
    await userEvent.click(strong);
    await expect(box).toHaveValue("Good fit. Strong on PostgreSQL data modelling.");
    await expect(strong).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(strong);
    await expect(box).toHaveValue("Good fit.");
  },
};

export const Pager: Story = {
  render: function Render() {
    const [page, setPage] = useState(1);
    return <TablePager page={page} pageSize={25} total={62} onPage={setPage} label="Pages of candidates">, highest score first</TablePager>;
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: "Next page" }));
    await expect(c.getByText("26 to 50 of 62, highest score first")).toBeVisible();
  },
};
