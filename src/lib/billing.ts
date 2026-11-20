export interface SubscriptionRecord {
  userId: string;
  customerId: string;
  subscriptionId: string;
  priceId: string;
  status: string;
  currentPeriodEnd: string;
  source: "stripe";
  updatedAt: string;
}
export function hasPro(
  subscription: SubscriptionRecord | null,
  priceId: string | undefined,
  now = Date.now(),
) {
  return !!(
    priceId &&
    subscription?.source === "stripe" &&
    subscription.priceId === priceId &&
    subscription.status === "active" &&
    Date.parse(subscription.currentPeriodEnd) > now
  );
}
