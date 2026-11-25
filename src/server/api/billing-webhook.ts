import "server-only";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { stripeClient } from "../stripe";
import { json, readLimited } from "../http";
import {
  reconcileTeacherBilling,
  teacherForCustomer,
  recordBillingRisk,
  stripeId,
} from "../billing-sync";

export const BILLING_EVENTS = [
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "invoice.paid",
  "invoice.payment_failed",
  "charge.refunded",
  "charge.dispute.created",
  "radar.early_fraud_warning.created",
];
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
    event = stripeClient().webhooks.constructEvent(
      await readLimited(req, 200000),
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
    if (BILLING_EVENTS.includes(event.type)) {
      if (
        [
          "charge.refunded",
          "charge.dispute.created",
          "radar.early_fraud_warning.created",
        ].includes(event.type)
      )
        await recordBillingRisk(event);
      else {
        const object = event.data.object as
          Stripe.Subscription | Stripe.Invoice | Stripe.Checkout.Session;
        const customerId = stripeId(object.customer);
        const teacher = customerId && (await teacherForCustomer(customerId));
        // Bind ownership through the stored Stripe customer, never metadata
        // from an unbound account or a browser success redirect.
        if (teacher) await reconcileTeacherBilling(teacher.id);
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
