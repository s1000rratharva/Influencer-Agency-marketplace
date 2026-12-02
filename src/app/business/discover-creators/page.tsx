import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CompassIcon, SearchIcon } from "lucide-react";

import { requireBusiness } from "@/lib/auth/session";
import {
  buildCreatorBrowsePath,
  parseCreatorBrowsePage,
  parseCreatorNiche,
  sanitizeCreatorSearch,
} from "@/lib/creator-search";
import { listCreatorsForBrowse } from "@/services/creator-directory.service";
import { NICHE_OPTIONS } from "@/types/creator.types";
import { CreatorBrowseCard } from "@/components/business/creator-browse-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Discover creators" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Business-side creator browser: search/niche filter over completed
 * creator profiles, each card linking to a read-only portfolio page.
 * Streams behind Suspense per the Cache Components rules.
 */
export default function DiscoverCreatorsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<DiscoverCreatorsSkeleton />}>
      <DiscoverCreatorsLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function DiscoverCreatorsLoader({ searchParams }: PageProps) {
  await connection();
  await requireBusiness();

  const params = await searchParams;
  const q = sanitizeCreatorSearch(params.q);
  const niche = parseCreatorNiche(params.niche);
  const page = parseCreatorBrowsePage(params.page);

  const results = await listCreatorsForBrowse({ search: q, niche, page });
  const hasFilters = q.length > 0 || niche !== null;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-border pb-7">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <CompassIcon className="size-3.5" />
            Creator portfolios
          </span>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            Discover creators
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Browse portfolios, see real numbers and shortlist the creators
            whose work fits your campaign.
          </p>
        </div>
      </div>

      <form
        method="get"
        action="/business/discover-creators"
        className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <label className="sr-only" htmlFor="creator-search">
          Search creators
        </label>
        <Input
          id="creator-search"
          name="q"
          defaultValue={q}
          placeholder="Search by name or @handle"
          className="sm:max-w-xs"
        />
        <label className="sr-only" htmlFor="creator-niche">
          Niche
        </label>
        <select
          id="creator-niche"
          name="niche"
          defaultValue={niche ?? ""}
          className="h-9 w-full rounded-full border border-input bg-transparent px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-auto"
        >
          <option value="">All niches</option>
          {NICHE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        <Button type="submit">
          <SearchIcon />
          Search
        </Button>
        {hasFilters ? (
          <Link
            href="/business/discover-creators"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            Clear filters
          </Link>
        ) : null}
      </form>

      {!results ? (
        <div
          className="mt-8 rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-center"
          role="alert"
        >
          <p className="text-sm font-medium">
            We could not load creators right now.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Refresh the page to try again.
          </p>
        </div>
      ) : results.creators.length === 0 ? (
        <div
          className="mt-8 rounded-2xl border border-border bg-card p-10 text-center"
          role="status"
        >
          <p className="text-sm font-medium">
            {hasFilters ? "No creators match those filters" : "No creators yet"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {hasFilters
              ? "Try a different name or clear the niche filter."
              : "Finished creators will show up here as they join the marketplace."}
          </p>
          {hasFilters ? (
            <Link
              href="/business/discover-creators"
              className="mt-4 inline-block text-sm font-medium underline"
            >
              Clear filters
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {results.creators.map((creator) => (
              <CreatorBrowseCard
                key={creator.profile_id}
                creator={creator}
              />
            ))}
          </div>

          <BrowsePagination
            page={results.page}
            total={results.total}
            pageSize={results.pageSize}
            q={q}
            niche={niche}
          />
        </>
      )}
    </div>
  );
}

function BrowsePagination({
  page,
  total,
  pageSize,
  q,
  niche,
}: {
  page: number;
  total: number;
  pageSize: number;
  q: string;
  niche: ReturnType<typeof parseCreatorNiche>;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;

  return (
    <nav
      className="mt-8 flex items-center justify-between gap-3"
      aria-label="Pagination"
    >
      {page > 1 ? (
        <Link
          href={buildCreatorBrowsePath({ q, niche, page: page - 1 })}
          className="text-sm font-medium underline-offset-4 hover:underline"
        >
          ← Previous
        </Link>
      ) : (
        <span aria-hidden />
      )}
      <span className="text-sm text-muted-foreground">
        Page {Math.min(page, totalPages)} of {totalPages}
      </span>
      {page < totalPages ? (
        <Link
          href={buildCreatorBrowsePath({ q, niche, page: page + 1 })}
          className="text-sm font-medium underline-offset-4 hover:underline"
        >
          Next →
        </Link>
      ) : (
        <span aria-hidden />
      )}
    </nav>
  );
}

function DiscoverCreatorsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="max-w-md border-b border-border pb-7">
        <div className="h-5 w-40 animate-pulse rounded-full bg-muted" />
        <div className="mt-4 h-9 w-72 animate-pulse rounded-xl bg-muted" />
        <div className="mt-3 h-4 w-full max-w-xl animate-pulse rounded-xl bg-muted" />
      </div>
      <div className="mt-6 h-9 w-full max-w-lg animate-pulse rounded-full bg-muted" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-72 animate-pulse rounded-2xl border border-border bg-card"
          />
        ))}
      </div>
    </div>
  );
}
