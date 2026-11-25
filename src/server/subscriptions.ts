import "server-only";
import { db } from "@/lib/db";
import { hasPro, type SubscriptionRecord } from "@/lib/billing";
import { ApiError } from "@/lib/api-error";
import { proPriceIds } from "./stripe";
export async function subscriptionFor(userId: string) {
  return (await db())
    .collection<SubscriptionRecord>("subscriptions")
    .findOne({ userId }, { projection: { _id: 0 } });
}
export async function proTeacher(userId: string) {
  return hasPro(await subscriptionFor(userId), proPriceIds());
}
export async function assertRecordingPlan(userId: string, enabled?: boolean) {
  if (enabled && !(await proTeacher(userId)))
    throw new ApiError(
      403,
      "Saving exam recordings requires an active Invigilo Pro subscription.",
    );
  if (enabled && !process.env.BLOB_READ_WRITE_TOKEN?.trim())
    throw new ApiError(503, "Private recording storage is not configured.");
}
