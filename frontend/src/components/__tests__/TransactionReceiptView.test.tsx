/* @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  TransactionReceiptView,
  type TransactionReceipt,
} from "../TransactionReceiptView";

const HASH = "a".repeat(64);

const receipt = (
  overrides: Partial<TransactionReceipt> = {},
): TransactionReceipt => ({
  hash: HASH,
  lifecycle: "success",
  action: "deposit",
  projectId: "P123",
  amount: "100",
  ...overrides,
});

const renderReceipt = (
  overrides: Partial<TransactionReceipt> = {},
  network: string | null = "testnet",
) =>
  render(
    <TransactionReceiptView
      receipt={receipt(overrides)}
      network={network}
      enableRealtime={false}
    />,
  );

describe("TransactionReceiptView explorer link", () => {
  it("links to the right explorer for a supported network", () => {
    renderReceipt({}, "mainnet");

    const link = screen.getByRole("link", { name: /verify on/i });
    expect(link).toHaveAttribute(
      "href",
      expect.stringContaining("stellar.expert/explorer/public/tx/"),
    );
    expect(screen.queryByTestId("explorer-link-unavailable")).toBeNull();
  });

  it("renders an explicit fallback, not a broken anchor, on an unsupported network", () => {
    renderReceipt({}, "futurenet");

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByTestId("explorer-link-unavailable")).toHaveTextContent(
      /available/i,
    );
  });

  it("renders the fallback when the network is unknown (null)", () => {
    renderReceipt({}, null);

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByTestId("explorer-link-unavailable")).toBeInTheDocument();
  });

  it("renders the fallback for a failed receipt whose network cannot be linked", () => {
    renderReceipt({ lifecycle: "failed" }, "futurenet");

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByTestId("explorer-link-unavailable")).toBeInTheDocument();
  });

  it("still links a failed receipt when the network is supported", () => {
    renderReceipt({ lifecycle: "failed" }, "testnet");

    expect(
      screen.getByRole("link", { name: /inspect on/i }),
    ).toHaveAttribute("href", expect.stringContaining("/testnet/tx/"));
  });

  it("uses an explicitly supplied explorerUrl and label verbatim", () => {
    const url = "https://example.test/tx/" + HASH;
    render(
      <TransactionReceiptView
        receipt={receipt()}
        network="futurenet"
        explorerUrl={url}
        explorerLabel="Example Explorer"
        enableRealtime={false}
      />,
    );

    expect(
      screen.getByRole("link", { name: /verify on example explorer/i }),
    ).toHaveAttribute("href", url);
  });

  it("falls back when a url is supplied without a resolvable network label", () => {
    render(
      <TransactionReceiptView
        receipt={receipt()}
        network="futurenet"
        explorerUrl={`https://stellar.expert/explorer/testnet/tx/${HASH}`}
        enableRealtime={false}
      />,
    );

    // A link whose label cannot be resolved would read "Verify on " — the
    // fallback is the honest rendering.
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByTestId("explorer-link-unavailable")).toBeInTheDocument();
  });
});

describe("TransactionReceiptView success state", () => {
  it("shows the confirmed title, the summary and the transaction hash", () => {
    renderReceipt({ lifecycle: "success", action: "deposit" });

    expect(
      screen.getByRole("heading", { name: "Deposit Successful" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Deposited 100 tokens to P123."),
    ).toBeInTheDocument();
    expect(screen.getByText(`Tx: ${HASH}`)).toBeInTheDocument();
  });

  it("links the confirmed transaction to the explorer in a new tab", () => {
    renderReceipt({ lifecycle: "success" }, "testnet");

    const link = screen.getByRole("link", { name: /verify on/i });
    expect(link).toHaveAttribute(
      "href",
      expect.stringContaining(`/testnet/tx/${HASH}`),
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("shows no failure reason, retry control or spinner once confirmed", () => {
    renderReceipt({
      lifecycle: "success",
      failureReason: "stale reason that must not render",
    });

    expect(screen.queryByText(/stale reason/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    expect(screen.queryByLabelText("Transaction confirming")).toBeNull();
    expect(screen.queryByRole("link", { name: /inspect on/i })).toBeNull();
  });

  it.each([
    ["create", "Project Created Successfully"],
    ["deposit", "Deposit Successful"],
    ["distribute", "Distribution Successful"],
    ["lock", "Project Locked Permanently"],
  ] as const)("uses the %s success title", (action, title) => {
    renderReceipt({ lifecycle: "success", action, round: 2 });

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  });
});

describe("TransactionReceiptView failure state", () => {
  it("shows the failed title, summary and the failure reason", () => {
    renderReceipt({
      lifecycle: "failed",
      action: "deposit",
      failureReason: "Insufficient balance for deposit",
    });

    expect(
      screen.getByRole("heading", { name: "Deposit Failed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The deposit transaction failed."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Insufficient balance for deposit"),
    ).toBeInTheDocument();
  });

  it("omits the failure reason paragraph when none is provided", () => {
    renderReceipt({ lifecycle: "failed", action: "lock" });

    expect(
      screen.getByRole("heading", { name: "Lock Failed" }),
    ).toBeInTheDocument();
    expect(screen.getByText("The lock transaction failed.")).toBeInTheDocument();
    expect(screen.queryByText(/insufficient/i)).toBeNull();
  });

  it("offers an Inspect link rather than a Verify link, and no timeout retry", () => {
    renderReceipt({ lifecycle: "failed" }, "testnet");

    expect(
      screen.getByRole("link", { name: /inspect on/i }),
    ).toHaveAttribute("href", expect.stringContaining(`/testnet/tx/${HASH}`));
    expect(screen.queryByRole("link", { name: /verify on/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
  });

  it.each([
    ["create", "Project Creation Failed"],
    ["deposit", "Deposit Failed"],
    ["distribute", "Distribution Failed"],
    ["lock", "Lock Failed"],
  ] as const)("uses the %s failure title", (action, title) => {
    renderReceipt({ lifecycle: "failed", action });

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  });
});

