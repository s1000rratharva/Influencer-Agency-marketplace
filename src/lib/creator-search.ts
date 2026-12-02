import { NICHE_OPTIONS, type Niche } from "@/types/creator.types";

/**
 * Pure helpers for the business "Discover creators" browser.
 *
 * Search terms reach PostgREST through `.or("…ilike.%term%,…")`, so the
 * characters that structure that expression (comma, parentheses, percent,
 * quotes) are stripped before the term is used. Kept browser-safe so the
 * parsing rules can be unit-tested.
 */

export const CREATOR_BROWSE_PAGE_SIZE = 12;

const MAX_SEARCH_LENGTH = 80;

function firstValue(raw: string | string[] | undefined): string {
  return (Array.isArray(raw) ? (raw[0] ?? "") : raw ?? "").trim();
}

/** Reduce raw `?q=` input to letters/digits/single spaces. */
export function sanitizeCreatorSearch(
  raw: string | string[] | undefined,
): string {
  return firstValue(raw)
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SEARCH_LENGTH);
}

/** Accept a niche only when it is a known option; anything else is ignored. */
export function parseCreatorNiche(
  raw: string | string[] | undefined,
): Niche | null {
  const value = firstValue(raw);
  return (NICHE_OPTIONS as readonly string[]).includes(value)
    ? (value as Niche)
    : null;
}

/** Page numbers arrive as strings and must always resolve to >= 1. */
export function parseCreatorBrowsePage(
  raw: string | string[] | undefined,
): number {
  const page = Number.parseInt(firstValue(raw), 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export interface CreatorBrowsePathInput {
  q?: string;
  niche?: Niche | null;
  page?: number;
}

/** Stable, encoded path for browse links (search, niche and paging). */
export function buildCreatorBrowsePath({
  q = "",
  niche = null,
  page = 1,
}: CreatorBrowsePathInput): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (niche) params.set("niche", niche);
  if (page > 1) params.set("page", String(page));

  const query = params.toString();
  return query
    ? `/business/discover-creators?${query}`
    : "/business/discover-creators";
}
