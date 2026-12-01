import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import Image from "next/image";
import { ImagesIcon, MapPinIcon } from "lucide-react";

import { requireBusiness } from "@/lib/auth/session";
import { verificationStatusLabel } from "@/lib/labels";
import { uuidSchema } from "@/lib/validations/ids";
import { getCreatorPortfolio } from "@/services/creator-directory.service";
import { ApproachCreatorButton } from "@/components/business/approach-creator-button";
import { PortfolioGallery } from "@/components/business/portfolio-gallery";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = { title: "Creator portfolio" };

type PageProps = {
  params: Promise<{ profileId: string }>;
};

/**
 * Read-only portfolio page a business opens from the browse grid (or from
 * an application). Only finished creators are exposed by the directory view,
 * and the session is re-verified here — never trusted from the layout.
 */
export default function CreatorPortfolioPage({ params }: PageProps) {
  return (
    <Suspense fallback={<CreatorPortfolioSkeleton />}>
      <CreatorPortfolioLoader params={params} />
    </Suspense>
  );
}

async function CreatorPortfolioLoader({ params }: PageProps) {
  await connection();
  const { profileId } = await params;
  const parsedId = uuidSchema.safeParse(profileId);
  if (!parsedId.success) notFound();

  await requireBusiness();
  const detail = await getCreatorPortfolio(parsedId.data);
  if (!detail) notFound();

  const { creator, items, socialAccounts } = detail;
  const displayName = creator.full_name ?? creator.username ?? "Creator";
  const location = [creator.city, creator.state].filter(Boolean).join(", ");
  const joined = new Date(creator.created_at).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      <Link
        href="/business/discover-creators"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← Back to creators
      </Link>

      <Card className="mt-6">
        <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start">
          <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
            {creator.avatar_url ? (
              <Image
                src={creator.avatar_url}
                alt=""
                width={64}
                height={64}
                unoptimized
                className="size-full object-cover"
              />
            ) : (
              <ImagesIcon className="size-7 text-muted-foreground" aria-hidden />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {displayName}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {creator.username ? <span>@{creator.username}</span> : null}
              {location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPinIcon className="size-3.5" aria-hidden />
                  {location}
                </span>
              ) : null}
              <span>Joined {joined}</span>
            </p>

            {creator.bio ? (
              <p className="mt-3 whitespace-pre-wrap break-words text-sm">{creator.bio}</p>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-1.5">
              {creator.niches.map((niche) => (
                <Badge key={`niche-${niche}`} variant="outline" className="text-xs">
                  {niche.replace(/_/g, " ")}
                </Badge>
              ))}
              {creator.content_types.map((type) => (
                <Badge key={`type-${type}`} variant="secondary" className="text-xs">
                  {type.replace(/_/g, " ")}
                </Badge>
              ))}
            </div>

            {creator.languages.length > 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Speaks {creator.languages.join(", ")}
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-col gap-3 sm:w-44">
            <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-center">
              <p className="text-2xl font-semibold">{items.length}</p>
              <p className="text-xs text-muted-foreground">
                Portfolio {items.length === 1 ? "item" : "items"}
              </p>
            </div>
            <ApproachCreatorButton creatorId={creator.profile_id} />
            <p className="text-center text-xs text-muted-foreground">
              Starts a direct message thread — no campaign needed.
            </p>
          </div>
        </CardContent>
      </Card>

      {socialAccounts.length > 0 ? (
        <Card className="mt-6">
          <CardContent className="p-5">
            <h2 className="text-sm font-medium">Real numbers</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {socialAccounts.map((account) => (
                <li
                  key={account.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {capitalize(account.platform)} @{account.username}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {account.follower_count.toLocaleString("en-US")}{" "}
                      followers
                    </p>
                  </div>
                  {account.verification_status === "verified" ? (
                    <Badge variant="secondary" className="shrink-0 text-xs">
                      {verificationStatusLabel(account.verification_status)}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="shrink-0 text-xs">
                      Self-reported
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <PortfolioGallery items={items} />
    </div>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");
}

function CreatorPortfolioSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8" aria-hidden>
      <div className="h-4 w-32 animate-pulse rounded-xl bg-muted" />
      <div className="mt-6 rounded-2xl border border-border bg-card p-5">
        <div className="flex gap-5">
          <div className="size-16 shrink-0 animate-pulse rounded-full bg-muted" />
          <div className="min-w-0 flex-1">
            <div className="h-7 w-full max-w-56 animate-pulse rounded-xl bg-muted" />
            <div className="mt-3 h-4 w-full max-w-72 animate-pulse rounded-xl bg-muted" />
            <div className="mt-4 h-4 w-full max-w-lg animate-pulse rounded-xl bg-muted" />
          </div>
          <div className="hidden h-28 w-44 shrink-0 animate-pulse rounded-xl border border-border bg-card sm:block" />
        </div>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="h-64 animate-pulse rounded-2xl border border-border bg-card"
          />
        ))}
      </div>
    </div>
  );
}
