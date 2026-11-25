import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
const mocks = vi.hoisted(() => ({
  teacher: vi.fn(),
  reconcile: vi.fn(),
  risk: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/billing-sync", () => ({
  teacherForCustomer: mocks.teacher,
  reconcileTeacherBilling: mocks.reconcile,
  recordBillingRisk: mocks.risk,
  stripeId: (value: string | { id: string } | null) =>
    typeof value === "string" ? value : value?.id,
}));
import { handleBillingWebhook } from "../../src/server/api/billing-webhook";
const key = ["sk", "test", "webhook_fixture"].join("_");
const secret = "unit-only-webhook-signing-secret";
const stripe = new Stripe(key);
function event(type = "customer.subscription.updated") {
  return {
    id: "evt_fixture",
    object: "event",
    type,
    created: 100,
    data: {
      object: {
        id: "sub_fixture",
        customer: "cus_owned",
        metadata: { invigiloUserId: "untrusted_metadata" },
        status: "active",
      },
    },
  };
}
function request(value = event(), tamper = false) {
  const payload = JSON.stringify(value);
  return new Request("http://localhost/api/billing/webhook", {
    method: "POST",
    headers: {
      "stripe-signature": stripe.webhooks.generateTestHeaderString({
        payload,
        secret,
      }),
    },
    body: payload + (tamper ? " " : ""),
  });
}
beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", key);
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  vi.clearAllMocks();
  mocks.teacher.mockResolvedValue({ id: "owned_teacher" });
  mocks.reconcile.mockResolvedValue(undefined);
  mocks.risk.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe("signed recording subscription webhook", () => {
  it("fails closed without configuration and identifies the response", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    const response = await handleBillingWebhook(request());
    expect(response.status).toBe(503);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(mocks.teacher).not.toHaveBeenCalled();
  });
  it("rejects modified signed bytes before reaching persistence", async () => {
    expect((await handleBillingWebhook(request(event(), true))).status).toBe(
      400,
    );
    expect(mocks.teacher).not.toHaveBeenCalled();
  });
  it("uses the bound customer owner, ignoring an event's user metadata", async () => {
    expect((await handleBillingWebhook(request())).status).toBe(200);
    expect(mocks.teacher).toHaveBeenCalledWith("cus_owned");
    expect(mocks.reconcile).toHaveBeenCalledWith("owned_teacher");
  });
  it("does not provision an unbound Stripe customer", async () => {
    mocks.teacher.mockResolvedValue(null);
    expect((await handleBillingWebhook(request())).status).toBe(200);
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });
  it.each([
    "invoice.paid",
    "invoice.payment_failed",
    "customer.subscription.deleted",
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
  ])("reconciles current Stripe state for %s", async (type) => {
    expect((await handleBillingWebhook(request(event(type)))).status).toBe(200);
    expect(mocks.reconcile).toHaveBeenCalledWith("owned_teacher");
  });
  it("handles duplicate delivery through repeatable current-state reconciliation", async () => {
    await handleBillingWebhook(request());
    await handleBillingWebhook(request());
    expect(mocks.reconcile).toHaveBeenCalledTimes(2);
  });
  it.each([
    "charge.refunded",
    "charge.dispute.created",
    "radar.early_fraud_warning.created",
  ])("routes %s through invoice payment ownership", async (type) => {
    await handleBillingWebhook(request(event(type)));
    expect(mocks.risk).toHaveBeenCalledOnce();
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });
  it("asks Stripe to retry provider or database failures", async () => {
    mocks.reconcile.mockRejectedValueOnce(new Error("provider unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleBillingWebhook(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: "Webhook processing failed; Stripe should retry.",
    });
  });
});
