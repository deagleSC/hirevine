import { zodResolver } from "@hookform/resolvers/zod";
import { useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Textarea } from "@hirevine/ui/components/textarea";

import { Note } from "./note";

export const TEAM_SIZES = ["1-10", "11-50", "51-200", "201-1000", "1000+"] as const;

const short = (missing: string) => z.string().trim().min(1, missing).max(120, "Use at most 120 characters");
const schema = z.object({
  name: short("Enter your name"),
  email: z.string().trim().email("Enter a valid email address").max(254, "Use at most 254 characters"),
  company: short("Enter your company's name"),
  team_size: z.enum(TEAM_SIZES, { error: "Select your company size" }),
  message: z.string().trim().min(1, "Describe your hiring needs").max(4000, "Use at most 4000 characters"),
});
export type EnquiryValues = z.infer<typeof schema>;

/** A hiring team asks to come on board. What they typed is kept when sending fails. */
export function EnquiryForm({ error, onSubmit }: { error?: string | null; onSubmit: (values: EnquiryValues) => Promise<void> }) {
  const id = useId();
  const { register, control, handleSubmit, formState } = useForm<EnquiryValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: { name: "", email: "", company: "", message: "" },
  });
  const { errors, isSubmitting } = formState;
  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <FieldGroup>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor={`${id}-name`}>Your name</FieldLabel>
            <Input id={`${id}-name`} autoComplete="name" aria-invalid={!!errors.name} {...register("name")} />
            <FieldError errors={[errors.name]} />
          </Field>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor={`${id}-email`}>Work email</FieldLabel>
            <Input id={`${id}-email`} type="email" autoComplete="email" inputMode="email" aria-invalid={!!errors.email} {...register("email")} />
            <FieldError errors={[errors.email]} />
          </Field>
          <Field data-invalid={!!errors.company}>
            <FieldLabel htmlFor={`${id}-company`}>Company</FieldLabel>
            <Input id={`${id}-company`} autoComplete="organization" aria-invalid={!!errors.company} {...register("company")} />
            <FieldError errors={[errors.company]} />
          </Field>
          <Field data-invalid={!!errors.team_size}>
            <FieldLabel htmlFor={`${id}-size`}>Company size</FieldLabel>
            <Controller
              control={control}
              name="team_size"
              render={({ field }) => (
                <Select value={field.value ?? ""} onValueChange={field.onChange}>
                  <SelectTrigger id={`${id}-size`} ref={field.ref} onBlur={field.onBlur} aria-invalid={!!errors.team_size}>
                    <SelectValue placeholder="Select a size" />
                  </SelectTrigger>
                  <SelectContent>
                    {TEAM_SIZES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s.replace("-", " to ").replace("1000+", "More than 1000")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError errors={[errors.team_size]} />
          </Field>
        </div>
        <Field data-invalid={!!errors.message}>
          <FieldLabel htmlFor={`${id}-message`}>What are your hiring needs?</FieldLabel>
          <Textarea id={`${id}-message`} rows={5} className="min-h-28" maxLength={4000} aria-invalid={!!errors.message} {...register("message")} />
          <FieldDescription>For example, the roles you hire for, typical application volumes and your current challenges.</FieldDescription>
          <FieldError errors={[errors.message]} />
        </Field>
        {error ? <Note tone="destructive" title={error} /> : null}
        <Button type="submit" className="self-start max-md:h-11 max-md:w-full" disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          Contact us
        </Button>
      </FieldGroup>
    </form>
  );
}
