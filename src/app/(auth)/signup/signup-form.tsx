"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon, Loader2Icon } from "lucide-react";

import { signup, type AuthFormState } from "@/app/(auth)/actions";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { signupSchema } from "@/lib/validations/auth";
import { cn } from "cn";
import type * as z from "zod";

type SignupValues = z.output<typeof signupSchema>;

const initialState: AuthFormState = {
  error: null,
  fieldErrors: {},
  message: null,
};

const ROLE_OPTIONS = [
  {
    value: "creator" as const,
    title: "Creator",
    description: "I make content and want brand collaborations.",
  },
  {
    value: "business" as const,
    title: "Business",
    description: "I want to hire creators for campaigns.",
  },
];

export function SignupForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const roleParam = searchParams.get("role");
  const initialRole = roleParam === "business" ? "business" : "creator";

  const [state, formAction, isPending] = useActionState(signup, initialState);

  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      role: initialRole,
      fullName: "",
      email: "",
      password: "",
    },
  });

  const serverErrorsApplied = useRef<string>("");
  useEffect(() => {
    const key = JSON.stringify(state.fieldErrors);
    if (key === serverErrorsApplied.current) return;
    serverErrorsApplied.current = key;
    for (const [name, messages] of Object.entries(state.fieldErrors)) {
      if (messages?.[0]) {
        form.setError(name as keyof SignupValues, {
          type: "server",
          message: messages[0],
        });
      }
    }
  }, [state.fieldErrors, form]);

  // Keep the picker in sync with links like /signup?role=business.
  useEffect(() => {
    form.setValue("role", initialRole);
  }, [form, initialRole]);

  const selectedRole = useWatch({ control: form.control, name: "role" });

  return (
    <div className="rounded-3xl border border-border bg-card p-5 shadow-[0_18px_45px_color-mix(in_srgb,var(--foreground)_8%,transparent)] sm:p-6">
      <h1 className="text-lg font-semibold tracking-tight">
        Create your account
      </h1>
      <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
        Free to join. No card needed.
      </p>

      {state.error ? (
        <Alert variant="destructive" className="mt-4">
          <AlertCircleIcon />
          <AlertTitle>Sign up failed</AlertTitle>
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <Form {...form}>
        <form action={formAction} className="mt-4 grid gap-2.5 sm:gap-3" noValidate>
          <FormField
            control={form.control}
            name="role"
            render={({ field }) => (
              <FormItem>
                {/* Backs the button-based picker so the value is part
                    of the submitted FormData. */}
                <input type="hidden" name={field.name} value={field.value} readOnly />
                <FormLabel>I&apos;m joining as…</FormLabel>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup">
                  {ROLE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={field.value === option.value}
                      onClick={() => field.onChange(option.value)}
                      className={cn(
                        "rounded-xl border p-2 text-left transition-colors outline-none sm:p-2.5",
                        "focus-visible:ring-3 focus-visible:ring-ring/50",
                        field.value === option.value
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted",
                      )}
                    >
                      <span className="block text-sm font-medium">
                        {option.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground sm:text-xs">
                        {option.description}
                      </span>
                    </button>
                  ))}
                </div>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid gap-2.5 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="fullName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Full name</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="name"
                    placeholder="Your name"
                    className="h-9"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="h-9"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          </div>

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <PasswordInput
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    className="h-9"
                    {...field}
                  />
                </FormControl>
                <FormDescription className="text-[11px]">
                  8+ characters, including a letter and a number.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? (
              <>
                <Loader2Icon className="animate-spin" />
                Creating account…
              </>
            ) : (
              "Sign up"
            )}
          </Button>
        </form>
      </Form>

      <div className="mt-4">
        <div className="flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            or
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>
        <div className="mt-3">
          <GoogleAuthButton
            role={selectedRole ?? initialRole}
            next={next}
            label="Sign up with Google"
          />
        </div>
        <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
          We&apos;ll use the account type you selected above.
        </p>
      </div>

      <p className="mt-4 text-center text-xs text-muted-foreground sm:text-sm">
        Already have an account?{" "}
        <Link
          href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-primary hover:underline"
        >
          Log in
        </Link>
      </p>
    </div>
  );
}
