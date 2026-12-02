"use client";

import { useActionState, useEffect, useMemo, useRef, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { Loader2Icon } from "lucide-react";

import {
  updateProfile,
} from "./actions";
import { citiesForState, INDIAN_STATES } from "@/lib/locations";
import {
  profileEditSchema,
  type ProfileEditValues,
} from "@/lib/validations/profile";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NICHE_OPTIONS } from "@/types/creator.types";
import { label as labelFor, nicheLabel } from "@/lib/labels";
import { cn } from "cn";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function ProfileEditForm({
  defaultValues,
}: {
  defaultValues: ProfileEditValues;
}) {
  const [state, formAction, isPending] = useActionState(updateProfile, {
    ok: false,
    message: null,
    fieldErrors: {},
  });
  const [isSubmitting, startTransition] = useTransition();
  const errorsApplied = useRef("");

  const form = useForm<ProfileEditValues>({
    resolver: zodResolver(profileEditSchema),
    defaultValues,
  });

  // The city options follow the saved state (saved earlier as free text).
  const selectedState = useWatch({ control: form.control, name: "state" });
  const niches = useWatch({ control: form.control, name: "niches" });
  const currentPrimary = useWatch({ control: form.control, name: "primaryNiche" });
  const customNiche = useWatch({ control: form.control, name: "customNiche" });
  const hasOther = niches.includes("other");
  const cityOptions = useMemo(
    () => citiesForState(selectedState),
    [selectedState],
  );

  function toggleNiche(slug: ProfileEditValues["niches"][number], checked: boolean) {
    const next = checked
      ? [...niches.filter((item) => item !== slug), slug]
      : niches.filter((item) => item !== slug);

    form.setValue("niches", next, {
      shouldDirty: true,
      shouldValidate: true,
    });

    if (!next.includes(currentPrimary)) {
      form.setValue("primaryNiche", (next[0] ?? "") as ProfileEditValues["primaryNiche"], {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }

  // Server-side validation errors should appear next to the field, not
  // disappear into a generic banner.
  useEffect(() => {
    const key = JSON.stringify(state.fieldErrors);
    if (key === errorsApplied.current) return;
    errorsApplied.current = key;
    for (const [name, messages] of Object.entries(state.fieldErrors)) {
      if (messages?.[0]) {
        form.setError(name as keyof ProfileEditValues, {
          type: "server",
          message: messages[0],
        });
      }
    }
  }, [state.fieldErrors, form]);

  function onSubmit(values: ProfileEditValues) {
    startTransition(async () => {
      const formData = new FormData();
      formData.append("fullName", values.fullName);
      formData.append("username", values.username);
      formData.append("avatarUrl", values.avatarUrl ?? "");
      formData.append("city", values.city ?? "");
      formData.append("state", values.state ?? "");
      formData.append("phone", values.phone ?? "");
      formData.append("primaryNiche", values.primaryNiche);
      formData.append("customNiche", values.customNiche);
      for (const niche of values.niches) {
        formData.append("niches", niche);
      }
      await formAction(formData);
    });
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">
            Edit profile
          </h1>
          <p className="text-sm text-muted-foreground">
            Update your public profile details.
          </p>
        </div>
        <Link
          href="/creator/profile"
          className="shrink-0 text-sm text-muted-foreground hover:text-foreground hover:underline underline-offset-4"
        >
          ← Back to profile
        </Link>
      </div>

      {state.message && state.ok && (
        <Alert className="mt-6">
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}

      {!state.ok && state.message && (
        <Alert variant="destructive" className="mt-6">
          <AlertTitle>Could not save</AlertTitle>
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="mt-8 grid gap-6"
          noValidate
        >
          <Card>
            <CardHeader>
              <CardTitle>Basic details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <FormField
                control={form.control}
                name="fullName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Full name</FormLabel>
                    <FormControl>
                      <Input
                        autoComplete="name"
                        placeholder="Your full name"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Shown on your profile and to businesses.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Username</FormLabel>
                    <FormControl>
                      <Input
                        autoComplete="username"
                        placeholder="your_handle"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      3–30 letters, numbers or underscores. This is your public
                      handle.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="avatarUrl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Profile photo URL</FormLabel>
                    <FormControl>
                      <Input
                        type="url"
                        placeholder="https://example.com/photo.jpg"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      A direct link to a square image (JPG or PNG). Leave blank
                      to use your initials.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Location</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="state"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>State</FormLabel>
                    <FormControl>
                      <Combobox
                        value={field.value ?? ""}
                        onChange={(next) => {
                          field.onChange(next);
                          const currentCity = form.getValues("city");
                          if (
                            currentCity &&
                            !citiesForState(next).includes(currentCity)
                          ) {
                            form.setValue("city", "", { shouldDirty: true });
                          }
                        }}
                        options={INDIAN_STATES}
                        allowCustomValue
                        placeholder="Search your state…"
                        searchPlaceholder="Search states"
                        emptyMessage="No state matches that."
                      />
                    </FormControl>
                    <FormDescription>
                      Start typing to filter.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <FormControl>
                      <Combobox
                        value={field.value ?? ""}
                        onChange={field.onChange}
                        options={cityOptions}
                        allowCustomValue
                        disabled={!selectedState}
                        placeholder={
                          selectedState
                            ? "Search your city…"
                            : "Pick a state first"
                        }
                        searchPlaceholder="Search cities"
                        emptyMessage="No city matches — type it below."
                      />
                    </FormControl>
                    <FormDescription>
                      {selectedState
                        ? `Cities in ${selectedState}.`
                        : "Choose your state first."}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Content niches</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5">
              <FormField
                control={form.control}
                name="niches"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Your niches</FormLabel>
                    <FormDescription>
                      Pick up to 5 topics you create about. These drive your
                      campaign recommendations.
                    </FormDescription>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {NICHE_OPTIONS.map((option) => {
                        const checked = field.value.includes(option);
                        const atLimit = !checked && field.value.length >= 5;
                        return (
                          <label
                            key={option}
                            className={cn(
                              "flex cursor-pointer items-center gap-2 rounded-2xl border p-2.5 text-sm transition-colors hover:bg-muted",
                              checked ? "border-primary bg-primary/5" : "border-border",
                              atLimit && "cursor-not-allowed opacity-50",
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              disabled={atLimit}
                              onCheckedChange={(value) => toggleNiche(option, value === true)}
                            />
                            <span className="leading-tight">{labelFor(option)}</span>
                          </label>
                        );
                      })}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {field.value.length}/5 selected
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {hasOther ? (
                <FormField
                  control={form.control}
                  name="customNiche"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Your niche</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g. Pet care, Home brewing, Crochet"
                          maxLength={80}
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormDescription>
                        Write the topic that best describes your content. This is
                        saved with your profile.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}

              <FormField
                control={form.control}
                name="primaryNiche"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Primary niche</FormLabel>
                    <FormDescription>
                      Your main category — it gets the strongest match weight.
                    </FormDescription>
                    <Select
                      value={field.value || undefined}
                      onValueChange={field.onChange}
                      disabled={niches.length === 0}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choose your primary niche" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {niches.map((slug) => (
                          <SelectItem key={slug} value={slug}>
                            {nicheLabel(slug, customNiche)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Contact</CardTitle>
            </CardHeader>
            <CardContent>
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone (optional)</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        autoComplete="tel"
                        placeholder="+91 98765 43210"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Only shared with businesses after you accept a
                      collaboration.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Button type="button" variant="outline" asChild className="w-full sm:w-auto">
              <Link href="/creator/profile">Cancel</Link>
            </Button>
            <Button
              type="submit"
              disabled={isPending || isSubmitting}
              className="w-full min-w-32 sm:w-auto"
            >
              {isPending || isSubmitting ? (
                <>
                  <Loader2Icon className="animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  Save changes
                </>
              )}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
