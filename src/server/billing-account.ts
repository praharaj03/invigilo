import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api-error";
import type { Profile } from "@/lib/types";
import { stripeClient } from "./stripe";
import { subscriptionFor } from "./subscriptions";

export interface BillingAccount {
  userId: string;
  customerId: string;
  lockUntil?: number;
  lockToken?: string;
  pending?: {
    key: string;
    interval: "month" | "year";
    sessionId?: string;
    ui?: "elements";
  };
  pendingSetup?: { key: string; intentId?: string };
  lastSetupIntentId?: string;
}
export async function billingAccountFor(userId: string) {
  const stored = await (
    await db()
  )
    .collection<BillingAccount>("billingAccounts")
    .findOne({ userId }, { projection: { _id: 0 } });
  if (stored) return stored;
  const legacy = await subscriptionFor(userId);
  return legacy?.customerId ? { userId, customerId: legacy.customerId } : null;
}
export async function ensureBillingAccount(user: Profile) {
  let account = await billingAccountFor(user.id);
  if (!account) {
    const customer = await stripeClient().customers.create(
      {
        email: user.email,
        name: user.name,
        metadata: { invigiloUserId: user.id },
      },
      { idempotencyKey: `invigilo-customer-${user.id}` },
    );
    account = { userId: user.id, customerId: customer.id };
  }
  const collection = (await db()).collection<BillingAccount>("billingAccounts");
  try {
    await collection.updateOne(
      { userId: user.id },
      { $setOnInsert: account },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  const saved = await collection.findOne({ userId: user.id });
  if (!saved)
    throw new ApiError(
      409,
      "Billing account is still being created. Retry shortly.",
    );
  return saved;
}
export async function withBillingLock<T>(
  userId: string,
  action: (account: BillingAccount) => Promise<T>,
) {
  const collection = (await db()).collection<BillingAccount>("billingAccounts");
  const token = randomUUID();
  const account = await collection.findOneAndUpdate(
    {
      userId,
      $or: [
        { lockUntil: { $lt: Date.now() } },
        { lockUntil: { $exists: false } },
      ],
    },
    { $set: { lockUntil: Date.now() + 120000, lockToken: token } },
    { returnDocument: "after", projection: { _id: 0 } },
  );
  if (!account)
    throw new ApiError(409, "A billing update is in progress. Retry shortly.");
  try {
    return await action(account);
  } finally {
    await collection.updateOne(
      { userId, lockToken: token },
      { $unset: { lockUntil: "", lockToken: "" } },
    );
  }
}
