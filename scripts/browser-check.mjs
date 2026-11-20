import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
try {
  const errors = [];
  const scripts = new Set();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith("/_next/static/") && path.endsWith(".js"))
      scripts.add(response.url());
  });
  const response = await page.goto(base, {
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
  await page.goto(`${base}/sign-in`, {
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
  await page.goto(base, { waitUntil: "domcontentloaded" });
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
  await page.evaluate(() =>
    localStorage.setItem("invigilo-demo-v1", "stale-demo"),
  );
  await page.goto(`${base}/workspace/new`, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("heading", { name: "A focused space, just for you." })
    .waitFor();
  const demoStorage = await page.evaluate(() =>
    localStorage.getItem("invigilo-demo-v1"),
  );
  const demoScripts = [];
  for (const url of scripts) {
    const response = await page.request.get(url);
    if (!response.ok())
      throw new Error(`Unable to inspect loaded script: ${url}`);
    if ((await response.text()).includes("sarah@example.com"))
      demoScripts.push(url);
  }
  console.log(
    JSON.stringify({
      page: "live workspace",
      demoStorage,
      loadedDemoScripts: demoScripts.length,
      errors,
    }),
  );
  if (demoStorage !== null || demoScripts.length || errors.length)
    throw new Error(
      "Live workspace contains demo storage/code or browser errors.",
    );
} finally {
  await browser.close();
}
