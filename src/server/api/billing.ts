import "server-only";
import type { NextRequest } from "next/server";
import { profile } from "@/lib/auth";
import { hasPro, type SubscriptionRecord } from "@/lib/billing";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api-error";
import { json } from "../http";
import { stripeClient, billingOrigin } from "../stripe";
import { subscriptionFor } from "../subscriptions";
export async function handleBilling(req: NextRequest, p: string[]) {
  const user = await profile("teacher");
  const subscription = await subscriptionFor(user.id);
  if (p.length === 1 && req.method === "GET")
    return json({
      pro: hasPro(subscription, process.env.STRIPE_PRO_PRICE_ID?.trim()),
      status: subscription?.status || "free",
      currentPeriodEnd: subscription?.currentPeriodEnd,
      configured: !!(
        process.env.STRIPE_SECRET_KEY?.trim() &&
        process.env.STRIPE_PRO_PRICE_ID?.trim() &&
        process.env.STRIPE_WEBHOOK_SECRET?.trim()
      ),
    });
  if (req.method !== "POST" || p.length !== 2) return;
  const stripe = stripeClient();
  const origin = billingOrigin();
  if (p[1] === "checkout") {
    if (
      !process.env.STRIPE_PRO_PRICE_ID?.trim() ||
      !process.env.STRIPE_WEBHOOK_SECRET?.trim()
    )
      throw new ApiError(
        503,
        "Configure the Stripe Pro price and webhook before checkout.",
      );
    if (hasPro(subscription, process.env.STRIPE_PRO_PRICE_ID.trim()))
      throw new ApiError(
        409,
        "Your Pro plan is already active. Use Manage subscription.",
      );
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: user.id,
      ...(subscription?.customerId
        ? { customer: subscription.customerId }
        : { customer_email: user.email }),
      line_items: [
        { price: process.env.STRIPE_PRO_PRICE_ID.trim(), quantity: 1 },
      ],
      subscription_data: { metadata: { invigiloUserId: user.id } },
      metadata: { invigiloUserId: user.id },
      success_url: `${origin}/workspace/billing?checkout=complete`,
      cancel_url: `${origin}/workspace/billing?checkout=cancelled`,
    });
    return json({ url: session.url });
  }
  if (p[1] === "portal") {
    if (!subscription?.customerId)
      throw new ApiError(409, "No Stripe billing account exists yet.");
    const session = await stripe.billingPortal.sessions.create({
      customer: subscription.customerId,
      return_url: `${origin}/workspace/billing`,
    });
    return json({ url: session.url });
  }
}
