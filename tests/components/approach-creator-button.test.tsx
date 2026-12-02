import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/app/business/discover-creators/actions", () => ({
  approachCreatorAction: vi.fn(),
}));

import { approachCreatorAction } from "@/app/business/discover-creators/actions";
import { ApproachCreatorButton } from "@/components/business/approach-creator-button";
import { toast } from "sonner";

const approachMock = vi.mocked(approachCreatorAction);
const creatorId = "11111111-1111-1111-1111-111111111111";

describe("ApproachCreatorButton", () => {
  beforeEach(() => {
    navigation.push.mockReset();
    approachMock.mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it("opens the outreach thread and navigates into it", async () => {
    approachMock.mockResolvedValue({
      ok: true,
      message: null,
      conversationId: "22222222-2222-2222-2222-222222222222",
    });

    render(<ApproachCreatorButton creatorId={creatorId} />);
    fireEvent.click(screen.getByRole("button", { name: /approach creator/i }));

    await waitFor(() => {
      expect(approachMock).toHaveBeenCalledWith(creatorId);
    });
    expect(navigation.push).toHaveBeenCalledWith(
      "/business/messages/22222222-2222-2222-2222-222222222222",
    );
  });

  it("stays put and reports a failure when the thread cannot open", async () => {
    approachMock.mockResolvedValue({
      ok: false,
      message: "Could not start a conversation with this creator.",
      conversationId: null,
    });

    render(<ApproachCreatorButton creatorId={creatorId} />);
    fireEvent.click(screen.getByRole("button", { name: /approach creator/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Could not start a conversation with this creator.",
      );
    });
    expect(navigation.push).not.toHaveBeenCalled();
  });
});
