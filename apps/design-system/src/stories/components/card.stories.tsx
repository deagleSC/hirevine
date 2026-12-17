import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "@hirevine/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";

const meta = { title: "Components/Card", component: Card } satisfies Meta<typeof Card>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>Senior backend engineer</CardTitle>
        <CardDescription>Bengaluru, hybrid · 5 stages</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm">
            Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="text-sm">42 applicants, 6 waiting for review.</CardContent>
      <CardFooter>
        <Button>Open board</Button>
      </CardFooter>
    </Card>
  ),
};
