import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api-error";
import { paidCreditReserve } from "@/lib/credit-budget";

type CreditWallet = {
  id: string;
  state: "idle" | "checking" | "reserved" | "uncertain";
  ceiling?: number;
  token?: string;
  reservedCredits?: number;
  providerBalance?: number;
  reserve?: number;
  updatedAt: string;
};

export async function withCreditReserve<T>(options: {
  accountEmail: string;
  maximumCredits: number;
  balance: () => Promise<number>;
  beforeCharge?: () => Promise<void>;
  execute: () => Promise<{ value: T; chargedCredits: number }>;
}): Promise<T> {
  const reserve = paidCreditReserve();
  if (
    !Number.isSafeInteger(options.maximumCredits) ||
    options.maximumCredits < 1
  )
    throw new ApiError(503, "Invalid provider credit estimate.");
  const id = `copyleaks-ai:${createHash("sha256")
    .update(options.accountEmail.trim().toLowerCase())
    .digest("hex")}`;
  const wallets = (await db()).collection<CreditWallet>(
    "providerCreditWallets",
    { writeConcern: { w: "majority" }, readPreference: "primary" },
  );
  try {
    await wallets.updateOne(
      { id },
      {
        $setOnInsert: {
          id,
          state: "idle",
          updatedAt: new Date().toISOString(),
        },
      },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  const token = randomUUID();
  const wallet = await wallets.findOneAndUpdate(
    { id, state: "idle" },
    { $set: { state: "checking", token, updatedAt: new Date().toISOString() } },
    { returnDocument: "after" },
  );
  if (!wallet)
    throw new ApiError(
      503,
      "Paid AI review is busy or awaiting credit reconciliation. Retry later; exams and cached reviews remain available.",
    );
  const lock = { id, token };
  let started = false;
  try {
    if (
      wallet.ceiling !== undefined &&
      (!Number.isSafeInteger(wallet.ceiling) || wallet.ceiling < 0)
    )
      throw new ApiError(
        503,
        "The local AI credit budget needs reconciliation.",
      );
    let balance: number;
    try {
      balance = await options.balance();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        503,
        "AI review paused: the provider credit balance is unavailable.",
      );
    }
    if (!Number.isSafeInteger(balance) || balance < 0)
      throw new ApiError(503, "The AI credit balance could not be verified.");
    // A stale provider response must never replenish credits already spent by
    // this app. Top-ups require an explicit operator reconciliation.
    const available = Math.min(balance, wallet.ceiling ?? balance);
    const observed = await wallets.updateOne(lock, {
      $set: { ceiling: available, providerBalance: balance, reserve },
    });
    if (!observed.matchedCount) throw new ApiError(503, "AI credit lock lost.");
    if (available - options.maximumCredits < reserve)
      throw new ApiError(
        402,
        `Paid AI review paused to preserve ${reserve} credit(s). This answer may require up to ${options.maximumCredits} credits. Cached reviews and code comparisons remain available.`,
      );
    await options.beforeCharge?.();
    const reserved = await wallets.updateOne(lock, {
      $set: {
        state: "reserved",
        ceiling: available - options.maximumCredits,
        reservedCredits: options.maximumCredits,
        updatedAt: new Date().toISOString(),
      },
    });
    if (!reserved.matchedCount) throw new ApiError(503, "AI credit lock lost.");
    started = true;
    const result = await options.execute();
    if (
      !Number.isSafeInteger(result.chargedCredits) ||
      result.chargedCredits < 0 ||
      result.chargedCredits > options.maximumCredits
    )
      throw new ApiError(
        502,
        "The provider returned an unverified credit charge.",
      );
    const settled = await wallets.updateOne(lock, {
      $set: {
        state: "idle",
        ceiling: available - result.chargedCredits,
        updatedAt: new Date().toISOString(),
      },
      $unset: { token: "", reservedCredits: "" },
    });
    if (!settled.matchedCount)
      throw new ApiError(503, "AI credit settlement failed.");
    return result.value;
  } catch (error) {
    // No expiring lease: a process crash or timeout can leave a real charge in
    // flight. Only an operator may reconcile that state after checking it.
    await wallets.updateOne(lock, {
      $set: {
        state: started ? "uncertain" : "idle",
        updatedAt: new Date().toISOString(),
      },
      ...(!started ? { $unset: { token: "", reservedCredits: "" } } : {}),
    });
    if (started)
      throw new ApiError(
        503,
        "Paid AI review paused because a provider charge could not be confirmed. An operator must reconcile credits before another scan.",
      );
    throw error;
  }
}
