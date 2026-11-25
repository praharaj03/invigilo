import "server-only";
import Stripe from "stripe";
import { ApiError } from "@/lib/api-error";
export function proPriceIds() {
  return [
    process.env.STRIPE_PRO_PRICE_ID,
    process.env.STRIPE_PRO_ANNUAL_PRICE_ID,
  ]
    .map((value) => value?.trim())
    .filter((value): value is string => !!value);
}
export function stripeClient() {
  if (!process.env.STRIPE_SECRET_KEY?.trim())
    throw new ApiError(
      503,
      "Stripe is not configured. Add its keys and Pro price in server settings.",
    );
  return new Stripe(process.env.STRIPE_SECRET_KEY.trim(), {
    maxNetworkRetries: 1,
    timeout: 15000,
  });
}
export function billingOrigin() {
  const raw = process.env.NEXT_PUBLIC_APP_URL;
  if (!raw)
    throw new ApiError(503, "Set NEXT_PUBLIC_APP_URL before enabling billing.");
  const url = new URL(raw);
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    throw new ApiError(503, "Billing requires your HTTPS site URL.");
  return url.origin;
}
