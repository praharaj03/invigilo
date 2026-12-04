import { expect } from "@playwright/test";

const displaySessions = new WeakMap();

// Real browser display permission, with a manual confirmation only if unsupported.
export async function completeExamEnvironment(page) {
  let session = displaySessions.get(page);
  if (!session) {
    session = await page.context().newCDPSession(page);
    displaySessions.set(page, session);
    // Chrome reverts these grants on detach. Keep one session until page close.
    page.once("close", () => void session.detach().catch(() => {}));
  }
  const { targetInfo } = await session.send("Target.getTargetInfo");
  // grantPermissions replaces the entire override; keep media grants together.
  await session.send("Browser.grantPermissions", {
    permissions: ["videoCapture", "audioCapture", "windowManagement"],
    origin: new URL(page.url()).origin,
    browserContextId: targetInfo.browserContextId,
  });
  await page
    .getByRole("button", { name: "Check displays", exact: true })
    .click();
  const fallback = page.getByLabel("I confirm I am using only one display.", {
    exact: false,
  });
  await expect(
    page.getByText(
      /One display detected|This browser cannot verify connected displays/,
    ),
  ).toBeVisible();
  if (await fallback.isVisible()) await fallback.check();
  const fullscreen = page.getByRole("button", {
    name: "Enter fullscreen",
    exact: true,
  });
  if (await fullscreen.isVisible()) await fullscreen.click();
  await page
    .getByLabel("I have closed other activity", { exact: false })
    .check();
  await page.getByLabel(/read the rules and agree/).check();
}

export async function checkReadinessFailures(page, code, base) {
  // Show the real fullscreen UI while this read-only check creates no attempt.
  const url = `${base}/api/join/${code}`;
  await page.route(url, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.security.fullscreen = true;
    await route.fulfill({ response, json });
  });
  try {
    await page.goto(`${base}/join/${code}`, { waitUntil: "domcontentloaded" });
    await page
      .getByRole("heading", { name: "A quick readiness check." })
      .waitFor();
    const begin = page.getByRole("button", { name: "Begin exam", exact: true });
    const check = page.getByRole("button", {
      name: "Check displays",
      exact: true,
    });
    const background = page.getByLabel("I have closed other activity", {
      exact: false,
    });
    await expect(begin).toBeDisabled();
    await page.evaluate(() => {
      window.__realGetScreenDetails = window.getScreenDetails;
      window.__realPermissionsQuery = navigator.permissions.query.bind(
        navigator.permissions,
      );
      window.__displayDetails = new EventTarget();
      window.__displayDetails.screens = [{}, {}];
      window.__displayPermission = new EventTarget();
      window.__displayPermission.state = "granted";
      navigator.permissions.query = (descriptor) =>
        descriptor.name === "window-management"
          ? Promise.resolve(window.__displayPermission)
          : window.__realPermissionsQuery(descriptor);
      window.getScreenDetails = async () => window.__displayDetails;
    });
    await check.click();
    await expect(page.getByText(/Multiple displays detected/)).toBeVisible();
    await expect(begin).toBeDisabled();
    await page.evaluate(() => {
      window.__displayDetails.screens = [{}];
      window.__displayDetails.dispatchEvent(new Event("screenschange"));
    });
    await expect(
      page.getByText("One display detected", { exact: true }),
    ).toBeVisible();
    await page.evaluate(() => {
      window.__displayPermission.state = "denied";
      window.__displayPermission.dispatchEvent(new Event("change"));
    });
    await expect(page.getByText(/Display permission was denied/)).toBeVisible();
    await expect(begin).toBeDisabled();
    await page.evaluate(() => {
      window.__displayPermission.state = "granted";
    });
    await check.click();
    await expect(
      page.getByText("One display detected", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Student ID").fill("E2E-readiness");
    await page.getByLabel(/read the rules and agree/).check();
    await background.check();
    await expect(begin).toBeDisabled();
    await page
      .getByRole("button", { name: "Enter fullscreen", exact: true })
      .click();
    // Some browsers blur while entering fullscreen, requiring reconfirmation.
    await background.check();
    await expect(begin).toBeEnabled();
    await page.evaluate(() => document.exitFullscreen());
    await expect(begin).toBeDisabled();
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await expect(background).not.toBeChecked();
    await page.evaluate(() => {
      window.getScreenDetails = undefined;
    });
    await check.click();
    const fallback = page.getByLabel("I confirm I am using only one display.", {
      exact: false,
    });
    await expect(fallback).toBeVisible();
    await expect(begin).toBeDisabled();
    await page
      .getByRole("button", { name: "Enter fullscreen", exact: true })
      .click();
    await background.check();
    await expect(begin).toBeDisabled();
    await fallback.check();
    await expect(begin).toBeEnabled();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    await page.screenshot({
      path: "artifacts/exam-readiness-mobile.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({
      path: "artifacts/exam-readiness-desktop.png",
      fullPage: true,
    });
    console.log(
      JSON.stringify({
        stage:
          "pre-exam multiple displays, live disconnect, permission revocation/retry, real fullscreen exit, background confirmation reset, explicit unsupported-display confirmation and responsive UI; no timer started",
        passed: true,
      }),
    );
  } finally {
    await page.evaluate(async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      if (window.__realPermissionsQuery)
        navigator.permissions.query = window.__realPermissionsQuery;
      if (window.__realGetScreenDetails)
        window.getScreenDetails = window.__realGetScreenDetails;
    });
    await page.unroute(url);
  }
}
