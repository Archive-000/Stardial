import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import { ApiClient, ApiError, getProjectHistory } from "../lib/api";

describe("Frontend API Pagination", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("getProjectHistory correctly handles paginated response envelope", async () => {
    const mockResponse = {
      items: [{ id: "1", type: "round", amount: "100" }],
      nextCursor: "cursor-123"
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => mockResponse
    } as Response);

    const result = await getProjectHistory("project-id");

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/splits/project-id/history"),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(result).toEqual(mockResponse);
    expect(result).toHaveProperty("items");
    expect(result).toHaveProperty("nextCursor");
  });

  it("getProjectHistory appends cursor to URL when provided", async () => {
    const mockResponse = { items: [], nextCursor: null };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => mockResponse
    } as Response);

    await getProjectHistory("project-id", "my-cursor");

    const calledUrl = mockFetch.mock.calls[0][0];
    const url = new URL(calledUrl);
    expect(url.searchParams.get("cursor")).toBe("my-cursor");
  });

  it("fails if response is an array (regression test for old assumption)", async () => {
    const mockResponse = [{ id: "1" }]; // Old format: just an array

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => mockResponse
    } as Response);

    const result = await getProjectHistory("project-id");

    expect(result.items).toBeUndefined();
  });
});

describe("API client malformed JSON handling", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A response whose body is not JSON (for example an HTML error page from a proxy). */
  const unparseable = (status: number) =>
    ({
      ok: false,
      status,
      json: async () => {
        throw new SyntaxError("Unexpected token < in JSON at position 0");
      },
    }) as unknown as Response;

  it("turns an unparseable error body into a stable ApiError without leaking parser text", async () => {
    vi.mocked(fetch).mockResolvedValue(unparseable(404));

    const error = await new ApiClient("https://api.test")
      .getProjectHistory("p1")
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(404);
    expect(apiError.isNotFound).toBe(true);
    expect(apiError.code).toBeUndefined();
    expect(apiError.message).toBe("Failed to fetch project history (status 404)");
    expect(apiError.message).not.toMatch(/json|unexpected token/i);
    // A 4xx is not retried.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retries a 5xx with an unparseable body, then reports the same stable error", async () => {
    vi.useFakeTimers();
    vi.mocked(fetch).mockResolvedValue(unparseable(502));

    const pending = new ApiClient("https://api.test")
      .getProjectHistory("p1")
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5_000);
    const error = await pending;

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(502);
    expect((error as ApiError).message).toBe("Failed to fetch project history (status 502)");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("recovers when a retry after an unparseable 502 returns valid JSON", async () => {
    vi.useFakeTimers();
    const body = { items: [], nextCursor: null };
    vi.mocked(fetch)
      .mockResolvedValueOnce(unparseable(502))
      .mockResolvedValue({ ok: true, status: 200, json: async () => body } as Response);

    const pending = new ApiClient("https://api.test").getProjectHistory("p1");
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(pending).resolves.toEqual(body);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("uses the same fallback wording for each endpoint, naming the failed action", async () => {
    vi.mocked(fetch).mockResolvedValue(unparseable(400));

    const error = await new ApiClient("https://api.test")
      .buildDistributeXdr("p1", "GSOURCE")
      .catch((e: unknown) => e);

    expect((error as ApiError).message).toBe(
      "Failed to build distribution transaction (status 400)",
    );
  });
});
