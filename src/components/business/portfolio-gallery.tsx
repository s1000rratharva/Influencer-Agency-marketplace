import Image from "next/image";
import { ExternalLinkIcon, ImagesIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { isSafeHttpUrl } from "@/lib/safe-url";
import type { PortfolioItem } from "@/types/creator.types";

/**
 * Read-only portfolio renderer for a second viewer (businesses).
 *
 * Deliberately separate from the creator's `PortfolioCard`, which carries
 * edit/delete affordances. Every item links out to its original URL with
 * `rel="noopener noreferrer"`.
 */
export function PortfolioGallery({ items }: { items: PortfolioItem[] }) {
  if (items.length === 0) {
    return (
      <section className="mt-6 rounded-2xl border border-border bg-card p-10 text-center">
        <p className="text-sm font-medium">No portfolio items yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          No work has been added to this portfolio yet.
        </p>
      </section>
    );
  }

  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-medium">Portfolio</h2>
        <p className="text-xs text-muted-foreground">
          {items.length} {items.length === 1 ? "item" : "items"} · opens the
          original link
        </p>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <PortfolioGalleryCard key={item.id} item={item} />
        ))}
      </div>
    </section>
  );
}

function PortfolioGalleryCard({ item }: { item: PortfolioItem }) {
  const mediaLabel = item.media_type.replace(/_/g, " ");

  return (
    <Card className="group overflow-hidden">
      <a
        href={isSafeHttpUrl(item.media_url) ? item.media_url : undefined}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${item.title} — open ${mediaLabel}`}
        className="relative block aspect-video bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {item.media_type === "image" ? (
          <Image
            src={item.media_url}
            alt={item.title}
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <ImagesIcon className="size-8" aria-hidden />
            <span className="text-sm">{mediaLabel}</span>
          </div>
        )}
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-black/55 px-3 py-2 text-xs text-white">
          <span className="truncate">{item.title}</span>
          <span className="inline-flex shrink-0 items-center gap-1 font-medium">
            View
            <ExternalLinkIcon className="size-3.5" aria-hidden />
          </span>
        </span>
      </a>
      <CardContent className="p-4">
        <p className="line-clamp-2 text-sm text-muted-foreground">
          {item.description ?? "No description provided."}
        </p>
      </CardContent>
    </Card>
  );
}
