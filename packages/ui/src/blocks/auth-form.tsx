import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Spinner } from "@hirevine/ui/components/spinner";

import { Note } from "./note";

export type AuthMode = "sign-in" | "sign-up";

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

const signUpSchema = signInSchema.extend({
  displayName: z.string().trim().min(1, "Enter your name").max(120),
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters"),
  workspaceName: z.string().trim().max(120).optional(),
});

export type AuthValues = z.infer<typeof signUpSchema>;

export interface AuthFormProps {
  mode: AuthMode;
  /** Ask for a workspace (team) name on sign-up: managers only. */
  withWorkspace?: boolean;
  title: string;
  description?: string;
  /** The only address this form can use, such as the one an invite was sent to. */
  email?: string;
  error?: string | null;
  onSubmit: (values: AuthValues) => Promise<void> | void;
  /** Shown under the button, such as a link to switch between sign-in and sign-up. */
  footer?: React.ReactNode;
}

/** Email and password only (no social buttons, no password reset until there is a domain to send email from). */
export function AuthForm({ mode, withWorkspace = false, title, description, email = "", error, onSubmit, footer }: AuthFormProps) {
  const signUp = mode === "sign-up";
  const form = useForm<AuthValues>({
    resolver: zodResolver(signUp ? signUpSchema : signInSchema) as never,
    defaultValues: { email, password: "", displayName: "", workspaceName: "" },
  });
  const { register, handleSubmit, formState } = form;
  const errors = formState.errors;

  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit((v) => onSubmit(v))} noValidate>
      <div className="flex flex-col gap-1 text-center">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="text-sm text-balance text-muted-foreground">{description}</p> : null}
      </div>
      {error ? <Note tone="danger" title={error} /> : null}
      <FieldGroup>
        {signUp ? (
          <Field data-invalid={!!errors.displayName}>
            <FieldLabel htmlFor="displayName">Your name</FieldLabel>
            <Input id="displayName" autoComplete="name" aria-invalid={!!errors.displayName} {...register("displayName")} />
            <FieldError errors={[errors.displayName]} />
          </Field>
        ) : null}
        {signUp && withWorkspace ? (
          <Field>
            <FieldLabel htmlFor="workspaceName">Company or team</FieldLabel>
            <Input id="workspaceName" autoComplete="organization" {...register("workspaceName")} />
            <FieldDescription>You can change this later.</FieldDescription>
          </Field>
        ) : null}
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" autoComplete="email" inputMode="email" readOnly={!!email} aria-invalid={!!errors.email} {...register("email")} />
          <FieldError errors={[errors.email]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            type="password"
            autoComplete={signUp ? "new-password" : "current-password"}
            aria-invalid={!!errors.password}
            {...register("password")}
          />
          {signUp && !errors.password ? <FieldDescription>At least 8 characters.</FieldDescription> : null}
          <FieldError errors={[errors.password]} />
        </Field>
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Spinner /> : null}
          {signUp ? "Create account" : "Sign in"}
        </Button>
      </FieldGroup>
      {footer ? <div className="text-center text-sm text-muted-foreground">{footer}</div> : null}
    </form>
  );
}

const newPasswordSchema = signUpSchema.pick({ password: true });

/** Choosing a new password from a one-time link. */
export function NewPasswordForm({ error, onSubmit }: { error?: string | null; onSubmit: (password: string) => Promise<void> | void }) {
  const { register, handleSubmit, formState } = useForm<{ password: string }>({ resolver: zodResolver(newPasswordSchema) as never, defaultValues: { password: "" } });
  const invalid = formState.errors.password;
  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit((v) => onSubmit(v.password))} noValidate>
      {error ? <Note tone="danger" title={error} /> : null}
      <FieldGroup>
        <Field data-invalid={!!invalid}>
          <FieldLabel htmlFor="new-password">New password</FieldLabel>
          <Input id="new-password" type="password" autoComplete="new-password" aria-invalid={!!invalid} {...register("password")} />
          {invalid ? null : <FieldDescription>At least 8 characters. You'll be signed out on every device.</FieldDescription>}
          <FieldError errors={[invalid]} />
        </Field>
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Spinner /> : null}
          Save password
        </Button>
      </FieldGroup>
    </form>
  );
}
