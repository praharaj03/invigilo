type FriendlyError = {
  code?: string;
  message?: string;
  longMessage?: string;
  long_message?: string;
  errors?: unknown[];
  raw?: unknown[];
  global?: unknown[];
  cause?: unknown;
};
// Clerk Core 3 wraps API failures; the user-facing detail is usually inside errors[].
export function authErrorMessage(
  value: unknown,
  fallback = "We couldn’t complete this step. Please try again.",
): string {
  if (!value || typeof value !== "object") return fallback;
  const error = value as FriendlyError;
  for (const collection of [error.errors, error.raw, error.global]) {
    if (collection?.length) {
      const messages = collection
        .map((item) => {
          if (!item || typeof item !== "object") return "";
          const detail = item as FriendlyError;
          return (
            detail.longMessage || detail.long_message || detail.message || ""
          );
        })
        .filter(Boolean);
      if (messages.length) return [...new Set(messages)].join(" ");
    }
  }
  if (error.longMessage || error.long_message)
    return error.longMessage || error.long_message!;
  if (error.cause) return authErrorMessage(error.cause, fallback);
  return fallback;
}
