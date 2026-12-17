/* @vitest-environment jsdom */

import { useRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { useFocusTrap } from "../useFocusTrap";

function TrapHost({
  withFocusables = true,
  open = true,
}: {
  withFocusables?: boolean;
  open?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, open);

  return (
    <div>
      <button type="button">Outside trigger</button>
      <div ref={ref} role="dialog" aria-label="Trap subject">
        {withFocusables ? (
          <>
            <button type="button">First</button>
            <button type="button">Second</button>
            <button type="button">Third</button>
          </>
        ) : (
          <p>No interactive children</p>
        )}
      </div>
    </div>
  );
}

describe("useFocusTrap", () => {
  it("focuses the first focusable element inside the trap when opened", () => {
    render(<TrapHost />);
    expect(screen.getByText("First")).toHaveFocus();
  });

  it("focuses the trap container itself when it has no focusable children", () => {
    render(<TrapHost withFocusables={false} />);
    // No focusable children — the trap container itself receives focus.
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(dialog).toHaveFocus();
  });

  it("wraps Tab from the last focusable back to the first", async () => {
    const user = userEvent.setup();
    render(<TrapHost />);

    const first = screen.getByText("First");
    const second = screen.getByText("Second");
    const third = screen.getByText("Third");

    expect(first).toHaveFocus();
    await user.tab();
    expect(second).toHaveFocus();
    await user.tab();
    expect(third).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
  });

  it("wraps Shift+Tab from the first focusable back to the last", async () => {
    const user = userEvent.setup();
    render(<TrapHost />);

    expect(screen.getByText("First")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByText("Third")).toHaveFocus();
  });

  it("wraps Tab and Shift+Tab across mixed controls, skipping disabled and tabindex=-1 ones", async () => {
    function MixedTrapHost() {
      const ref = useRef<HTMLDivElement>(null);
      useFocusTrap(ref, true);
      return (
        <div>
          <button type="button">Outside trigger</button>
          <div ref={ref} role="dialog" aria-label="Mixed trap">
            <a href="/docs">Docs link</a>
            <button type="button" disabled>
              Disabled action
            </button>
            <button type="button" tabIndex={-1}>
              Skipped by tabindex
            </button>
            <input aria-label="Amount" />
            <button type="button">Confirm</button>
          </div>
        </div>
      );
    }

    const user = userEvent.setup();
    render(<MixedTrapHost />);

    const first = screen.getByText("Docs link");
    const middle = screen.getByLabelText("Amount");
    const last = screen.getByText("Confirm");

    expect(first).toHaveFocus();
    await user.tab();
    expect(middle).toHaveFocus();
    await user.tab();
    expect(last).toHaveFocus();
    // Tab from the last control wraps to the first, never escaping to the page.
    await user.tab();
    expect(first).toHaveFocus();
    // Shift+Tab from the first control wraps to the last.
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    expect(screen.getByText("Outside trigger")).not.toHaveFocus();
  });

  it("keeps focus on the only focusable control when Tab or Shift+Tab is pressed", async () => {
    function SingleTrapHost() {
      const ref = useRef<HTMLDivElement>(null);
      useFocusTrap(ref, true);
      return (
        <div>
          <button type="button">Outside trigger</button>
          <div ref={ref} role="dialog" aria-label="Single trap">
            <button type="button">Only</button>
          </div>
        </div>
      );
    }

    const user = userEvent.setup();
    render(<SingleTrapHost />);

    const only = screen.getByText("Only");
    expect(only).toHaveFocus();
    await user.tab();
    expect(only).toHaveFocus();
    await user.tab({ shift: true });
    expect(only).toHaveFocus();
  });

  it("does not trap focus when the open flag is false", async () => {
    function ClosedHost() {
      const ref = useRef<HTMLDivElement>(null);
      useFocusTrap(ref, false);
      return (
        <div>
          <button type="button">Outside trigger</button>
          <div ref={ref} role="dialog" aria-label="Closed dialog">
            <button type="button">Inside First</button>
            <button type="button">Inside Second</button>
          </div>
        </div>
      );
    }

    render(<ClosedHost />);
    // When `open` is false the trap's effect short-circuits, so focus is
    // neither pulled into the dialog nor redirected back. The trigger that
    // mounted first remains unfocused.
    expect(screen.getByText("Outside trigger")).not.toHaveFocus();
    expect(screen.getByText("Inside First")).not.toHaveFocus();
    expect(screen.getByText("Inside Second")).not.toHaveFocus();
  });

  it("traps focus once the open flag becomes true (post-mount transition)", async () => {
    function ToggleableHost() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          {open && (
            <div role="dialog" aria-label="Trap subject">
              <InnerTrap />
            </div>
          )}
        </div>
      );
    }
    function InnerTrap() {
      const ref = useRef<HTMLDivElement>(null);
      useFocusTrap(ref, true);
      return (
        <div ref={ref}>
          <button type="button">Trap First</button>
        </div>
      );
    }

    const user = userEvent.setup();
    render(<ToggleableHost />);
    // Trigger the dialog open. After the open transition, the trap's effect
    // pulls focus into the first focusable element of the trap.
    await user.click(screen.getByText("Open"));
    expect(screen.getByText("Trap First")).toHaveFocus();
  });
});
