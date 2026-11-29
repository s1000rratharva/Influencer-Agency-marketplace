import Image from "next/image";
import Link from "next/link";
import { ImagesIcon, MapPinIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { CreatorBrowseCard as CreatorBrowseCardData } from "@/services/creator-directory.service";

const MAX_NICHES_SHOWN = 3;

/**
 * One creator in the business browse grid. Server component — the whole
 * card is a link to the read-only portfolio page.
 */
export function CreatorBrowseCard({
  creator,
}: {
  creator: CreatorBrowseCardData;
}) {
  const displayName =
    creator.full_name ?? creator.username ?? "Creator";
  const location = [creator.city, creator.state].filter(Boolean).join(", ");
  const extraNiches = Math.max(
    0,
    creator.niches.length - MAX_NICHES_SHOWN,
  );

  return (
    <Link
      href={`/business/discover-creators/${creator.profile_id}`}
      className="group overflow-hidden rounded-2xl border border-border bg-card shadow-[0_18px_40px_color-mix(in_srgb,var(--foreground)_5%,transparent)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="relative aspect-video bg-muted">
        {creator.cover_url ? (
          <Image
            src={creator.cover_url}
            alt=""
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : creator.avatar_url ? (
          <div className="flex h-full w-full items-center justify-center bg-muted">
            <Image
              src={creator.avatar_url}
              alt=""
              width={64}
              height={64}
              unoptimized
              className="size-16 rounded-full object-cover"
            />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <ImagesIcon className="size-8" aria-hidden />
          </div>
        )}
        <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
          {creator.portfolio_count}{" "}
          {creator.portfolio_count === 1 ? "item" : "items"}
        </span>
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold group-hover:underline">
              {displayName}
            </h3>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {creator.username ? `@${creator.username}` : "No handle yet"}
              {location ? (
                <span className="inline-flex items-center gap-1">
                  {" · "}
                  <MapPinIcon className="size-3" aria-hidden />
                  {location}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        {creator.bio ? (
          <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
            {creator.bio}
          </p>
        ) : null}

        {creator.niches.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {creator.niches.slice(0, MAX_NICHES_SHOWN).map((niche) => (
              <Badge key={niche} variant="outline" className="text-xs">
                {niche.replace(/_/g, " ")}
              </Badge>
            ))}
            {extraNiches > 0 ? (
              <span className="text-xs text-muted-foreground">
                +{extraNiches}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
