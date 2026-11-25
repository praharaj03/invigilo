import "server-only";
import type Stripe from "stripe";
import { db } from "@/lib/db";
import type { Profile } from "@/lib/types";
import type { SubscriptionRecord } from "@/lib/billing";
import { stripeClient, proPriceIds } from "./stripe";
import {
  billingAccountFor,
  withBillingLock,
  type BillingAccount,
} from "./billing-account";

export function stripeId(value: string | { id: string } | null | undefined) {
  return typeof value === "string" ? value : value?.id;
}
export async function teacherForCustomer(customerId: string) {
  const database = await db();
  const account = await database
    .collection<BillingAccount>("billingAccounts")
    .findOne({ customerId });
  const legacy = account
    ? null
    : await database
        .collection<SubscriptionRecord>("subscriptions")
        .findOne({ customerId });
  const userId = account?.userId || legacy?.userId;
  return userId
    ? database
        .collection<Profile>("profiles")
        .findOne({ id: userId, role: "teacher" })
    : null;
}
export async function reconcileTeacherBilling(userId: string) {
  const account = await billingAccountFor(userId);
  if (!account) return;
  const database = await db();
  await database
    .collection<BillingAccount>("billingAccounts")
    .updateOne({ userId }, { $setOnInsert: account }, { upsert: true });
  return withBillingLock(userId, async (account) => {
    const stripe = stripeClient();
    const rows = await stripe.subscriptions.list({
      customer: account.customerId,
      status: "all",
      limit: 100,
    });
    if (rows.has_more)
      throw new Error(
        "Subscription reconciliation requires operator review: too many customer subscriptions.",
      );
    const prices = proPriceIds();
    const ordered = rows.data
      .filter((sub) =>
        sub.items.data.some((item) => prices.includes(item.price.id)),
      )
      .sort(
        (a, b) =>
          Number(b.status === "active") - Number(a.status === "active") ||
          b.created - a.created ||
          b.id.localeCompare(a.id),
      );
    const subscription = ordered[0];
    const item = subscription?.items.data.find((item) =>
      prices.includes(item.price.id),
    );
    const alert =
      subscription &&
      (await database.collection("billingAlerts").findOne({
        userId,
        subscriptionId: subscription.id,
        status: "needs_review",
      }));
    const record: SubscriptionRecord = {
      userId,
      customerId: account.customerId,
      subscriptionId: subscription?.id || "",
      priceId: item?.price.id || "",
      status: subscription?.status || "free",
      currentPeriodEnd: new Date(
        (item?.current_period_end || 0) * 1000,
      ).toISOString(),
      source: "stripe",
      updatedAt: new Date().toISOString(),
      riskHold: !!alert,
      cancelAtPeriodEnd: subscription?.cancel_at_period_end ?? false,
      interval: item?.price.recurring?.interval === "year" ? "year" : "month",
      riskReason: alert ? "A subscription payment needs billing review." : "",
    };
    // Keep operational risk holds until an operator resolves the related alert.
    await database
      .collection<SubscriptionRecord>("subscriptions")
      .updateOne({ userId }, { $set: record }, { upsert: true });
    return record;
  });
}
export async function recordBillingRisk(event: Stripe.Event) {
  const stripe = stripeClient();
  const object = event.data.object as
    Stripe.Charge | Stripe.Dispute | Stripe.Radar.EarlyFraudWarning;
  const chargeId =
    object.object === "charge" ? object.id : stripeId(object.charge);
  if (!chargeId) return;
  const charge = await stripe.charges.retrieve(chargeId);
  const paymentIntent = stripeId(charge.payment_intent);
  if (!paymentIntent) return;
  const payments = await stripe.invoicePayments.list({
    payment: { type: "payment_intent", payment_intent: paymentIntent },
    limit: 100,
  });
  if (payments.has_more)
    throw new Error(
      "Invoice payment risk reconciliation requires operator review.",
    );
  for (const payment of payments.data) {
    const invoice = await stripe.invoices.retrieve(stripeId(payment.invoice)!);
    const subscriptionId = stripeId(
      invoice.parent?.subscription_details?.subscription,
    );
    const customerId = stripeId(invoice.customer);
    if (!subscriptionId || !customerId) continue;
    const teacher = await teacherForCustomer(customerId);
    if (!teacher) continue;
    const database = await db();
    const account = await billingAccountFor(teacher.id);
    if (!account) continue;
    await database
      .collection<BillingAccount>("billingAccounts")
      .updateOne(
        { userId: teacher.id },
        { $setOnInsert: account },
        { upsert: true },
      );
    await withBillingLock(teacher.id, async () => {
      await database.collection("billingAlerts").updateOne(
        { eventId: event.id },
        {
          $setOnInsert: {
            eventId: event.id,
            userId: teacher.id,
            subscriptionId,
            type: event.type,
            chargeId,
            created: event.created,
            status: "needs_review",
          },
        },
        { upsert: true },
      );
      await database.collection<SubscriptionRecord>("subscriptions").updateOne(
        { userId: teacher.id, subscriptionId },
        {
          $set: {
            riskHold: true,
            riskReason:
              "A subscription payment refund, dispute or fraud signal needs billing review.",
          },
        },
      );
    });
  }
}
