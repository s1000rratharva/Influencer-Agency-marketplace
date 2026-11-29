/**
 * Shared visibility rules for the business-facing creator directory.
 *
 * A creator becomes browsable once they either finish onboarding or publish
 * something in their portfolio. Adding portfolio work is an explicit act of
 * making that work available to businesses, so it must not be blocked by an
 * unfinished onboarding wizard. Profiles with neither are half-finished
 * signups and stay hidden.
 *
 * The onboarding flag is only available after the directory-view migration
 * has been applied, so every helper here also works against the older view
 * that does not expose it.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validOwnerIds(portfolioOwnerIds: string[]): string[] {
  return [...new Set(portfolioOwnerIds)].filter((id) => UUID_PATTERN.test(id));
}

export function isCreatorDiscoverable(
  creator: { onboarding_completed?: boolean | null },
  portfolioItemCount: number,
): boolean {
  return creator.onboarding_completed === true || portfolioItemCount > 0;
}

/**
 * PostgREST filter matching completed creators plus any creator who owns at
 * least one portfolio item. IDs come from the database, but are still
 * validated so the filter expression cannot be shaped by bad data.
 */
export function discoverabilityFilter(portfolioOwnerIds: string[]): string {
  const ids = validOwnerIds(portfolioOwnerIds);
  if (ids.length === 0) return "onboarding_completed.eq.true";

  return `onboarding_completed.eq.true,profile_id.in.(${ids.join(",")})`;
}

/** Fallback for databases where the view has no `onboarding_completed` column. */
export function portfolioOwnerFilter(portfolioOwnerIds: string[]): string {
  const ids = validOwnerIds(portfolioOwnerIds);
  return ids.length > 0 ? `profile_id.in.(${ids.join(",")})` : "profile_id.is.null";
}
