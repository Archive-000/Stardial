import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { ApiClient, ApiError } from "../lib/api";
import { withRetry } from "../lib/retry";

describe("withRetry", () => {
  it("resolves on first attempt", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    const result = await withRetry(fn, 3, 0);
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries on failure and eventually resolves", async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error("fail"))
      .mockResolvedValue("ok");
    const result = await withRetry(fn, 3, 0);
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("throws after max attempts", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("always fails"));
    await expect(withRetry(fn, 3, 0)).rejects.toThrow("always fails");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  describe("shouldRetry predicate", () => {
    it("stops immediately when predicate returns false", async () => {
      const fn = vi.fn().mockRejectedValue(new Error("no retry"));
      const shouldRetry = vi.fn().mockReturnValue(false);

      await expect(withRetry(fn, 3, 0, shouldRetry)).rejects.toThrow("no retry");
      // Called once, predicate said no — no further attempts
      expect(fn).toHaveBeenCalledTimes(1);
      expect(shouldRetry).toHaveBeenCalledTimes(1);
    });

    it("retries when predicate returns true", async () => {
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error("transient"))
        .mockResolvedValue("recovered");
      const shouldRetry = vi.fn().mockReturnValue(true);

      const result = await withRetry(fn, 3, 0, shouldRetry);
      expect(result).toBe("recovered");
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it("passes the thrown error to the predicate", async () => {
      const err = new Error("specific error");
      const fn = vi.fn().mockRejectedValue(err);
      const shouldRetry = vi.fn().mockReturnValue(false);

      await expect(withRetry(fn, 3, 0, shouldRetry)).rejects.toThrow("specific error");
      expect(shouldRetry).toHaveBeenCalledWith(err);
    });

    it("behaves as before (always retries) when no predicate is provided", async () => {
      const fn = vi.fn().mockRejectedValue(new Error("always fails"));
      await expect(withRetry(fn, 3, 0)).rejects.toThrow("always fails");
      expect(fn).toHaveBeenCalledTimes(3);
    });
  });
});

describe("ApiClient timeout mapping", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const timeoutResponse = () =>
    ({
      ok: false,
      status: 504,
      json: async () => ({
        error: "REQUEST_TIMEOUT",
        message: "Upstream request timed out",
      }),
    }) as Response;

  it("maps a 504 timeout response to a retryable ApiError and retries it", async () => {
    vi.mocked(fetch).mockResolvedValue(timeoutResponse());

    const pending = new ApiClient("https://api.test")
      .getProjectHistory("p1")
      .catch((e: unknown) => e);
    // Backoff between attempts is 500ms then 1000ms.
    await vi.advanceTimersByTimeAsync(5_000);
    const error = await pending;

    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(504);
    expect(apiError.code).toBe("REQUEST_TIMEOUT");
    expect(apiError.message).toBe("Upstream request timed out");
    expect(apiError.isServerError).toBe(true);
    expect(apiError.isClientError).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("resolves when a retry after a 504 gets a good response", async () => {
    const body = { items: [], nextCursor: null };
    vi.mocked(fetch)
      .mockResolvedValueOnce(timeoutResponse())
      .mockResolvedValue({ ok: true, status: 200, json: async () => body } as Response);

    const pending = new ApiClient("https://api.test").getProjectHistory("p1");
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(pending).resolves.toEqual(body);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reports a client-side timeout as a timed-out error and does not retry it", async () => {
    vi.mocked(fetch).mockImplementation(() => new Promise<Response>(() => {}));

    const pending = new ApiClient("https://api.test", 50)
      .getProjectHistory("p1")
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(100);
    const error = await pending;

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).message).toBe(
      "Request timed out after 50ms: /splits/p1/history",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
