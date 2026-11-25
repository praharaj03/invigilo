import "server-only";
import type Stripe from "stripe";
import type { BillingPrice, BillingPlan } from "@/lib/billing";
import { ApiError } from "@/lib/api-error";
import { proPriceIds, stripeClient } from "./stripe";
let cached:
  { key: string; expires: number; prices: Stripe.Price[] } | undefined;
export async function recordingPrices() {
  const ids = proPriceIds();
  const key = ids.join(",");
  if (cached?.key === key && cached.expires > Date.now()) return cached.prices;
  const stripe = stripeClient();
  const prices = await Promise.all(
    ids.map((id) => stripe.prices.retrieve(id, { expand: ["product"] })),
  );
  if (
    prices.some(
      (price) =>
        !price.active ||
        price.type !== "recurring" ||
        !["month", "year"].includes(price.recurring?.interval || "") ||
        price.recurring?.interval_count !== 1 ||
        price.unit_amount === null,
    )
  )
    throw new ApiError(
      503,
      "Configure active monthly/yearly recurring recording prices.",
    );
  cached = { key, expires: Date.now() + 60000, prices };
  return prices;
}
export function priceSummary(prices: Stripe.Price[]): BillingPrice[] {
  return prices
    .map((price) => ({
      interval: price.recurring!.interval as "month" | "year",
      amount: price.unit_amount!,
      currency: price.currency,
    }))
    .sort((a, b) =>
      a.interval === b.interval ? 0 : a.interval === "month" ? -1 : 1,
    );
}
export async function taxReadiness(
  prices: Stripe.Price[],
): Promise<BillingPlan["tax"]> {
  const enabled = process.env.STRIPE_TAX_ENABLED === "true";
  if (!enabled)
    return {
      enabled: false,
      ready: false,
      message:
        "Tax collection is off. Business tax settings, product classification and registrations must be verified before enabling it.",
    };
  const stripe = stripeClient();
  const [settings, registrations] = await Promise.all([
    stripe.tax.settings.retrieve(),
    stripe.tax.registrations.list({ status: "active", limit: 1 }),
  ]);
  const classified = prices.every((price) => {
    const product = price.product as Stripe.Product;
    const code =
      typeof product.tax_code === "string"
        ? product.tax_code
        : product.tax_code?.id;
    return (
      !!code &&
      !["txcd_10000000", "txcd_00000000"].includes(code) &&
      ["inclusive", "exclusive"].includes(price.tax_behavior || "")
    );
  });
  const ready =
    settings.status === "active" && registrations.data.length > 0 && classified;
  return {
    enabled,
    ready,
    message: ready
      ? "Stripe Tax calculates tax only where active registrations and product rules require it."
      : "Tax is enabled in configuration but its settings, product classification, price behavior or active registrations are incomplete. Checkout is blocked until corrected.",
  };
}
