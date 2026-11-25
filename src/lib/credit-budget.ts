import { ApiError } from "./api-error";

export function paidCreditReserve(value = process.env.PAID_API_CREDIT_RESERVE) {
  const reserve = Number(value?.trim() || "1");
  if (!Number.isSafeInteger(reserve) || reserve < 1 || reserve > 1000000)
    throw new ApiError(503, "Invalid paid API credit reserve configuration.");
  return reserve;
}

export function textCreditUpperBound(text: string) {
  // Copyleaks charges one credit per 250 words (rounded up). Each word needs
  // at least one non-whitespace character. Count UTF-16 units conservatively
  // instead of guessing the provider's language-dependent word boundaries.
  return Math.max(1, Math.ceil(text.replace(/\s/gu, "").length / 250));
}
