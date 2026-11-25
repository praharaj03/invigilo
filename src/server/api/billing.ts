import "server-only";
import { randomUUID, createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { profile } from "@/lib/auth";
import {
  hasPro,
  type BillingPlan,
  type BillingInvoice,
  type BillingFormSession,
} from "@/lib/billing";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api-error";
import { readPage } from "@/lib/pagination";
import { body, json } from "../http";
import {
  stripeClient,
  stripePublishableKey,
  billingOrigin,
  proPriceIds,
} from "../stripe";
import { handleBillingManagement } from "../billing-management";
import { subscriptionFor } from "../subscriptions";
import {
  billingAccountFor,
  ensureBillingAccount,
  withBillingLock,
  type BillingAccount,
} from "../billing-account";
import {
  recordingPrices,
  priceSummary,
  taxReadiness,
} from "../billing-catalog";
import { reconcileTeacherBilling, stripeId } from "../billing-sync";

export async function handleBilling(req: NextRequest, p: string[]) {
  const user = await profile("teacher");
  const subscription = await subscriptionFor(user.id);
  const account = await billingAccountFor(user.id);
  const configured = !!(
    process.env.STRIPE_SECRET_KEY?.trim() &&
    proPriceIds().length &&
    process.env.STRIPE_WEBHOOK_SECRET?.trim() &&
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim()
  );
  if (p.length === 1 && req.method === "GET") {
    const prices = configured ? await recordingPrices() : [];
    const plan: BillingPlan = {
      pro: hasPro(subscription, proPriceIds()),
      status: subscription?.status || "free",
      currentPeriodEnd: subscription?.currentPeriodEnd,
      configured,
      canManage: !!account?.customerId,
      prices: priceSummary(prices),
      tax: await taxReadiness(prices),
      riskHold: subscription?.riskHold,
      cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd,
      interval: subscription?.interval,
    };
    return json(plan);
  }
  if (
    p.length === 2 &&
    ["management", "payment-method", "payment-method-save", "cancel"].includes(
      p[1],
    )
  )
    return handleBillingManagement(req, p[1], user, account);
  if (p.length === 2 && p[1] === "invoices" && req.method === "GET") {
    const { limit } = readPage(
      new URLSearchParams({
        limit: req.nextUrl.searchParams.get("limit") ?? "10",
      }),
    );
    const after = req.nextUrl.searchParams.get("after");
    if (after !== null && !/^in_[A-Za-z0-9]{1,100}$/.test(after))
      throw new ApiError(400, "Invalid invoice position.");
    if (!account) return json({ items: [], nextAfter: null });
    const stripe = stripeClient();
    if (after) {
      const previous = await stripe.invoices.retrieve(after).catch(() => null);
      if (!previous || stripeId(previous.customer) !== account.customerId)
        throw new ApiError(400, "Invalid invoice position.");
    }
    const page = await stripe.invoices.list({
      customer: account.customerId,
      limit,
      ...(after ? { starting_after: after } : {}),
    });
    const items: BillingInvoice[] = page.data.map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      status: invoice.status,
      amountPaid: invoice.amount_paid,
      amountDue: invoice.amount_due,
      currency: invoice.currency,
      created: invoice.created,
      hostedUrl: invoice.hosted_invoice_url || null,
      downloadUrl: invoice.invoice_pdf || null,
    }));
    return json({
      items,
      nextAfter: page.has_more ? items.at(-1)?.id || null : null,
    });
  }
  if (req.method !== "POST" || p.length !== 2) return;
  const stripe = stripeClient();
  const origin = billingOrigin();
  if (p[1] === "refresh") {
    try {
      await reconcileTeacherBilling(user.id);
      return json({ refreshed: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409)
        return json({ refreshed: false, pending: true }, 202);
      throw error;
    }
  }
  if (p[1] === "checkout") {
    const publishableKey = stripePublishableKey();
    if (!configured)
      throw new ApiError(
        503,
        "Configure the recording prices and signed webhook before checkout.",
      );
    const { interval } = z
      .object({ interval: z.enum(["month", "year"]).default("month") })
      .parse(req.body ? await body(req) : {});
    if (hasPro(subscription, proPriceIds()))
      throw new ApiError(
        409,
        "Your recording plan is already active. Use Manage subscription.",
      );
    const prices = await recordingPrices();
    const price = prices.find(
      (price) => price.recurring?.interval === interval,
    );
    if (!price)
      throw new ApiError(503, "This billing interval is not configured.");
    const tax = await taxReadiness(prices);
    if (tax.enabled && !tax.ready) throw new ApiError(503, tax.message);
    await ensureBillingAccount(user);
    return withBillingLock(user.id, async (account) => {
      let pending = account.pending;
      const previous = pending?.sessionId
        ? await stripe.checkout.sessions.retrieve(pending.sessionId)
        : null;
      if (previous && stripeId(previous.customer) !== account.customerId)
        throw new ApiError(409, "Checkout ownership needs support review.");
      const reusable =
        previous?.status === "open" &&
        pending?.interval === interval &&
        previous.ui_mode === "elements" &&
        previous.client_secret &&
        pending.ui === "elements";
      const subscriptions = await stripe.subscriptions.list({
        customer: account.customerId,
        status: "all",
        limit: 100,
      });
      if (
        subscriptions.has_more ||
        subscriptions.data.some(
          (sub) =>
            [
              "active",
              "trialing",
              "past_due",
              "unpaid",
              "paused",
              "incomplete",
            ].includes(sub.status) &&
            !(sub.status === "incomplete" && reusable),
        )
      )
        throw new ApiError(
          409,
          "A subscription already exists. Refresh your plan or use Manage subscription to avoid duplicate billing.",
        );
      if (previous) {
        if (reusable && previous.client_secret)
          return json({
            kind: "subscription",
            clientSecret: previous.client_secret,
            publishableKey,
            returnUrl: origin + "/workspace/billing?checkout=complete",
            taxEnabled: tax.enabled,
          } satisfies BillingFormSession);
        if (previous.status === "open")
          await stripe.checkout.sessions.expire(previous.id);
        pending = undefined;
      }
      if (
        !pending ||
        pending.interval !== interval ||
        pending.ui !== "elements"
      )
        pending = { key: randomUUID(), interval, ui: "elements" };
      const collection = (await db()).collection<BillingAccount>(
        "billingAccounts",
      );
      await collection.updateOne(
        { userId: user.id, lockToken: account.lockToken },
        { $set: { pending } },
      );
      const suffix = [
        ...createHash("sha256").update(pending.key).digest().subarray(0, 8),
      ]
        .map((value) => String.fromCharCode(97 + (value % 26)))
        .join("");
      const session = await stripe.checkout.sessions.create(
        {
          mode: "subscription",
          ui_mode: "elements",
          customer: account.customerId,
          client_reference_id: user.id,
          line_items: [{ price: price.id, quantity: 1 }],
          integration_identifier: "invigilo_recording_" + suffix,
          subscription_data: { metadata: { invigiloUserId: user.id } },
          metadata: { invigiloUserId: user.id },
          ...(tax.enabled
            ? {
                automatic_tax: { enabled: true },
                tax_id_collection: { enabled: true },
                customer_update: { address: "auto" as const },
                billing_address_collection: "required" as const,
              }
            : {}),
          return_url: origin + "/workspace/billing?checkout=complete",
        },
        { idempotencyKey: "invigilo-checkout-" + pending.key },
      );
      await collection.updateOne(
        { userId: user.id, lockToken: account.lockToken },
        { $set: { pending: { ...pending, sessionId: session.id } } },
      );
      if (!session.client_secret)
        throw new ApiError(
          502,
          "Secure checkout is unavailable. Retry shortly.",
        );
      return json({
        kind: "subscription",
        clientSecret: session.client_secret,
        publishableKey,
        returnUrl: origin + "/workspace/billing?checkout=complete",
        taxEnabled: tax.enabled,
      } satisfies BillingFormSession);
    });
  }
  if (p[1] === "portal")
    throw new ApiError(
      410,
      "Manage your subscription inside Invigilo. Hosted billing is no longer used.",
    );
}
