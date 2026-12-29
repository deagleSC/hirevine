import type { Meta, StoryObj } from "@storybook/react-vite";
import { Info, Link2 } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@hirevine/ui/components/alert";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyArt, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";

const meta = { title: "Components/Feedback" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Alerts: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-3">
      <Alert>
        <AlertTitle>
          <Info aria-hidden /> Default alert
        </AlertTitle>
        <AlertDescription>Uses the card surface.</AlertDescription>
      </Alert>
      <Alert variant="destructive">
        <AlertTitle>Couldn't publish</AlertTitle>
        <AlertDescription>Your plan allows 2 listings.</AlertDescription>
      </Alert>
    </div>
  ),
};
/** Empty states start where the content would start. On a page or section, use the
 *  default `start` layout: a well, full width, right under the heading, with the
 *  shape of what will be there (`EmptyArt`). Say what will appear here and, when
 *  there is one, the one action that fills it. */
export const EmptyState: Story = {
  render: () => (
    <div className="flex max-w-4xl flex-col gap-8 bg-background p-8">
      <h2 className="font-heading text-3xl font-semibold tracking-tight">Applicants</h2>
      <Empty>
        <EmptyArt kind="candidates" />
        <EmptyHeader>
          <EmptyTitle>No applicants yet</EmptyTitle>
          <EmptyDescription>Share the listing link to start receiving applications. Each one is scored as it arrives.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button>
            <Link2 aria-hidden /> Copy link
          </Button>
          <Button variant="ghost">Preview listing</Button>
        </EmptyContent>
      </Empty>
    </div>
  ),
};
/** Use `align="center"` only inside a region that already has edges: a table body,
 *  a board column, a pane or a dialog. Never for a whole page. */
export const EmptyStateInRegion: Story = {
  name: "Empty state in a region",
  render: () => (
    <div className="flex max-w-xl flex-col bg-background p-8">
      <div className="flex h-72 flex-col rounded-xl bg-card">
        <div className="px-4 py-3 text-sm font-medium">Shortlisted</div>
        <Empty align="center">
          <EmptyArt kind="search" />
          <EmptyHeader>
            <EmptyTitle>Nobody matches these filters</EmptyTitle>
            <EmptyDescription>Clear a filter to see more candidates.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" size="sm">
              Clear filters
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    </div>
  ),
};
/** One shape for each kind of content. */
export const EmptyShapes: Story = {
  render: () => (
    <div className="flex max-w-4xl flex-col gap-6 p-8">
      {(["list", "pipeline", "chart", "search", "chat"] as const).map((kind) => (
        <Empty key={kind}>
          <EmptyArt kind={kind} />
          <EmptyHeader>
            <EmptyTitle>{kind}</EmptyTitle>
            <EmptyDescription>What will be here, and how it gets here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ))}
    </div>
  ),
};
export const Loading: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-4">
      <div className="flex items-center gap-2 text-sm" role="status">
        <Spinner /> Scoring resumes
      </div>
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-24 w-full" />
    </div>
  ),
};
