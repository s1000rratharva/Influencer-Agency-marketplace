import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PortfolioGallery } from "@/components/business/portfolio-gallery";
import type { PortfolioItem } from "@/types/creator.types";

function item(overrides: Partial<PortfolioItem> = {}): PortfolioItem {
  return {
    id: "item-1",
    profile_id: "11111111-1111-1111-1111-111111111111",
    title: "Summer lookbook",
    description: "A carousel shot for a beauty brand.",
    media_type: "image",
    media_url: "https://cdn.example.com/lookbook.jpg",
    position: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("PortfolioGallery", () => {
  it("shows an empty state instead of a broken grid", () => {
    render(<PortfolioGallery items={[]} />);

    expect(screen.getByText("No portfolio items yet")).toBeInTheDocument();
    expect(
      screen.getByText(/No work has been added/),
    ).toBeInTheDocument();
  });

  it("renders read-only cards that open the original link safely", () => {
    render(
      <PortfolioGallery
        items={[
          item(),
          item({
            id: "item-2",
            title: "Recipe reel",
            media_type: "video_link",
            media_url: "https://www.instagram.com/reel/abc",
            description: null,
          }),
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Portfolio" })).toBeInTheDocument();
    expect(screen.getByText("2 items · opens the original link")).toBeInTheDocument();

    const imageCard = screen.getByRole("link", {
      name: "Summer lookbook — open image",
    });
    expect(imageCard).toHaveAttribute(
      "href",
      "https://cdn.example.com/lookbook.jpg",
    );
    expect(imageCard).toHaveAttribute("target", "_blank");
    expect(imageCard).toHaveAttribute("rel", "noopener noreferrer");
    expect(
      within(imageCard).getByRole("img", { name: "Summer lookbook" }),
    ).toBeInTheDocument();

    const videoCard = screen.getByRole("link", {
      name: "Recipe reel — open video link",
    });
    expect(videoCard).toHaveAttribute(
      "href",
      "https://www.instagram.com/reel/abc",
    );
    expect(screen.getByText("No description provided.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
