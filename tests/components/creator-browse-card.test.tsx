import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CreatorBrowseCard } from "@/components/business/creator-browse-card";
import type { CreatorBrowseCard as CreatorBrowseCardData } from "@/services/creator-directory.service";

function creator(
  overrides: Partial<CreatorBrowseCardData> = {},
): CreatorBrowseCardData {
  return {
    profile_id: "11111111-1111-1111-1111-111111111111",
    username: "anamun",
    full_name: "Ana Mun",
    avatar_url: null,
    city: "Mumbai",
    state: "MH",
    bio: "Beauty creator making short-form videos.",
    niches: ["beauty", "fashion", "home_decor", "food"],
    custom_niche: null,
    languages: ["english", "hindi"],
    content_types: ["reels"],
    collaboration_preferences: ["paid"],
    created_at: "2026-01-01T00:00:00Z",
    onboarding_completed: true,
    portfolio_count: 3,
    cover_url: null,
    ...overrides,
  };
}

describe("CreatorBrowseCard", () => {
  it("links to the creator's portfolio page with identity and count", () => {
    render(<CreatorBrowseCard creator={creator()} />);

    const link = screen.getByRole("link", { name: /Ana Mun/ });
    expect(link).toHaveAttribute(
      "href",
      "/business/discover-creators/11111111-1111-1111-1111-111111111111",
    );
    expect(screen.getByText("@anamun")).toBeInTheDocument();
    expect(screen.getByText("3 items")).toBeInTheDocument();
    expect(screen.getByText(/Mumbai, MH/)).toBeInTheDocument();
    expect(screen.getByText(/Beauty creator/)).toBeInTheDocument();
  });

  it("caps niche badges and shows the overflow count", () => {
    render(<CreatorBrowseCard creator={creator()} />);

    expect(screen.getByText("beauty")).toBeInTheDocument();
    expect(screen.getByText("home decor")).toBeInTheDocument();
    expect(screen.queryByText("food")).not.toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
  });

  it("renders a single item label and a fallback name", () => {
    render(
      <CreatorBrowseCard
        creator={creator({
          full_name: null,
          username: null,
          portfolio_count: 1,
          niches: [],
          bio: null,
        })}
      />,
    );

    expect(screen.getByText("Creator")).toBeInTheDocument();
    expect(screen.getByText("1 item")).toBeInTheDocument();
    expect(screen.getByText("No handle yet")).toBeInTheDocument();
  });
});
