import { handleBillingWebhook } from "@/server/api/billing-webhook";

export const runtime = "nodejs";
export const POST = handleBillingWebhook;
