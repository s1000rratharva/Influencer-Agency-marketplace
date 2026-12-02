import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/creator/portfolio/actions", () => ({
  addPortfolioItem: vi.fn(async () => ({
    ok: true,
    message: null,
    fieldErrors: {},
  })),
  deletePortfolioItem: vi.fn(async () => ({
    ok: true,
    message: null,
    fieldErrors: {},
  })),
  updatePortfolioItem: vi.fn(async () => ({
    ok: true,
    message: null,
    fieldErrors: {},
  })),
}));

vi.mock("next/navigation", () => {
  const router = { refresh: vi.fn() };
  return { useRouter: () => router };
});

import * as portfolioActions from "@/app/creator/portfolio/actions";
import {
  AddPortfolioDialog,
  PortfolioCard,
  PortfolioItemDialog,
} from "@/app/creator/portfolio/page-client";
import type { PortfolioItem } from "@/types/creator.types";

const addMock = vi.mocked(portfolioActions.addPortfolioItem);
const deleteMock = vi.mocked(portfolioActions.deletePortfolioItem);
const updateMock = vi.mocked(portfolioActions.updatePortfolioItem);

function item(overrides: Partial<PortfolioItem> = {}): PortfolioItem {
  return {
    id: "22222222-2222-2222-2222-222222222222",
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

function submitDialog(name: RegExp) {
  const button = screen.getByRole("button", { name });
  const form = button.closest("form");
  if (!form) throw new Error("Submit button is not inside a form");
  fireEvent.submit(form);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PortfolioCard edit flow", () => {
  it("opens the dialog prefilled and submits the changed values", async () => {
    render(<PortfolioCard item={item()} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Edit Summer lookbook" }),
    );

    expect(
      screen.getByRole("heading", { name: "Edit portfolio item" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveValue("Summer lookbook");
    expect(screen.getByLabelText("Media URL")).toHaveValue(
      "https://cdn.example.com/lookbook.jpg",
    );

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Summer lookbook v2" },
    });
    submitDialog(/save changes/i);

    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    const payload = updateMock.mock.calls[0][1];
    expect(payload.get("itemId")).toBe("22222222-2222-2222-2222-222222222222");
    expect(payload.get("title")).toBe("Summer lookbook v2");
    expect(payload.get("media_type")).toBe("image");
    expect(addMock).not.toHaveBeenCalled();
  });

  it("shows server field errors without closing the dialog", async () => {
    updateMock.mockResolvedValueOnce({
      ok: false,
      message: null,
      fieldErrors: { title: ["Title is required."] },
    });
    const onClose = vi.fn();
    render(<PortfolioItemDialog open onClose={onClose} item={item()} />);

    submitDialog(/save changes/i);

    await waitFor(() =>
      expect(screen.getByText("Title is required.")).toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("does not self-close again when reopened after a successful save", async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <PortfolioItemDialog open onClose={onClose} item={item()} />,
    );

    submitDialog(/save changes/i);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    // The parent re-renders with a fresh onClose identity (and refreshed
    // item data) while `state.ok` is still true — without an identity
    // guard the dialog would treat that as a new success and self-close.
    const onCloseAgain = vi.fn();
    rerender(<PortfolioItemDialog open onClose={onCloseAgain} item={item()} />);
    expect(onCloseAgain).not.toHaveBeenCalled();
  });
});

describe("PortfolioCard delete flow", () => {
  it("opens a confirmation dialog and deletes only after confirming", async () => {
    render(<PortfolioCard item={item()} />);

    expect(deleteMock).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Delete Summer lookbook" }),
    );

    expect(
      screen.getByRole("heading", { name: "Delete portfolio item" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Remove "Summer lookbook" from your portfolio/i),
    ).toBeInTheDocument();
    expect(deleteMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /delete item/i }));

    await waitFor(() => expect(deleteMock).toHaveBeenCalledTimes(1));
    const payload = deleteMock.mock.calls[0][1];
    expect(payload.get("itemId")).toBe("22222222-2222-2222-2222-222222222222");
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Delete portfolio item" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("closes without deleting when cancelled", async () => {
    render(<PortfolioCard item={item()} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Delete Summer lookbook" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Delete portfolio item" }),
      ).not.toBeInTheDocument(),
    );
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("keeps the dialog open and shows an error when deletion fails", async () => {
    deleteMock.mockResolvedValueOnce({
      ok: false,
      message: "Couldn't delete that item.",
      fieldErrors: {},
    });
    render(<PortfolioCard item={item()} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Delete Summer lookbook" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /delete item/i }));

    expect(
      await screen.findByText("Couldn't delete that item."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Delete portfolio item" }),
    ).toBeInTheDocument();
  });
});

describe("AddPortfolioDialog", () => {
  it("still adds a new item without an itemId", async () => {
    render(<AddPortfolioDialog open onClose={vi.fn()} />);

    expect(
      screen.getByRole("heading", { name: "Add portfolio item" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "New piece" },
    });
    fireEvent.change(screen.getByLabelText("Media URL"), {
      target: { value: "https://example.com/new.jpg" },
    });
    submitDialog(/add item/i);

    await waitFor(() => expect(addMock).toHaveBeenCalledTimes(1));
    const payload = addMock.mock.calls[0][1];
    expect(payload.get("itemId")).toBeNull();
    expect(payload.get("title")).toBe("New piece");
    expect(updateMock).not.toHaveBeenCalled();
  });
});
