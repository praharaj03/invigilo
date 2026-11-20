import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto("http://localhost:3000", {
    waitUntil: "domcontentloaded",
  });
  console.log(
    JSON.stringify({
      page: "landing",
      status: response.status(),
      heading: await page.locator("h1").innerText(),
      horizontalOverflow: await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    }),
  );
  await page.screenshot({
    path: "artifacts/landing-desktop.png",
    fullPage: true,
  });
  await page.goto("http://localhost:3000/sign-in", {
    waitUntil: "domcontentloaded",
  });
  await page.getByLabel("Email address").waitFor({ timeout: 25000 });
  await page.screenshot({
    path: "artifacts/sign-in-desktop.png",
    fullPage: true,
  });
  console.log(
    JSON.stringify({
      page: "custom sign-in",
      stockClerkUi: await page.locator(".cl-rootBox").count(),
      fields: await page.locator("form input").count(),
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "artifacts/sign-in-mobile.png",
    fullPage: true,
  });
  await page.goto("http://localhost:3000", { waitUntil: "domcontentloaded" });
  await page.screenshot({
    path: "artifacts/landing-mobile.png",
    fullPage: true,
  });
  console.log(
    JSON.stringify({
      page: "mobile landing",
      horizontalOverflow: await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      errors,
    }),
  );
} finally {
  await browser.close();
}
