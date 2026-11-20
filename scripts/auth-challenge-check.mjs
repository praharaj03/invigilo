import { chromium, expect } from "@playwright/test";
await import("node:fs/promises").then((fs) =>
  fs.mkdir("artifacts", { recursive: true }),
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const challengeScripts = new Set();
  let block = true;
  const key = (url) => new URL(url).origin + new URL(url).pathname;
  await page.route(/\/v1\/client/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    for (const [, url] of body.matchAll(/"sdk_url":("[^"]+")/g))
      challengeScripts.add(key(JSON.parse(url)));
    await route.fulfill({ response, body });
  });
  await page.route(
    (url) => challengeScripts.has(key(url.toString())),
    (route) => (block ? route.abort() : route.continue()),
  );
  await page.goto("http://localhost:3000/sign-up", {
    waitUntil: "domcontentloaded",
  });
  await page.getByLabel("Your name").fill("Security Check");
  await page
    .getByLabel("Email address")
    .fill(`invigilo-challenge-${Date.now()}+clerk_test@example.com`);
  await page
    .getByLabel("Password", { exact: true })
    .fill("Invigilo-Unique-Secret!5927");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.locator(".auth-verification")).toBeVisible({
    timeout: 45000,
  });
  await expect(
    page.getByRole("button", { name: "Try verification again" }),
  ).toBeVisible({ timeout: 45000 });
  expect(
    await page.locator(".cl-modalContent,.cl-protectCheck-root").count(),
  ).toBe(0);
  expect(await page.locator('script[src*="@clerk/ui"]').count()).toBe(0);
  await page.screenshot({
    path: "artifacts/invigilo-verification-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/invigilo-verification-mobile.png",
    fullPage: true,
  });
  block = false;
  await page.getByRole("button", { name: "Try verification again" }).click();
  await expect(page.locator(".verification-progress")).toBeVisible();
  console.log(
    JSON.stringify({
      customVerification: true,
      stockClerkModal: false,
      retryAvailable: true,
      mobileOverflow: false,
      scriptLoadFailureFailsClosed: true,
      errors,
    }),
  );
} finally {
  await browser.close();
}
