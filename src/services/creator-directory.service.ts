import "server-only";

import { createClient } from "@/lib/supabase/server";
import { CREATOR_BROWSE_PAGE_SIZE } from "@/lib/creator-search";
import {
  discoverabilityFilter,
  isCreatorDiscoverable,
  portfolioOwnerFilter,
} from "@/lib/creator-visibility";
import { listPortfolioItemsFor } from "./portfolio.service";
import { listPublicSocialAccounts } from "./social-account.service";
import type {
  CreatorDirectoryEntry,
  PortfolioItem,
  SocialAccount,
} from "@/types/creator.types";

/**
 * Read paths for the business-facing creator browser.
 *
 * Everything here runs through the `creator_directory` view (public-safe
 * columns only — never email/phone) and the public-read portfolio/social
 * tables, so no owner scoping is needed. A creator is visible once onboarding
 * is complete OR they have published portfolio work; signups with neither are
 * excluded (see `src/lib/creator-visibility.ts`).
 */

export interface CreatorBrowseFilters {
  search: string;
  niche: string | null;
  page: number;
}

export interface CreatorBrowseCard extends CreatorDirectoryEntry {
  portfolio_count: number;
  /** First uploaded image in the portfolio, when there is one. */
  cover_url: string | null;
}

export interface CreatorBrowsePage {
  creators: CreatorBrowseCard[];
  page: number;
  pageSize: number;
  total: number;
}

export interface CreatorPortfolioDetail {
  creator: CreatorDirectoryEntry;
  items: PortfolioItem[];
  socialAccounts: SocialAccount[];
}

/**
 * One page of creators for the browse grid, enriched with portfolio counts
 * and a cover image. Returns null when the query fails so the page can show
 * an error instead of an "empty" state.
 *
 * The search term must already be sanitized (see `sanitizeCreatorSearch`).
 */
export async function listCreatorsForBrowse(
  filters: CreatorBrowseFilters,
): Promise<CreatorBrowsePage | null> {
  const supabase = await createClient();
  const portfolioOwnerIds = await listPortfolioOwnerIds(supabase);

  const runQuery = async (visibility: string) => {
    let query = supabase
      .from("creator_directory")
      .select("*", { count: "exact" });

    if (filters.search) {
      const pattern = `%${filters.search}%`;
      // One `or` filter only: PostgREST combines duplicate `or` params in
      // ways that are easy to get wrong, so visibility and search are nested.
      query = query.or(
        `and(or(${visibility}),or(full_name.ilike.${pattern},username.ilike.${pattern}))`,
      );
    } else {
      query = query.or(visibility);
    }
    if (filters.niche) {
      query = query.contains("niches", [filters.niche]);
    }

    const from = (filters.page - 1) * CREATOR_BROWSE_PAGE_SIZE;
    return query
      .order("created_at", { ascending: false })
      .range(from, from + CREATOR_BROWSE_PAGE_SIZE - 1);
  };

  let { data, error, count } = await runQuery(
    discoverabilityFilter(portfolioOwnerIds),
  );

  // Older databases have not applied the migration that exposes the flag on
  // the view. Portfolio ownership alone still identifies published creators.
  if (error && isMissingOnboardingColumn(error)) {
    ({ data, error, count } = await runQuery(
      portfolioOwnerFilter(portfolioOwnerIds),
    ));
  }

  if (error) return null;

  const entries = (data ?? []) as CreatorDirectoryEntry[];
  const { counts, covers } = await loadPortfolioPreviews(
    supabase,
    entries.map((entry) => entry.profile_id),
  );

  return {
    creators: entries.map((entry) => ({
      ...entry,
      portfolio_count: counts.get(entry.profile_id) ?? 0,
      cover_url: covers.get(entry.profile_id) ?? null,
    })),
    page: filters.page,
    pageSize: CREATOR_BROWSE_PAGE_SIZE,
    total: count ?? entries.length,
  };
}

/** One creator's public profile, portfolio and linked social accounts. */
export async function getCreatorPortfolio(
  profileId: string,
): Promise<CreatorPortfolioDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("creator_directory")
    .select("*")
    .eq("profile_id", profileId)
    .maybeSingle();

  if (error || !data) return null;

  const [items, socialAccounts] = await Promise.all([
    listPortfolioItemsFor(profileId),
    listPublicSocialAccounts(profileId),
  ]);

  if (!isCreatorDiscoverable(data, items.length)) return null;

  return {
    creator: data as CreatorDirectoryEntry,
    items,
    socialAccounts,
  };
}

type PreviewSupabase = Awaited<ReturnType<typeof createClient>>;

function isMissingOnboardingColumn(error: {
  code?: string;
  message?: string;
}): boolean {
  return (
    error.code === "42703" &&
    (error.message ?? "").includes("onboarding_completed")
  );
}

/** Profile IDs of creators who have published portfolio work. */
async function listPortfolioOwnerIds(
  supabase: PreviewSupabase,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("portfolio_items")
    .select("profile_id");

  if (error) return [];
  return [
    ...new Set(
      (data ?? [])
        .map((row) => row.profile_id)
        .filter((id): id is string => typeof id === "string"),
    ),
  ];
}

/** Single extra query for counts + first image across the whole page. */
async function loadPortfolioPreviews(
  supabase: PreviewSupabase,
  profileIds: string[],
): Promise<{
  counts: Map<string, number>;
  covers: Map<string, string>;
}> {
  const counts = new Map<string, number>();
  const covers = new Map<string, string>();
  if (profileIds.length === 0) return { counts, covers };

  const { data } = await supabase
    .from("portfolio_items")
    .select("profile_id, media_url, media_type")
    .in("profile_id", profileIds)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  for (const row of (data ?? []) as Array<{
    profile_id: string;
    media_url: string;
    media_type: string;
  }>) {
    counts.set(row.profile_id, (counts.get(row.profile_id) ?? 0) + 1);
    if (row.media_type === "image" && !covers.has(row.profile_id)) {
      covers.set(row.profile_id, row.media_url);
    }
  }

  return { counts, covers };
}
