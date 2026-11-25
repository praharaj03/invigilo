import "server-only";
import type Stripe from "stripe";
import type { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api-error";
import type { Profile } from "@/lib/types";
import type { BillingManagement, BillingFormSession } from "@/lib/billing";
import { body, json } from "./http";
import {
  stripeClient,
  stripePublishableKey,
  billingOrigin,
  proPriceIds,
} from "./stripe";
import {
  ensureBillingAccount,
  withBillingLock,
  type BillingAccount,
} from "./billing-account";
import { reconcileTeacherBilling, stripeId } from "./billing-sync";

async function managedSubscription(customerId: string) {
  const page = await stripeClient().subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 100,
  });
  if (page.has_more)
    throw new ApiError(409, "Your subscription history needs support review.");
  const candidates = page.data.filter(
    (subscription) =>
      !["canceled", "incomplete_expired"].includes(subscription.status) &&
      subscription.items.data.some((item) =>
        proPriceIds().includes(item.price.id),
      ),
  );
  if (candidates.length > 1)
    throw new ApiError(
      409,
      "Multiple recording subscriptions need support review.",
    );
  return candidates[0] ?? null;
}

async function managementFor(
  account: BillingAccount,
): Promise<BillingManagement> {
  const stripe = stripeClient();
  const subscription = await managedSubscription(account.customerId);
  const customer = await stripe.customers.retrieve(account.customerId);
  if (customer.deleted) throw new ApiError(404, "Billing account not found.");
  const methodId =
    stripeId(subscription?.default_payment_method) ||
    stripeId(customer.invoice_settings.default_payment_method);
  const method = methodId
    ? await stripe.paymentMethods.retrieve(methodId)
    : null;
  if (method && stripeId(method.customer) !== account.customerId)
    throw new ApiError(409, "Payment details need support review.");
  const item = subscription?.items.data.find((value) =>
    proPriceIds().includes(value.price.id),
  );
  return {
    subscription:
      subscription && item
        ? {
            status: subscription.status,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            currentPeriodEnd: new Date(
              item.current_period_end * 1000,
            ).toISOString(),
            amount: item.price.unit_amount,
            currency: item.price.currency,
            interval: item.price.recurring?.interval || null,
          }
        : null,
    paymentMethod: method
      ? {
          label: method.card?.brand || method.type.replaceAll("_", " "),
          last4:
            method.card?.last4 ||
            method.us_bank_account?.last4 ||
            method.sepa_debit?.last4 ||
            undefined,
          expiry: method.card
            ? `${String(method.card.exp_month).padStart(2, "0")}/${method.card.exp_year}`
            : undefined,
        }
      : null,
  };
}

export async function handleBillingManagement(
  req: NextRequest,
  action: string,
  user: Profile,
  existing: BillingAccount | null,
) {
  if (action === "management" && req.method === "GET")
    return json(
      existing
        ? await managementFor(existing)
        : { subscription: null, paymentMethod: null },
    );
  if (
    req.method !== "POST" ||
    !["payment-method", "payment-method-save", "cancel"].includes(action)
  )
    return;
  if (!existing) throw new ApiError(409, "No billing account exists yet.");
  const publishableKey = stripePublishableKey();
  if (!process.env.STRIPE_WEBHOOK_SECRET?.trim())
    throw new ApiError(
      503,
      "Configure signed billing webhooks before changing a subscription.",
    );
  await ensureBillingAccount(user);
  const stripe = stripeClient();
  if (action === "payment-method") {
    return withBillingLock(user.id, async (account) => {
      const collection = (await db()).collection<BillingAccount>(
        "billingAccounts",
      );
      let pending = account.pendingSetup;
      if (pending?.intentId) {
        const intent = await stripe.setupIntents.retrieve(pending.intentId);
        if (stripeId(intent.customer) !== account.customerId)
          throw new ApiError(409, "Payment setup needs support review.");
        if (intent.status !== "canceled" && intent.client_secret)
          return setupReply(intent, publishableKey);
        pending = undefined;
      }
      pending ??= { key: randomUUID() };
      await collection.updateOne(
        { userId: user.id, lockToken: account.lockToken },
        { $set: { pendingSetup: pending } },
      );
      const intent = await stripe.setupIntents.create(
        {
          customer: account.customerId,
          usage: "off_session",
          automatic_payment_methods: { enabled: true },
          metadata: { invigiloUserId: user.id },
        },
        { idempotencyKey: "invigilo-setup-" + pending.key },
      );
      await collection.updateOne(
        { userId: user.id, lockToken: account.lockToken },
        { $set: { pendingSetup: { ...pending, intentId: intent.id } } },
      );
      return setupReply(intent, publishableKey);
    });
  }
  if (action === "payment-method-save") {
    const { setupIntentId } = z
      .object({ setupIntentId: z.string().regex(/^seti_[A-Za-z0-9]{1,100}$/) })
      .parse(await body(req));
    return withBillingLock(user.id, async (account) => {
      if (account.lastSetupIntentId === setupIntentId)
        return json({ saved: true });
      if (account.pendingSetup?.intentId !== setupIntentId)
        throw new ApiError(404, "Payment setup not found.");
      const intent = await stripe.setupIntents.retrieve(setupIntentId);
      if (stripeId(intent.customer) !== account.customerId)
        throw new ApiError(404, "Payment setup not found.");
      if (intent.status !== "succeeded")
        throw new ApiError(
          409,
          "Payment method confirmation is not complete. Retry after your bank finishes verification.",
        );
      const methodId = stripeId(intent.payment_method);
      if (!methodId)
        throw new ApiError(409, "No confirmed payment method was returned.");
      const method = await stripe.paymentMethods.retrieve(methodId);
      if (stripeId(method.customer) !== account.customerId)
        throw new ApiError(404, "Payment method not found.");
      const subscription = await managedSubscription(account.customerId);
      await stripe.customers.update(account.customerId, {
        invoice_settings: { default_payment_method: methodId },
      });
      if (subscription)
        await stripe.subscriptions.update(subscription.id, {
          default_payment_method: methodId,
        });
      await (
        await db()
      )
        .collection<BillingAccount>("billingAccounts")
        .updateOne(
          { userId: user.id, lockToken: account.lockToken },
          {
            $set: { lastSetupIntentId: setupIntentId },
            $unset: { pendingSetup: "" },
          },
        );
      return json({ saved: true });
    });
  }
  const { cancelAtPeriodEnd } = z
    .object({ cancelAtPeriodEnd: z.boolean() })
    .parse(await body(req));
  await withBillingLock(user.id, async (account) => {
    const subscription = await managedSubscription(account.customerId);
    if (!subscription)
      throw new ApiError(409, "There is no renewable recording subscription.");
    if (subscription.cancel_at_period_end !== cancelAtPeriodEnd)
      await stripe.subscriptions.update(subscription.id, {
        cancel_at_period_end: cancelAtPeriodEnd,
      });
  });
  try {
    await reconcileTeacherBilling(user.id);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 409)) throw error;
  }
  return json({ updated: true });
}

function setupReply(intent: Stripe.SetupIntent, publishableKey: string) {
  if (!intent.client_secret)
    throw new ApiError(502, "Payment setup is unavailable. Retry shortly.");
  const session: BillingFormSession = {
    kind: "payment-method",
    clientSecret: intent.client_secret,
    publishableKey,
    returnUrl: billingOrigin() + "/workspace/billing?payment_method=complete",
    ...(intent.status === "succeeded"
      ? { confirmedSetupIntentId: intent.id }
      : {}),
  };
  return json(session);
}
