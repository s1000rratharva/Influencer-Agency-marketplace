import { describe, expect, it } from "vitest";

import {
  discoverabilityFilter,
  isCreatorDiscoverable,
  portfolioOwnerFilter,
} from "@/lib/creator-visibility";

const CREATOR_A = "11111111-1111-4111-8111-111111111111";
const CREATOR_B = "22222222-2222-4222-8222-222222222222";

describe("creator visibility", () => {
  it("shows finished creators and creators with published work", () => {
    expect(isCreatorDiscoverable({ onboarding_completed: true }, 0)).toBe(true);
    expect(isCreatorDiscoverable({ onboarding_completed: false }, 1)).toBe(true);
  });

  it("hides half-finished signups with no portfolio", () => {
    expect(isCreatorDiscoverable({ onboarding_completed: false }, 0)).toBe(false);
  });

  it("works when the directory view does not expose the flag yet", () => {
    expect(isCreatorDiscoverable({}, 1)).toBe(true);
    expect(isCreatorDiscoverable({}, 0)).toBe(false);
    expect(portfolioOwnerFilter([CREATOR_A])).toBe(
      `profile_id.in.(${CREATOR_A})`,
    );
    expect(portfolioOwnerFilter([])).toBe("profile_id.is.null");
  });

  it("matches completed creators when nobody has portfolio work", () => {
    expect(discoverabilityFilter([])).toBe("onboarding_completed.eq.true");
  });

  it("also matches portfolio owners, without duplicate IDs", () => {
    expect(discoverabilityFilter([CREATOR_A, CREATOR_A, CREATOR_B])).toBe(
      `onboarding_completed.eq.true,profile_id.in.(${CREATOR_A},${CREATOR_B})`,
    );
  });

  it("ignores malformed IDs so the filter cannot be shaped by bad data", () => {
    expect(discoverabilityFilter(["drop table;", CREATOR_A])).toBe(
      `onboarding_completed.eq.true,profile_id.in.(${CREATOR_A})`,
    );
  });
});
