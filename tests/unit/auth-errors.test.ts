import { expect, it } from "vitest";
import { authErrorMessage } from "../../src/lib/auth-errors";
it("unwraps Clerk Core 3 API errors to show the actual password problem", () => {
  expect(
    authErrorMessage({
      message: "An API error occurred",
      errors: [
        {
          code: "form_password_pwned",
          message: "Password has been compromised",
          longMessage:
            "This password was found in a data breach. Choose a different password.",
        },
      ],
    }),
  ).toBe(
    "This password was found in a data breach. Choose a different password.",
  );
});
it("handles wrapped CAPTCHA and duplicate-account failures", () => {
  expect(
    authErrorMessage({
      cause: {
        errors: [
          {
            code: "captcha_invalid",
            message: "Complete the security check and try again.",
          },
        ],
      },
    }),
  ).toBe("Complete the security check and try again.");
  expect(
    authErrorMessage({
      errors: [{ long_message: "That email address is already in use." }],
    }),
  ).toBe("That email address is already in use.");
});
it("does not expose developer error strings as user-facing messages", () => {
  expect(authErrorMessage({ message: "internal stack details" })).toBe(
    "We couldn’t complete this step. Please try again.",
  );
});
