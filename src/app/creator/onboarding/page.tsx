import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireCreator } from "@/lib/auth/session";
import {
  isInstagramConfigured,
  readInstagramNotice,
} from "@/lib/instagram-oauth";
import { getOwnCreatorProfile } from "@/services/creator-profile.service";
import { listOwnSocialAccounts } from "@/services/social-account.service";
import { OnboardingWizard } from "./onboarding-wizard";
import type { OnboardingValues } from "@/lib/validations/onboarding";
import { LANGUAGE_OPTIONS, type Language, type Profile } from "@/types/creator.types";

export const metadata = { title: "Set up your profile" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Onboarding entry point. The session read streams in behind Suspense;
 * completed users are sent back to the dashboard, everyone else gets
 * the wizard resumed at their first unfinished step.
 */
export default function OnboardingPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div
          className="mx-auto w-full max-w-2xl px-4 py-10"
          aria-hidden
        >
          <div className="h-8 w-56 animate-pulse rounded-xl bg-muted" />
          <div className="mt-6 h-4 w-full max-w-md animate-pulse rounded-xl bg-muted" />
          <div className="mt-10 h-72 animate-pulse rounded-3xl bg-muted" />
        </div>
      }
    >
      <OnboardingLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function OnboardingLoader({ searchParams }: PageProps) {
  // The Supabase session check calls Date.now(); defer it to request time
  // so prerendering the static shell stays deterministic.
  await connection();
  const { user, profile } = await requireCreator();
  const creatorProfile = await getOwnCreatorProfile(user.id);

  if (creatorProfile?.onboarding_completed) {
    redirect("/creator/discover");
  }

  const socialAccounts = await listOwnSocialAccounts(user.id);
  const notice = readInstagramNotice(await searchParams);

  return (
    <OnboardingWizard
      profile={profile}
      initialStep={creatorProfile?.onboarding_step ?? 0}
      initialSocialAccounts={socialAccounts}
      initialValues={buildInitialValues(profile, creatorProfile)}
      instagramNotice={notice}
      instagramConfigured={isInstagramConfigured(process.env)}
    />
  );
}

type InitialValues = OnboardingValues;

function buildInitialValues(
  profile: Profile,
  creatorProfile: {
    bio: string | null;
    niches: string[];
    custom_niche: string | null;
    languages: string[];
    content_types: string[];
    collaboration_preferences: string[];
  } | null,
): InitialValues {
  return {
    fullName: profile.full_name ?? "",
    username: profile.username ?? "",
    avatarUrl: profile.avatar_url ?? "",
    city: profile.city ?? "",
    state: profile.state ?? "",
    bio: creatorProfile?.bio ?? "",
    niches: (creatorProfile?.niches ?? []) as OnboardingValues["niches"],
    primaryNiche: (creatorProfile?.niches[0] ?? "") as OnboardingValues["primaryNiche"],
    customNiche: creatorProfile?.custom_niche ?? "",
    // Drop saved values that are no longer in the India-first list, so a
    // resumed wizard can't get stuck failing the language step.
    languages: (creatorProfile?.languages ?? []).filter(
      (language): language is Language =>
        (LANGUAGE_OPTIONS as readonly string[]).includes(language),
    ),
    contentTypes: creatorProfile?.content_types ?? [],
    collaborationPreferences:
      creatorProfile?.collaboration_preferences ?? [],
    phone: profile.phone ?? "",
  };
}
