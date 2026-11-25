import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasPro } from "../../src/lib/billing";
const mocks = vi.hoisted(() => ({
  db: vi.fn(),
  list: vi.fn(),
  alert: vi.fn(),
  update: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/server/stripe", () => ({
  proPriceIds: () => ["price_month", "price_year"],
  stripeClient: () => ({ subscriptions: { list: mocks.list } }),
}));
vi.mock("@/server/billing-account", () => ({
  billingAccountFor: async () => ({
    userId: "teacher",
    customerId: "cus_owned",
  }),
  withBillingLock: async (
    _user: string,
    action: (account: unknown) => unknown,
  ) => action({ userId: "teacher", customerId: "cus_owned" }),
}));
import { reconcileTeacherBilling } from "../../src/server/billing-sync";
let stored: Record<string, unknown>;
function subscription(
  id = "sub_current",
  price = "price_month",
  status = "active",
  created = 100,
) {
  return {
    id,
    status,
    created,
    items: { data: [{ price: { id: price }, current_period_end: 2000000000 }] },
  };
}
beforeEach(() => {
  stored = {};
  vi.clearAllMocks();
  mocks.alert.mockResolvedValue(null);
  mocks.list.mockResolvedValue({ data: [subscription()], has_more: false });
  mocks.update.mockImplementation(async (_filter, update) => {
    stored = { ...stored, ...update.$set };
  });
  mocks.db.mockResolvedValue({
    collection: (name: string) =>
      name === "subscriptions"
        ? { updateOne: mocks.update }
        : name === "billingAlerts"
          ? { findOne: mocks.alert }
          : { updateOne: async () => {} },
  });
});
afterEach(() => vi.restoreAllMocks());
describe("canonical recording entitlement reconciliation", () => {
  it("reads subscriptions for the stored customer and accepts monthly or annual", async () => {
    mocks.list.mockResolvedValue({
      data: [subscription("sub_annual", "price_year")],
      has_more: false,
    });
    await reconcileTeacherBilling("teacher");
    expect(mocks.list).toHaveBeenCalledWith({
      customer: "cus_owned",
      status: "all",
      limit: 100,
    });
    expect(stored).toMatchObject({
      userId: "teacher",
      customerId: "cus_owned",
      priceId: "price_year",
      status: "active",
    });
    expect(
      hasPro(stored as unknown as Parameters<typeof hasPro>[0], [
        "price_month",
        "price_year",
      ]),
    ).toBe(true);
  });
  it("does not let an old canceled subscription revoke a current active one", async () => {
    mocks.list.mockResolvedValue({
      data: [
        subscription("sub_old", "price_month", "canceled", 300),
        subscription("sub_new", "price_year", "active", 200),
      ],
      has_more: false,
    });
    await reconcileTeacherBilling("teacher");
    expect(stored.subscriptionId).toBe("sub_new");
  });
  it("revokes access using current provider state even when an old active event is replayed", async () => {
    await reconcileTeacherBilling("teacher");
    mocks.list.mockResolvedValue({
      data: [subscription("sub_current", "price_month", "canceled")],
      has_more: false,
    });
    await reconcileTeacherBilling("teacher");
    expect(stored.status).toBe("canceled");
  });
  it("rejects other products and never grants trial or delinquent subscriptions", async () => {
    mocks.list.mockResolvedValue({
      data: [subscription("sub_wrong", "price_other")],
      has_more: false,
    });
    await reconcileTeacherBilling("teacher");
    expect(stored.status).toBe("free");
    for (const status of ["trialing", "past_due", "unpaid"]) {
      mocks.list.mockResolvedValue({
        data: [subscription("sub_current", "price_month", status)],
        has_more: false,
      });
      await reconcileTeacherBilling("teacher");
      expect(
        hasPro(stored as unknown as Parameters<typeof hasPro>[0], [
          "price_month",
          "price_year",
        ]),
      ).toBe(false);
    }
  });
  it("keeps an unresolved invoice risk hold across refreshes", async () => {
    mocks.alert.mockResolvedValue({ status: "needs_review" });
    await reconcileTeacherBilling("teacher");
    expect(stored.riskHold).toBe(true);
    expect(
      hasPro(stored as unknown as Parameters<typeof hasPro>[0], [
        "price_month",
        "price_year",
      ]),
    ).toBe(false);
  });
  it("fails for an unbounded provider result instead of choosing from a partial set", async () => {
    mocks.list.mockResolvedValue({ data: [subscription()], has_more: true });
    await expect(reconcileTeacherBilling("teacher")).rejects.toThrow(
      /operator review/,
    );
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
