export interface SubscriptionRecord {
  userId: string;
  customerId: string;
  subscriptionId: string;
  priceId: string;
  status: string;
  currentPeriodEnd: string;
  source: "stripe";
  updatedAt: string;
  riskHold?: boolean;
  riskReason?: string;
  cancelAtPeriodEnd?: boolean;
  interval?: "month" | "year";
}
export function hasPro(
  subscription: SubscriptionRecord | null,
  priceId: string | readonly string[] | undefined,
  now = Date.now(),
) {
  return !!(
    priceId &&
    subscription?.source === "stripe" &&
    (Array.isArray(priceId)
      ? priceId.includes(subscription.priceId)
      : subscription.priceId === priceId) &&
    subscription.status === "active" &&
    !subscription.riskHold &&
    Date.parse(subscription.currentPeriodEnd) > now
  );
}

export interface BillingPrice {
  interval: "month" | "year";
  amount: number;
  currency: string;
}
export interface BillingPlan {
  pro: boolean;
  status: string;
  currentPeriodEnd?: string;
  configured: boolean;
  canManage: boolean;
  prices: BillingPrice[];
  tax: { enabled: boolean; ready: boolean; message: string };
  riskHold?: boolean;
  cancelAtPeriodEnd?: boolean;
  interval?: "month" | "year";
}
export interface BillingInvoice {
  id: string;
  number: string | null;
  status: string | null;
  amountPaid: number;
  amountDue: number;
  currency: string;
  created: number;
  hostedUrl: string | null;
  downloadUrl: string | null;
}

export interface BillingFormSession {
  kind: "subscription" | "payment-method";
  clientSecret: string;
  publishableKey: string;
  returnUrl: string;
  taxEnabled?: boolean;
  confirmedSetupIntentId?: string;
}

export interface BillingManagement {
  subscription: {
    status: string;
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string;
    amount: number | null;
    currency: string;
    interval: string | null;
  } | null;
  paymentMethod: { label: string; last4?: string; expiry?: string } | null;
}
