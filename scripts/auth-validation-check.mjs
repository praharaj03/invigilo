import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(25000);
  page.on("response", async (response) => {
    if (
      response.url().includes(".clerk.accounts.dev/v1/client/sign_ups") &&
      response.status() >= 400
    ) {
      const data = await response.json().catch(() => ({}));
      console.log(
        JSON.stringify({
          clerkStatus: response.status(),
          errors: (data.errors || []).map((e) => ({
            code: e.code,
            message: e.long_message || e.message,
          })),
        }),
      );
    }
  });
  await page.goto("http://localhost:3000/sign-up", {
    waitUntil: "domcontentloaded",
  });
  await page.getByLabel("Your name").fill("Validation Check");
  await page
    .getByLabel("Email address")
    .fill(`invigilo-validation-${Date.now()}+clerk_test@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("password123456789");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.locator(".auth-error")).toBeVisible({ timeout: 45000 });
  const text = await page.locator(".auth-error").innerText();
  expect(text.length).toBeGreaterThan(10);
  console.log(JSON.stringify({ customAuthError: text }));
  expect(text).not.toContain("We couldn’t complete this step");
  await page.screenshot({
    path: "artifacts/sign-up-validation.png",
    fullPage: true,
  });
} finally {
  await browser.close();
}
