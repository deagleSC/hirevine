import type { Meta, StoryObj } from "@storybook/react-vite";
import { Search } from "lucide-react";

import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Label } from "@hirevine/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@hirevine/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Slider } from "@hirevine/ui/components/slider";
import { Switch } from "@hirevine/ui/components/switch";
import { Textarea } from "@hirevine/ui/components/textarea";

const meta = { title: "Components/Forms" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const TextFields: Story = {
  render: () => (
    <FieldGroup className="max-w-md">
      <Field>
        <FieldLabel htmlFor="title">Job title</FieldLabel>
        <Input id="title" placeholder="Senior backend engineer" />
        <FieldDescription>Shown on the job board.</FieldDescription>
      </Field>
      <Field data-invalid>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input id="email" type="email" defaultValue="not-an-email" aria-invalid />
        <FieldError>Enter a valid email address</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="jd">Job description</FieldLabel>
        <Textarea id="jd" rows={4} placeholder="Paste the job description" />
      </Field>
      <Field>
        <FieldLabel htmlFor="search">Search candidates</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput id="search" placeholder="Name or skill" />
        </InputGroup>
      </Field>
    </FieldGroup>
  ),
};

export const Choices: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-6">
      <div className="flex items-center gap-2">
        <Checkbox id="consent" defaultChecked />
        <Label htmlFor="consent">I agree to AI-assisted screening</Label>
      </div>
      <div className="flex items-center gap-2">
        <Switch id="auto" />
        <Label htmlFor="auto">Auto-advance above the threshold</Label>
      </div>
      <RadioGroup defaultValue="hybrid" aria-label="Work mode">
        {["onsite", "hybrid", "remote"].map((v) => (
          <div key={v} className="flex items-center gap-2">
            <RadioGroupItem value={v} id={v} />
            <Label htmlFor={v} className="capitalize">
              {v}
            </Label>
          </div>
        ))}
      </RadioGroup>
      <div className="flex flex-col gap-2">
        <Label id="threshold-label">Advance threshold</Label>
        <Slider defaultValue={[70]} max={100} step={5} aria-labelledby="threshold-label" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="seniority">Seniority</Label>
        <Select defaultValue="senior">
          <SelectTrigger id="seniority" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="junior">Junior</SelectItem>
            <SelectItem value="mid">Mid</SelectItem>
            <SelectItem value="senior">Senior</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  ),
};
