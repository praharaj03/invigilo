import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { hasPro } from "../../src/lib/billing";

const mocks = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: mocks.db }));
import { handleBillingWebhook } from "../../src/server/api/billing-webhook";

type Row = Record<string, unknown>;
const key = ["sk", "test", "webhook_fixture"].join("_");
const secret = "unit-only-webhook-signing-secret";
const stripe = new Stripe(key);
let stored: Row | undefined;
let teacher: boolean;
let beforeWrite: (() => void) | undefined;

// Small in-memory database boundary: apply the handler's atomic predicates
// against the row at write time, including simulated concurrent deliveries.
function matches(row: Row, filter: Row): boolean {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "$and")
      return (value as Row[]).every((part) => matches(row, part));
    if (key === "$or")
      return (value as Row[]).some((part) => matches(row, part));
    if (value && typeof value === "object") {
      const operator = value as Row;
      if ("$exists" in operator)
        return (row[key] !== undefined) === operator.$exists;
      if ("$lte" in operator) return Number(row[key]) <= Number(operator.$lte);
      if ("$ne" in operator) return row[key] !== operator.$ne;
    }
    return row[key] === value;
  });
}

function event(
  status = "active",
  created = 100,
  subscriptionId = "sub_current",
) {
  return {
    id: `evt_${subscriptionId}_${created}_${status}`,
    object: "event",
    type:
      status === "canceled"
        ? "customer.subscription.deleted"
        : "customer.subscription.updated",
    created,
    data: {
      object: {
        id: subscriptionId,
        customer: "cus_fixture",
        metadata: { invigiloUserId: "teacher_fixture" },
        status,
        items: {
          data: [
            {
              price: { id: "price_fixture" },
              current_period_end: 2_000_000_000,
            },
          ],
        },
      },
    },
  };
}
function request(value = event(), tamper = false) {
  const payload = JSON.stringify(value);
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  });
  return new Request("http://localhost/api/billing/webhook", {
    method: "POST",
    headers: { "stripe-signature": signature },
    body: payload + (tamper ? " " : ""),
  });
}

beforeEach(() => {
  stored = undefined;
  teacher = true;
  beforeWrite = undefined;
  vi.stubEnv("STRIPE_SECRET_KEY", key);
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_fixture");
  mocks.db.mockReset().mockResolvedValue({
    collection: (name: string) =>
      name === "profiles"
        ? {
            findOne: async () =>
              teacher ? { id: "teacher_fixture", role: "teacher" } : null,
          }
        : {
            findOne: async () => (stored ? { ...stored } : null),
            updateOne: async (
              filter: Row,
              update: { $set: Row },
              options: { upsert: boolean },
            ) => {
              beforeWrite?.();
              beforeWrite = undefined;
              if (stored ? matches(stored, filter) : options.upsert) {
                stored = { ...stored, ...update.$set };
                return { matchedCount: 1 };
              }
              return { matchedCount: 0 };
            },
          },
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("signed subscription webhook", () => {
  it("fails closed without configuration and identifies the response", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    const response = await handleBillingWebhook(request());
    expect(response.status).toBe(503);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("rejects modified signed bytes before reaching persistence", async () => {
    expect((await handleBillingWebhook(request(event(), true))).status).toBe(
      400,
    );
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("persists an eligible subscription and tolerates duplicate delivery", async () => {
    expect((await handleBillingWebhook(request())).status).toBe(200);
    const first = { ...stored };
    expect((await handleBillingWebhook(request())).status).toBe(200);
    expect(stored).toMatchObject({
      subscriptionId: first.subscriptionId,
      status: "active",
      stripeEventCreated: 100,
    });
    expect(
      hasPro(
        stored as unknown as Parameters<typeof hasPro>[0],
        "price_fixture",
      ),
    ).toBe(true);
  });
  it("ignores an older cancellation but revokes a newer delinquent subscription", async () => {
    await handleBillingWebhook(request(event("active", 200)));
    await handleBillingWebhook(request(event("canceled", 100)));
    expect(stored?.status).toBe("active");
    await handleBillingWebhook(request(event("past_due", 300)));
    expect(stored?.status).toBe("past_due");
    expect(
      hasPro(
        stored as unknown as Parameters<typeof hasPro>[0],
        "price_fixture",
      ),
    ).toBe(false);
  });
  it("does not revoke a new purchase for a different subscription's cancellation", async () => {
    await handleBillingWebhook(request(event("active", 200, "sub_new")));
    await handleBillingWebhook(request(event("canceled", 300, "sub_old")));
    expect(stored?.subscriptionId).toBe("sub_new");
    expect(stored?.status).toBe("active");
  });
  it("protects a concurrent purchase between the cancellation read and write", async () => {
    await handleBillingWebhook(request(event("active", 100, "sub_old")));
    beforeWrite = () => {
      stored = {
        ...stored,
        subscriptionId: "sub_new",
        stripeEventCreated: 200,
        status: "active",
      };
    };
    await handleBillingWebhook(request(event("canceled", 300, "sub_old")));
    expect(stored?.subscriptionId).toBe("sub_new");
    expect(stored?.status).toBe("active");
  });
  it("never grants a subscription to a missing or non-teacher profile", async () => {
    teacher = false;
    expect((await handleBillingWebhook(request())).status).toBe(200);
    expect(stored).toBeUndefined();
  });
  it("asks Stripe to retry a database failure", async () => {
    mocks.db.mockRejectedValueOnce(new Error("database unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleBillingWebhook(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: "Webhook processing failed; Stripe should retry.",
    });
  });
});
