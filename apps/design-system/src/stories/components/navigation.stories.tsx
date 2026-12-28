import type { Meta, StoryObj } from "@storybook/react-vite";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@hirevine/ui/components/breadcrumb";
import { Separator } from "@hirevine/ui/components/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";

const meta = { title: "Components/Navigation" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const BreadcrumbTrail: Story = {
  render: () => (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink href="#">Listings</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage>Senior backend engineer</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  ),
};
export const StageTabs: Story = {
  render: () => (
    <Tabs defaultValue="resume" className="max-w-xl">
      <TabsList className="w-full">
        <TabsTrigger value="resume">Resume</TabsTrigger>
        <TabsTrigger value="oa">Assessment</TabsTrigger>
        <TabsTrigger value="interview">Interview</TabsTrigger>
      </TabsList>
      <TabsContent value="resume" className="text-sm">
        18 candidates at resume analysis.
      </TabsContent>
      <TabsContent value="oa" className="text-sm">
        9 candidates at the assessment.
      </TabsContent>
      <TabsContent value="interview" className="text-sm">
        3 candidates at the interview.
      </TabsContent>
    </Tabs>
  ),
};
export const Separators: Story = {
  render: () => (
    <div className="max-w-sm text-sm">
      <p>Above</p>
      <Separator className="my-3" />
      <div className="flex h-5 items-center gap-3">
        <span>Left</span>
        <Separator orientation="vertical" />
        <span>Correct</span>
      </div>
    </div>
  ),
};
