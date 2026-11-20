import "server-only";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { db } from "@/lib/db";
import type { Profile } from "@/lib/types";
import type { SubscriptionRecord } from "@/lib/billing";
import { stripeClient } from "@/server/stripe";
import { json, readLimited } from "@/server/http";
export async function handleBillingWebhook(req: Request) {
  const requestId = randomUUID();
  const reply = (value: unknown, status = 200) => {
    const response = json(value, status);
    response.headers.set("X-Request-Id", requestId);
    return response;
  };
  if (
    !process.env.STRIPE_WEBHOOK_SECRET?.trim() ||
    !process.env.STRIPE_SECRET_KEY?.trim()
  )
    return reply(
      { error: "Stripe webhooks are not configured.", requestId },
      503,
    );
  let event: Stripe.Event;
  try {
    const raw = await readLimited(req, 200_000);
    event = stripeClient().webhooks.constructEvent(
      raw,
      req.headers.get("stripe-signature") || "",
      process.env.STRIPE_WEBHOOK_SECRET.trim(),
    );
  } catch {
    return reply(
      { error: "Invalid webhook body or signature.", requestId },
      400,
    );
  }
  try {
    if (
      [
        "customer.subscription.created",
        "customer.subscription.updated",
        "customer.subscription.deleted",
      ].includes(event.type)
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata.invigiloUserId;
      const database = await db();
      const teacher =
        userId &&
        (await database
          .collection<Profile>("profiles")
          .findOne({ id: userId, role: "teacher" }));
      if (teacher) {
        const priceId = process.env.STRIPE_PRO_PRICE_ID?.trim();
        const item = subscription.items.data.find(
          (item) => item.price.id === priceId,
        );
        const record: SubscriptionRecord & { stripeEventCreated: number } = {
          userId,
          customerId:
            typeof subscription.customer === "string"
              ? subscription.customer
              : subscription.customer.id,
          subscriptionId: subscription.id,
          priceId: item?.price.id || "",
          status: subscription.status,
          currentPeriodEnd: new Date(
            (item?.current_period_end || 0) * 1000,
          ).toISOString(),
          source: "stripe",
          updatedAt: new Date().toISOString(),
          stripeEventCreated: event.created,
        };
        const collection = database.collection<
          SubscriptionRecord & { stripeEventCreated?: number }
        >("subscriptions");
        const current = await collection.findOne({ userId });
        // A cancelled older subscription must not revoke a newer active purchase.
        if (!current || (current.stripeEventCreated || 0) <= event.created) {
          if (
            !current ||
            current.subscriptionId === subscription.id ||
            record.status === "active" ||
            current.status !== "active"
          )
            await collection.updateOne(
              {
                userId,
                $and: [
                  {
                    $or: [
                      { stripeEventCreated: { $lte: event.created } },
                      { stripeEventCreated: { $exists: false } },
                    ],
                  },
                  // Recheck subscription ownership atomically: a concurrent
                  // purchase must not be revoked by an older subscription.
                  ...(record.status === "active"
                    ? []
                    : [
                        {
                          $or: [
                            { subscriptionId: subscription.id },
                            { status: { $ne: "active" } },
                          ],
                        },
                      ]),
                ],
              },
              { $set: record },
              { upsert: !current },
            );
        }
      }
    }
    return reply({ received: true });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "stripe_webhook_failed",
        requestId,
        errorName: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    return reply(
      { error: "Webhook processing failed; Stripe should retry.", requestId },
      500,
    );
  }
}
