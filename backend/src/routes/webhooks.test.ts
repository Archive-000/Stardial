import express, { type Request } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../middleware/error.js";

vi.mock("../services/webhooks.service.js", () => ({
  extractWebhookDeliveryId: vi.fn(),
  getWebhookSigningSecret: vi.fn(),
  normalizeProvider: vi.fn((provider: string) => provider.trim().toLowerCase()),
  processWebhookDelivery: vi.fn(),
  verifyWebhookSignature: vi.fn(),
}));

import {
  extractWebhookDeliveryId,
  getWebhookSigningSecret,
  processWebhookDelivery,
  verifyWebhookSignature,
} from "../services/webhooks.service.js";
import { webhooksRouter } from "./webhooks.js";

const app = express();
app.use(
  express.json({
    verify: (req, _res, body) => {
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(body);
    },
  })
);
app.use("/webhooks", webhooksRouter);
app.use(errorHandler);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(extractWebhookDeliveryId).mockReturnValue("delivery-1");
  vi.mocked(getWebhookSigningSecret).mockReturnValue("test-webhook-secret");
  vi.mocked(processWebhookDelivery).mockResolvedValue({
    outcome: "processed",
    claim: {
      claimed: true,
      deliveryId: "delivery-1",
      claimToken: "claim-token",
      status: "processing",
      attempts: 1,
    },
  });
  vi.mocked(verifyWebhookSignature).mockReturnValue(true);
});

describe("webhook route authentication", () => {
  it("verifies the raw body before processing a valid delivery", async () => {
    const rawBody = '{"event":"payment"}';

    await request(app)
      .post("/webhooks/provider")
      .set("x-webhook-signature", "signature")
      .set("x-webhook-id", "delivery-1")
      .set("Content-Type", "application/json")
      .send(rawBody)
      .expect(200, { received: true, duplicate: false });

    expect(verifyWebhookSignature).toHaveBeenCalledWith(
      Buffer.from(rawBody),
      "signature",
      "test-webhook-secret"
    );
    expect(processWebhookDelivery).toHaveBeenCalledOnce();
  });

  it.each([
    ["invalid", "invalid-signature"],
    ["missing", undefined],
  ])("does not process a delivery with a %s signature", async (_label, signature) => {
    vi.mocked(verifyWebhookSignature).mockReturnValue(false);

    const req = request(app).post("/webhooks/provider").set("Content-Type", "application/json");
    if (signature) req.set("x-webhook-signature", signature);
    await req.send({ event: "payment" }).expect(401);

    expect(processWebhookDelivery).not.toHaveBeenCalled();
    expect(extractWebhookDeliveryId).not.toHaveBeenCalled();
  });
});

describe("webhook delivery processing (API-034 / API-035)", () => {
  it("returns 401 for an invalid claim/signature token and does not process (API-034)", async () => {
    vi.mocked(verifyWebhookSignature).mockReturnValue(false);

    await request(app)
      .post("/webhooks/provider")
      .set("x-webhook-signature", "not-a-valid-claim-token")
      .set("x-webhook-id", "delivery-claim-1")
      .set("Content-Type", "application/json")
      .send({ event: "payment" })
      .expect(401);

    // Invalid token must not be treated as a retryable processing failure:
    // the handler rejects before claiming or processing the delivery.
    expect(processWebhookDelivery).not.toHaveBeenCalled();
    expect(extractWebhookDeliveryId).not.toHaveBeenCalled();
  });

  it("acknowledges duplicate delivery IDs idempotently (API-035)", async () => {
    const rawBody = '{"event":"payment","id":"dup-1"}';

    vi.mocked(processWebhookDelivery)
      .mockResolvedValueOnce({
        outcome: "processed",
        claim: {
          claimed: true,
          deliveryId: "delivery-dup",
          claimToken: "token-1",
          status: "processing",
          attempts: 1,
        },
      })
      .mockResolvedValueOnce({
        outcome: "duplicate",
        claim: {
          claimed: false,
          deliveryId: "delivery-dup",
          claimToken: null,
          status: "completed",
          attempts: 1,
        },
      });

    await request(app)
      .post("/webhooks/provider")
      .set("x-webhook-signature", "signature")
      .set("x-webhook-id", "delivery-dup")
      .set("Content-Type", "application/json")
      .send(rawBody)
      .expect(200, { received: true, duplicate: false });

    await request(app)
      .post("/webhooks/provider")
      .set("x-webhook-signature", "signature")
      .set("x-webhook-id", "delivery-dup")
      .set("Content-Type", "application/json")
      .send(rawBody)
      .expect(200, { received: true, duplicate: true });

    expect(processWebhookDelivery).toHaveBeenCalledTimes(2);
    // Both calls used the same delivery id — second is acknowledged as duplicate.
    expect(vi.mocked(processWebhookDelivery).mock.calls[1][1]).toBe("delivery-dup");
  });
});

