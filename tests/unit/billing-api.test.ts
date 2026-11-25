import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ApiError } from "../../src/lib/api-error";
const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  subscription: vi.fn(),
  account: vi.fn(),
  ensure: vi.fn(),
  prices: vi.fn(),
  tax: vi.fn(),
  listSubscriptions: vi.fn(),
  createCheckout: vi.fn(),
  getCheckout: vi.fn(),
  expireCheckout: vi.fn(),
  invoices: vi.fn(),
  invoice: vi.fn(),
  update: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ profile: mocks.profile }));
vi.mock("@/lib/db", () => ({
  db: async () => ({ collection: () => ({ updateOne: mocks.update }) }),
}));
vi.mock("@/server/subscriptions", () => ({
  subscriptionFor: mocks.subscription,
}));
vi.mock("@/server/billing-account", () => ({
  billingAccountFor: mocks.account,
  ensureBillingAccount: mocks.ensure,
  withBillingLock: async (_id: string, action: (account: unknown) => unknown) =>
    action(await mocks.account()),
}));
vi.mock("@/server/billing-catalog", () => ({
  recordingPrices: mocks.prices,
  priceSummary: () => [],
  taxReadiness: mocks.tax,
}));
vi.mock("@/server/billing-sync", () => ({
  reconcileTeacherBilling: mocks.refresh,
  stripeId: (value: string | { id: string }) =>
    typeof value === "string" ? value : value?.id,
}));
vi.mock("@/server/stripe", () => ({
  stripePublishableKey: () => "pk_test_fixture",
  proPriceIds: () => ["price_month", "price_year"],
  billingOrigin: () => "http://localhost:3000",
  stripeClient: () => ({
    subscriptions: { list: mocks.listSubscriptions },
    checkout: {
      sessions: {
        create: mocks.createCheckout,
        retrieve: mocks.getCheckout,
        expire: mocks.expireCheckout,
      },
    },
    invoices: { list: mocks.invoices, retrieve: mocks.invoice },
  }),
}));
import { handleBilling } from "../../src/server/api/billing";
let account: {
  userId: string;
  customerId: string;
  lockToken: string;
  pending?: {
    key: string;
    interval: string;
    sessionId?: string;
    ui?: "elements";
  };
};
function request(path: string, method = "GET", data?: unknown) {
  return new NextRequest("http://localhost/api/billing" + path, {
    method,
    ...(data
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_SECRET_KEY", "unit-only");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "unit-only");
  vi.stubEnv("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "pk_test_fixture");
  account = {
    userId: "teacher",
    customerId: "cus_owned",
    lockToken: "lock_fixture",
  };
  mocks.profile.mockResolvedValue({ id: "teacher", role: "teacher" });
  mocks.subscription.mockResolvedValue(null);
  mocks.account.mockImplementation(async () => account);
  mocks.ensure.mockResolvedValue(account);
  mocks.prices.mockResolvedValue([
    { id: "price_month", recurring: { interval: "month" } },
    { id: "price_year", recurring: { interval: "year" } },
  ]);
  mocks.tax.mockResolvedValue({
    enabled: false,
    ready: false,
    message: "Tax off",
  });
  mocks.listSubscriptions.mockResolvedValue({ data: [], has_more: false });
  mocks.createCheckout.mockResolvedValue({
    id: "cs_created",
    client_secret: "cs_fixture_secret_not_real",
  });
  mocks.update.mockImplementation(async (_filter, update) => {
    if (update.$set?.pending) account.pending = update.$set.pending;
  });
  mocks.invoices.mockResolvedValue({ data: [], has_more: false });
});
afterEach(() => vi.unstubAllEnvs());
describe("teacher recording billing API", () => {
  it("reports a webhook reconciliation already in progress without a false error", async () => {
    mocks.refresh.mockRejectedValueOnce(
      new ApiError(409, "Billing update in progress"),
    );
    const response = await handleBilling(request("/refresh", "POST"), [
      "billing",
      "refresh",
    ]);
    expect(response!.status).toBe(202);
    expect(await response!.json()).toEqual({ refreshed: false, pending: true });
  });
  it("requires the teacher role for every operation", async () => {
    mocks.profile.mockRejectedValue(new Error("teacher required"));
    await expect(
      handleBilling(request("/invoices"), ["billing", "invoices"]),
    ).rejects.toThrow("teacher required");
    expect(mocks.profile).toHaveBeenCalledWith("teacher");
    expect(mocks.invoices).not.toHaveBeenCalled();
  });
  it.each(["0", "101", "", "1.5", "abc"])(
    "rejects invalid bounded invoice limit %s",
    async (limit) => {
      await expect(
        handleBilling(request("/invoices?limit=" + limit), [
          "billing",
          "invoices",
        ]),
      ).rejects.toMatchObject({ status: 400 });
      expect(mocks.invoices).not.toHaveBeenCalled();
    },
  );
  it("scopes invoice history to the bound customer and exposes a bounded cursor", async () => {
    mocks.invoices.mockResolvedValue({
      data: [
        {
          id: "in_owned",
          number: "INV-1",
          status: "paid",
          amount_paid: 1900,
          amount_due: 1900,
          currency: "usd",
          created: 100,
          lines: { private: "not returned" },
        },
      ],
      has_more: true,
    });
    const response = await handleBilling(request("/invoices?limit=1"), [
      "billing",
      "invoices",
    ]);
    const result = await response!.json();
    expect(mocks.invoices).toHaveBeenCalledWith({
      customer: "cus_owned",
      limit: 1,
    });
    expect(result.nextAfter).toBe("in_owned");
    expect(result.items[0].lines).toBeUndefined();
  });
  it("rejects another customer's invoice cursor", async () => {
    mocks.invoice.mockResolvedValue({ customer: "cus_other" });
    await expect(
      handleBilling(request("/invoices?after=in_other"), [
        "billing",
        "invoices",
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(mocks.invoices).not.toHaveBeenCalled();
  });
  it("chooses the annual server price and ignores a supplied price/customer", async () => {
    await handleBilling(
      request("/checkout", "POST", {
        interval: "year",
        price: "price_other",
        customer: "cus_other",
      }),
      ["billing", "checkout"],
    );
    expect(mocks.createCheckout.mock.calls[0][0]).toMatchObject({
      customer: "cus_owned",
      mode: "subscription",
      ui_mode: "elements",
      line_items: [{ price: "price_year", quantity: 1 }],
    });
    expect(
      mocks.createCheckout.mock.calls[0][0].payment_method_types,
    ).toBeUndefined();
  });
  it("reuses an existing open checkout instead of creating a second subscription", async () => {
    account.pending = {
      key: "pending_fixture",
      interval: "month",
      sessionId: "cs_existing",
      ui: "elements",
    };
    mocks.getCheckout.mockResolvedValue({
      status: "open",
      ui_mode: "elements",
      customer: "cus_owned",
      client_secret: "cs_existing_secret_not_real",
    });
    const response = await handleBilling(
      request("/checkout", "POST", { interval: "month" }),
      ["billing", "checkout"],
    );
    expect(await response!.json()).toEqual({
      kind: "subscription",
      clientSecret: "cs_existing_secret_not_real",
      publishableKey: "pk_test_fixture",
      returnUrl: "http://localhost:3000/workspace/billing?checkout=complete",
      taxEnabled: false,
    });
    expect(mocks.createCheckout).not.toHaveBeenCalled();
  });
  it("resumes the same incomplete checkout after a declined payment without creating a second one", async () => {
    account.pending = {
      key: "retry",
      interval: "month",
      ui: "elements",
      sessionId: "cs_retry",
    };
    mocks.getCheckout.mockResolvedValue({
      customer: "cus_owned",
      status: "open",
      ui_mode: "elements",
      client_secret: "cs_retry_secret_fixture",
    });
    mocks.listSubscriptions.mockResolvedValue({
      has_more: false,
      data: [{ status: "incomplete" }],
    });
    const response = await handleBilling(request("/checkout", "POST", {}), [
      "billing",
      "checkout",
    ]);
    expect(await response!.json()).toMatchObject({
      clientSecret: "cs_retry_secret_fixture",
    });
    expect(mocks.createCheckout).not.toHaveBeenCalled();
  });
  it("retains identical API parameters when retrying an interrupted checkout creation", async () => {
    account.pending = { key: "pending_fixture", interval: "month" };
    mocks.createCheckout.mockRejectedValueOnce(new Error("lost response"));
    await expect(
      handleBilling(request("/checkout", "POST", {}), ["billing", "checkout"]),
    ).rejects.toThrow("lost response");
    await handleBilling(request("/checkout", "POST", {}), [
      "billing",
      "checkout",
    ]);
    expect(mocks.createCheckout.mock.calls[1]).toEqual(
      mocks.createCheckout.mock.calls[0],
    );
  });
  it("expires a previous hosted checkout and returns secure fields instead of a redirect", async () => {
    account.pending = {
      key: "legacy",
      interval: "month",
      sessionId: "cs_legacy",
    };
    mocks.getCheckout.mockResolvedValue({
      id: "cs_legacy",
      customer: "cus_owned",
      status: "open",
      ui_mode: "hosted_page",
      url: "https://checkout.stripe.com/old",
    });
    const response = await handleBilling(request("/checkout", "POST", {}), [
      "billing",
      "checkout",
    ]);
    expect(mocks.expireCheckout).toHaveBeenCalledWith("cs_legacy");
    expect(await response!.json()).toMatchObject({
      kind: "subscription",
      clientSecret: "cs_fixture_secret_not_real",
    });
    const args = mocks.createCheckout.mock.calls[0][0];
    expect(args.ui_mode).toBe("elements");
    expect(args.success_url).toBeUndefined();
    expect(args.cancel_url).toBeUndefined();
  });
  it("never returns a client secret for a checkout belonging to another customer", async () => {
    account.pending = {
      key: "existing",
      interval: "month",
      sessionId: "cs_wrong",
      ui: "elements",
    };
    mocks.getCheckout.mockResolvedValue({
      customer: "cus_other",
      status: "open",
      ui_mode: "elements",
      client_secret: "never-return",
    });
    await expect(
      handleBilling(request("/checkout", "POST", {}), ["billing", "checkout"]),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.createCheckout).not.toHaveBeenCalled();
  });
  it("does not create a hosted customer portal", async () => {
    await expect(
      handleBilling(request("/portal", "POST"), ["billing", "portal"]),
    ).rejects.toMatchObject({ status: 410 });
  });
  it("blocks a second subscription for a delinquent customer", async () => {
    mocks.listSubscriptions.mockResolvedValue({
      data: [{ status: "past_due" }],
      has_more: false,
    });
    await expect(
      handleBilling(request("/checkout", "POST", {}), ["billing", "checkout"]),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.createCheckout).not.toHaveBeenCalled();
  });
  it("blocks checkout if automatic tax is requested without readiness", async () => {
    mocks.tax.mockResolvedValue({
      enabled: true,
      ready: false,
      message: "Tax incomplete",
    });
    await expect(
      handleBilling(request("/checkout", "POST", {}), ["billing", "checkout"]),
    ).rejects.toMatchObject({ status: 503 });
    expect(mocks.createCheckout).not.toHaveBeenCalled();
  });
});
