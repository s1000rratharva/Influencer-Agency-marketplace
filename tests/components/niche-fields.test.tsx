import { beforeAll, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";

import { StepFields } from "@/app/creator/onboarding/step-fields";
import { Form } from "@/components/ui/form";
import type { OnboardingValues } from "@/lib/validations/onboarding";

beforeAll(() => {
  // Radix Select primitives call these DOM APIs, which jsdom lacks.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};

  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver =
    ResizeObserverMock as unknown as typeof ResizeObserver;
});

function NicheStep() {
  const form = useForm<OnboardingValues>({
    defaultValues: {
      niches: [],
      primaryNiche: "" as OnboardingValues["primaryNiche"],
      customNiche: "",
    },
  });
  return (
    <Form {...form}>
      <form>
        <StepFields step={6} form={form} />
      </form>
    </Form>
  );
}

function openPrimarySelect() {
  const trigger = screen.getByRole("combobox", { name: "Primary niche" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return trigger;
}

describe("onboarding niche step", () => {
  it("asks for a custom niche only after Other is picked", () => {
    render(<NicheStep />);

    expect(
      screen.queryByRole("textbox", { name: "Your niche" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Other" }));

    const input = screen.getByRole("textbox", { name: "Your niche" });
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute("maxlength", "80");
  });

  it("shows the custom label in the primary niche dropdown", () => {
    render(<NicheStep />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Other" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Your niche" }), {
      target: { value: "Pet care" },
    });

    openPrimarySelect();

    expect(screen.getByRole("option", { name: "Pet care" })).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "Other" }),
    ).not.toBeInTheDocument();
  });
});
