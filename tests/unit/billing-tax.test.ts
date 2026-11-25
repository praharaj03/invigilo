import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  registrations: vi.fn(),
  client: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/stripe", () => ({
  proPriceIds: () => [],
  stripeClient: mocks.client,
}));
import { taxReadiness } from "../../src/server/billing-catalog";
// Synthetic provider fixtures, not recommendations for a real product's tax code.
const price = {
  tax_behavior: "exclusive",
  product: { tax_code: "txcd_reviewed_fixture" },
} as unknown as Stripe.Price;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_TAX_ENABLED", "true");
  mocks.settings.mockResolvedValue({ status: "active" });
  mocks.registrations.mockResolvedValue({ data: [{ status: "active" }] });
  mocks.client.mockReturnValue({
    tax: {
      settings: { retrieve: mocks.settings },
      registrations: { list: mocks.registrations },
    },
  });
});
afterEach(() => vi.unstubAllEnvs());
describe("recording subscription Tax readiness", () => {
  it("keeps collection explicitly off without making provider calls", async () => {
    vi.stubEnv("STRIPE_TAX_ENABLED", "false");
    expect(await taxReadiness([price])).toMatchObject({
      enabled: false,
      ready: false,
    });
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it("blocks a missing head office or missing active registration", async () => {
    mocks.settings.mockResolvedValue({ status: "pending" });
    expect((await taxReadiness([price])).ready).toBe(false);
    mocks.settings.mockResolvedValue({ status: "active" });
    mocks.registrations.mockResolvedValue({ data: [] });
    expect((await taxReadiness([price])).ready).toBe(false);
  });
  it("blocks generic/nontaxable defaults and unspecified price behavior", async () => {
    for (const tax_code of ["txcd_10000000", "txcd_00000000", null]) {
      expect(
        (
          await taxReadiness([
            { ...price, product: { tax_code } } as unknown as Stripe.Price,
          ])
        ).ready,
      ).toBe(false);
    }
    expect(
      (await taxReadiness([{ ...price, tax_behavior: "unspecified" }])).ready,
    ).toBe(false);
  });
  it("permits automatic collection only after all provider prerequisites are present", async () => {
    expect(await taxReadiness([price])).toMatchObject({
      enabled: true,
      ready: true,
    });
    expect(mocks.registrations).toHaveBeenCalledWith({
      status: "active",
      limit: 1,
    });
  });
});
