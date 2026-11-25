import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  customer: vi.fn(),
  updateCustomer: vi.fn(),
  method: vi.fn(),
  createSetup: vi.fn(),
  getSetup: vi.fn(),
  updateSubscription: vi.fn(),
  update: vi.fn(),
  reconcile: vi.fn(),
  ensure: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: async () => ({ collection: () => ({ updateOne: mocks.update }) }),
}));
vi.mock("@/server/stripe", () => ({
  stripePublishableKey: () => "pk_test_fixture",
  billingOrigin: () => "http://localhost:3000",
  proPriceIds: () => ["price_month", "price_year"],
  stripeClient: () => ({
    subscriptions: { list: mocks.list, update: mocks.updateSubscription },
    customers: { retrieve: mocks.customer, update: mocks.updateCustomer },
    paymentMethods: { retrieve: mocks.method },
    setupIntents: { create: mocks.createSetup, retrieve: mocks.getSetup },
  }),
}));
vi.mock("@/server/billing-account", () => ({
  ensureBillingAccount: mocks.ensure,
  withBillingLock: async (
    _userId: string,
    action: (account: unknown) => unknown,
  ) => action(account),
}));
vi.mock("@/server/billing-sync", () => ({
  reconcileTeacherBilling: mocks.reconcile,
  stripeId: (value: string | { id: string } | null) =>
    typeof value === "string" ? value : value?.id,
}));
import { handleBillingManagement } from "../../src/server/billing-management";
import type { BillingAccount } from "../../src/server/billing-account";
const user = {
  id: "teacher",
  role: "teacher" as const,
  name: "Fixture",
  email: "fixture@example.invalid",
};
let account: BillingAccount;
function subscription(id = "sub_owned") {
  return {
    id,
    status: "active",
    cancel_at_period_end: false,
    default_payment_method: "pm_owned",
    items: {
      data: [
        {
          current_period_end: 2000000000,
          price: {
            id: "price_month",
            unit_amount: 1900,
            currency: "usd",
            recurring: { interval: "month" },
          },
        },
      ],
    },
  };
}
function request(action: string, method = "POST", data?: unknown) {
  return new NextRequest("http://localhost/api/billing/" + action, {
    method,
    ...(data
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
}
function run(action: string, data?: unknown, method = "POST") {
  return handleBillingManagement(
    request(action, method, data),
    action,
    user,
    account,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_fixture");
  account = { userId: "teacher", customerId: "cus_owned", lockToken: "lock" };
  mocks.list.mockResolvedValue({ data: [subscription()], has_more: false });
  mocks.customer.mockResolvedValue({
    id: "cus_owned",
    invoice_settings: { default_payment_method: "pm_owned" },
  });
  mocks.method.mockResolvedValue({
    id: "pm_owned",
    customer: "cus_owned",
    type: "card",
    card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030 },
  });
  mocks.createSetup.mockResolvedValue({
    id: "seti_created",
    customer: "cus_owned",
    status: "requires_payment_method",
    client_secret: "seti_created_secret_fixture",
  });
  mocks.getSetup.mockResolvedValue({
    id: "seti_owned",
    customer: "cus_owned",
    status: "succeeded",
    payment_method: "pm_owned",
    client_secret: "seti_owned_secret_fixture",
  });
  mocks.update.mockImplementation(async (_filter, value) => {
    if (value.$set?.pendingSetup)
      account.pendingSetup = value.$set.pendingSetup;
    return { matchedCount: 1 };
  });
});
afterEach(() => vi.unstubAllEnvs());
describe("custom subscription management", () => {
  it("returns only owned subscription and safe payment summaries", async () => {
    const response = await run("management", undefined, "GET");
    const value = await response!.json();
    expect(value.subscription).toMatchObject({
      amount: 1900,
      interval: "month",
      cancelAtPeriodEnd: false,
    });
    expect(value.paymentMethod).toEqual({
      label: "visa",
      last4: "4242",
      expiry: "12/2030",
    });
    expect(JSON.stringify(value)).not.toContain("pm_owned");
    expect(mocks.list).toHaveBeenCalledWith({
      customer: "cus_owned",
      status: "all",
      limit: 100,
    });
  });
  it("rejects another customer's saved payment method", async () => {
    mocks.method.mockResolvedValue({ customer: "cus_other", type: "card" });
    await expect(run("management", undefined, "GET")).rejects.toMatchObject({
      status: 409,
    });
  });
  it("changes only the bound subscription's renewal flag", async () => {
    await run("cancel", {
      cancelAtPeriodEnd: true,
      subscriptionId: "sub_other",
      customerId: "cus_other",
    });
    expect(mocks.updateSubscription).toHaveBeenCalledWith("sub_owned", {
      cancel_at_period_end: true,
    });
    expect(mocks.reconcile).toHaveBeenCalledWith("teacher");
    mocks.list.mockResolvedValue({
      data: [{ ...subscription(), cancel_at_period_end: true }],
      has_more: false,
    });
    await run("cancel", { cancelAtPeriodEnd: false });
    expect(mocks.updateSubscription).toHaveBeenLastCalledWith("sub_owned", {
      cancel_at_period_end: false,
    });
  });
  it("refuses ambiguous or unbounded subscription histories", async () => {
    for (const page of [
      { data: [subscription(), subscription("sub_second")], has_more: false },
      { data: [], has_more: true },
    ]) {
      mocks.list.mockResolvedValue(page);
      await expect(
        run("cancel", { cancelAtPeriodEnd: true }),
      ).rejects.toMatchObject({ status: 409 });
    }
    expect(mocks.updateSubscription).not.toHaveBeenCalled();
  });
  it("does not cancel another product or a completed subscription", async () => {
    mocks.list.mockResolvedValue({
      data: [{ ...subscription(), status: "canceled" }],
      has_more: false,
    });
    await expect(
      run("cancel", { cancelAtPeriodEnd: true }),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.updateSubscription).not.toHaveBeenCalled();
  });
  it("creates an idempotent dynamic payment setup without a hosted UI or charge", async () => {
    const response = await run("payment-method");
    expect(await response!.json()).toMatchObject({
      kind: "payment-method",
      clientSecret: "seti_created_secret_fixture",
      publishableKey: "pk_test_fixture",
    });
    expect(mocks.createSetup.mock.calls[0][0]).toEqual({
      customer: "cus_owned",
      usage: "off_session",
      automatic_payment_methods: { enabled: true },
      metadata: { invigiloUserId: "teacher" },
    });
    expect(mocks.createSetup.mock.calls[0][1].idempotencyKey).toContain(
      "invigilo-setup-",
    );
  });
  it("reuses an unfinished setup and resumes saving one already confirmed", async () => {
    account.pendingSetup = { key: "existing", intentId: "seti_owned" };
    const response = await run("payment-method");
    expect(await response!.json()).toMatchObject({
      confirmedSetupIntentId: "seti_owned",
    });
    expect(mocks.createSetup).not.toHaveBeenCalled();
  });
  it("keeps stable idempotency parameters after a lost setup response", async () => {
    mocks.createSetup.mockRejectedValueOnce(new Error("lost response"));
    await expect(run("payment-method")).rejects.toThrow("lost response");
    await run("payment-method");
    expect(mocks.createSetup.mock.calls[1]).toEqual(
      mocks.createSetup.mock.calls[0],
    );
  });
  it("requires the app's owned successful SetupIntent before updating defaults", async () => {
    account.pendingSetup = { key: "owned", intentId: "seti_owned" };
    await expect(
      run("payment-method-save", { setupIntentId: "seti_other" }),
    ).rejects.toMatchObject({ status: 404 });
    mocks.getSetup.mockResolvedValue({
      customer: "cus_other",
      status: "succeeded",
    });
    await expect(
      run("payment-method-save", { setupIntentId: "seti_owned" }),
    ).rejects.toMatchObject({ status: 404 });
    mocks.getSetup.mockResolvedValue({
      customer: "cus_owned",
      status: "requires_action",
    });
    await expect(
      run("payment-method-save", { setupIntentId: "seti_owned" }),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.updateCustomer).not.toHaveBeenCalled();
  });
  it("sets only a verified owned method as customer and subscription defaults", async () => {
    account.pendingSetup = { key: "owned", intentId: "seti_owned" };
    await run("payment-method-save", { setupIntentId: "seti_owned" });
    expect(mocks.updateCustomer).toHaveBeenCalledWith("cus_owned", {
      invoice_settings: { default_payment_method: "pm_owned" },
    });
    expect(mocks.updateSubscription).toHaveBeenCalledWith("sub_owned", {
      default_payment_method: "pm_owned",
    });
    expect(mocks.update).toHaveBeenCalledWith(
      { userId: "teacher", lockToken: "lock" },
      {
        $set: { lastSetupIntentId: "seti_owned" },
        $unset: { pendingSetup: "" },
      },
    );
  });
  it("does not repeat defaults when a completed save response was lost", async () => {
    account.lastSetupIntentId = "seti_done";
    expect(
      await (await run("payment-method-save", {
        setupIntentId: "seti_done",
      }))!.json(),
    ).toEqual({ saved: true });
    expect(mocks.getSetup).not.toHaveBeenCalled();
    expect(mocks.updateCustomer).not.toHaveBeenCalled();
  });
  it("rejects a method attached to another customer even after setup succeeds", async () => {
    account.pendingSetup = { key: "owned", intentId: "seti_owned" };
    mocks.method.mockResolvedValue({ customer: "cus_other" });
    await expect(
      run("payment-method-save", { setupIntentId: "seti_owned" }),
    ).rejects.toMatchObject({ status: 404 });
    expect(mocks.updateCustomer).not.toHaveBeenCalled();
  });
});
