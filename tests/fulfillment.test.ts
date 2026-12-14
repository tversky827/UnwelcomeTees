import { describe, expect, it } from "vitest";
import { deriveOrderStatus, nextFulfillmentStatus, retryDelaySeconds } from "@/lib/orders/fulfillment";

describe("fulfillment state machine", () => {
  it("never moves backwards on out-of-order webhooks", () => {
    expect(nextFulfillmentStatus("shipped", "in_production")).toBe("shipped");
    expect(nextFulfillmentStatus("submitted", "shipped")).toBe("shipped");
    expect(nextFulfillmentStatus("delivered", "shipped")).toBe("delivered");
  });
  it("always applies hold and cancel", () => {
    expect(nextFulfillmentStatus("in_production", "on_hold")).toBe("on_hold");
    expect(nextFulfillmentStatus("awaiting_approval", "cancelled")).toBe("cancelled");
    expect(nextFulfillmentStatus("on_hold", "in_production")).toBe("in_production");
  });
  it("derives order status without overriding refunds", () => {
    expect(deriveOrderStatus("paid", "submitted")).toBe("fulfilling");
    expect(deriveOrderStatus("fulfilling", "shipped")).toBe("shipped");
    expect(deriveOrderStatus("refunded", "shipped")).toBe("refunded");
  });
  it("backs off exponentially and caps", () => {
    expect(retryDelaySeconds(1)).toBe(60);
    expect(retryDelaySeconds(3)).toBe(900);
    expect(retryDelaySeconds(50)).toBe(43200);
  });
});
