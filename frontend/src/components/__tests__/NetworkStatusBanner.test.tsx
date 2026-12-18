/* @vitest-environment jsdom */

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AsyncStateView } from "../NetworkStatusBanner";

afterEach(() => {
  vi.useRealTimers();
});

describe("AsyncStateView stale indicator", () => {
  it("shows the stale indicator only after the configured threshold", () => {
    vi.useFakeTimers();
    render(
      <AsyncStateView
        isLoading={true}
        isStale={true}
        error={null}
        data={["previous result"]}
        staleDelayMs={500}
      >
        {(items) => <p>{items.join(", ")}</p>}
      </AsyncStateView>,
    );

    expect(screen.getByText("previous result")).toBeInTheDocument();
    expect(screen.queryByText("Refreshing…")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(screen.queryByText("Refreshing…")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText("Refreshing…")).toBeInTheDocument();
  });

  it("cancels the pending stale indicator when the refresh finishes early", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <AsyncStateView
        isLoading={true}
        isStale={true}
        error={null}
        data={["previous result"]}
        staleDelayMs={500}
      >
        {(items) => <p>{items.join(", ")}</p>}
      </AsyncStateView>,
    );

    act(() => {
      vi.advanceTimersByTime(250);
    });
    rerender(
      <AsyncStateView
        isLoading={false}
        isStale={false}
        error={null}
        data={["updated result"]}
        staleDelayMs={500}
      >
        {(items) => <p>{items.join(", ")}</p>}
      </AsyncStateView>,
    );

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByText("Refreshing…")).not.toBeInTheDocument();
    expect(screen.getByText("updated result")).toBeInTheDocument();
  });
});
