import type { Meta, StoryObj } from "@storybook/react-vite";
import { Info, Inbox } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@hirevine/ui/components/alert";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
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
export const EmptyState: Story = {
  render: () => (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Inbox aria-hidden />
        </EmptyMedia>
        <EmptyTitle>No applicants yet</EmptyTitle>
        <EmptyDescription>Share the listing link to start receiving applications.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>Copy link</Button>
      </EmptyContent>
    </Empty>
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
