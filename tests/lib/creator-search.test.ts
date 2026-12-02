import { describe, expect, it } from "vitest";

import {
  buildCreatorBrowsePath,
  CREATOR_BROWSE_PAGE_SIZE,
  parseCreatorBrowsePage,
  parseCreatorNiche,
  sanitizeCreatorSearch,
} from "@/lib/creator-search";

describe("creator-search helpers", () => {
  it("strips PostgREST filter characters from search terms", () => {
    expect(sanitizeCreatorSearch("  Ana, (Mun)!  ")).toBe("Ana Mun");
    expect(sanitizeCreatorSearch("100% \"quoted\"")).toBe("100 quoted");
    expect(sanitizeCreatorSearch(undefined)).toBe("");
    expect(sanitizeCreatorSearch(["Beauty", "ignored"])).toBe("Beauty");
  });

  it("caps the search term so the or() expression stays small", () => {
    expect(sanitizeCreatorSearch("a".repeat(500))).toHaveLength(80);
  });

  it("only accepts known niches", () => {
    expect(parseCreatorNiche("home_decor")).toBe("home_decor");
    expect(parseCreatorNiche("not-a-niche")).toBeNull();
    expect(parseCreatorNiche(undefined)).toBeNull();
    expect(parseCreatorNiche(["beauty"])).toBe("beauty");
  });

  it("coerces page params to a page number >= 1", () => {
    expect(parseCreatorBrowsePage("3")).toBe(3);
    expect(parseCreatorBrowsePage("0")).toBe(1);
    expect(parseCreatorBrowsePage("-4")).toBe(1);
    expect(parseCreatorBrowsePage("abc")).toBe(1);
    expect(parseCreatorBrowsePage(undefined)).toBe(1);
  });

  it("builds browse paths that preserve filters and skip page 1", () => {
    expect(buildCreatorBrowsePath({})).toBe("/business/discover-creators");
    expect(
      buildCreatorBrowsePath({ q: "Ana Mun", niche: "fashion", page: 4 }),
    ).toBe(
      "/business/discover-creators?q=Ana+Mun&niche=fashion&page=4",
    );
    expect(buildCreatorBrowsePath({ q: "Ana", page: 1 })).toBe(
      "/business/discover-creators?q=Ana",
    );
    expect(CREATOR_BROWSE_PAGE_SIZE).toBeGreaterThan(0);
  });
});
