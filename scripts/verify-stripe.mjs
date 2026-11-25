// Real Stripe test-mode billing, isolated app data, and exact tagged-account cleanup.
import nextEnv from "@next/env";
import { randomUUID } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { createServer } from "node:net";
import { mkdir } from "node:fs/promises";
import Stripe from "stripe";
import { MongoClient } from "mongodb";
import { createClerkClient } from "@clerk/backend";
import { chromium, expect } from "@playwright/test";
import { clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";
import { DATABASE_INDEXES } from "../src/lib/database-indexes.ts";
nextEnv.loadEnvConfig(process.cwd());
if (
  !process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ||
  !process.env.CLERK_SECRET_KEY?.startsWith("sk_test_")
)
  throw new Error(
    "Only development Clerk and Stripe test keys may run this workflow.",
  );
if (
  !process.env.STRIPE_PRO_PRICE_ID ||
  !process.env.STRIPE_PRO_ANNUAL_PRICE_ID ||
  !process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith("pk_test_") ||
  !process.env.STRIPE_WEBHOOK_SECRET
)
  throw new Error("Run npm run stripe:setup first.");
const run = "invigilo-stripe-" + randomUUID().slice(0, 8);
const databaseName =
  "invigilo_verify_" + randomUUID().replaceAll("-", "").slice(0, 16);
const port = await new Promise((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});
const base = "http://localhost:" + port;
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  timeout: 20000,
  maxNetworkRetries: 1,
});
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const mongo = new MongoClient(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 8000,
});
const users = [];
const customers = new Set();
const sessions = new Set();
const subscriptions = new Set();
let browser, server, listener;
let logs = "";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function stop(child) {
  if (child && child.exitCode === null) {
    child.kill();
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      pause(3000),
    ]);
  }
}
function collect(child) {
  for (const stream of [child.stdout, child.stderr]) {
    let pending = "";
    const append = (text) => {
      logs = (logs + text.replace(/whsec_[A-Za-z0-9]+/g, "[redacted]")).slice(
        -12000,
      );
    };
    stream.on("data", (chunk) => {
      pending += chunk.toString();
      const end = pending.lastIndexOf("\n");
      if (end >= 0) {
        append(pending.slice(0, end + 1));
        pending = pending.slice(end + 1);
      }
    });
    stream.on("end", () => append(pending));
  }
}
async function until(action, message, timeout = 45000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await action()) return;
    await pause(400);
  }
  throw new Error(message);
}
async function api(page, path, method = "GET", data) {
  const response = await page.request.fetch(base + path, { method, data });
  const value = await response.json();
  if (!response.ok())
    throw new Error(
      path + " returned " + response.status() + ": " + value.error,
    );
  return value;
}
async function fillCard(page, number) {
  let paymentFrame;
  await until(
    async () => {
      for (const frame of page.frames()) {
        const cardTab = frame.getByRole("tab", { name: "Card", exact: true });
        if (await cardTab.isVisible().catch(() => false)) await cardTab.click();
        const input = frame.locator('input[name="number"]');
        if (await input.isVisible().catch(() => false)) {
          paymentFrame = frame;
          return true;
        }
      }
      return false;
    },
    "The custom checkout did not display secure card fields.",
    45000,
  );
  const country = paymentFrame.locator('select[name="country"]');
  if (await country.isVisible().catch(() => false))
    await country.selectOption("US");
  await paymentFrame.locator('input[name="number"]').fill(number);
  await paymentFrame.locator('input[name="expiry"]').fill("12/30");
  await paymentFrame.locator('input[name="cvc"]').fill("123");
  const postal = paymentFrame.locator('input[name="postalCode"]');
  if (await postal.isVisible().catch(() => false)) await postal.fill("12345");
}
try {
  await mkdir("artifacts", { recursive: true });
  await mongo.connect();
  const database = mongo.db(databaseName);
  for (const [name, indexes] of Object.entries(DATABASE_INDEXES))
    await database.collection(name).createIndexes(indexes);
  const env = {
    ...process.env,
    MONGODB_DB: databaseName,
    NEXT_PUBLIC_APP_URL: base,
    NEXT_TEST_DIST: process.env.NEXT_TEST_DIST || ".next",
    STRIPE_TAX_ENABLED: "false",
    MONGODB_AUTO_INDEXES: "false",
    COPYLEAKS_EMAIL: "",
    COPYLEAKS_API_KEY: "",
  };
  let executable = "stripe";
  const args = [
    "listen",
    "--latest",
    "--forward-to",
    base + "/api/billing/webhook",
    "--events",
    "customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,checkout.session.completed,invoice.paid,invoice.payment_failed,charge.refunded,charge.dispute.created,radar.early_fraud_warning.created",
  ];
  if (process.platform === "win32") {
    const launcher = execFileSync("where.exe", ["stripe"], {
      encoding: "utf8",
      windowsHide: true,
    })
      .split(/\r?\n/)
      .find((value) => value.endsWith(".cmd"));
    if (!launcher)
      throw new Error(
        "Stripe CLI is required for signed live webhook forwarding.",
      );
    args.unshift(
      join(
        dirname(launcher),
        "node_modules",
        "@stripe",
        "cli",
        "bin",
        "shim.js",
      ),
    );
    executable = process.execPath;
  }
  listener = spawn(executable, args, {
    env: { ...env, STRIPE_API_KEY: process.env.STRIPE_SECRET_KEY },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let listenerReady = false;
  let listenerGreeting = "";
  for (const stream of [listener.stdout, listener.stderr])
    stream.on("data", (chunk) => {
      listenerGreeting = (listenerGreeting + chunk.toString()).slice(-4000);
      const secret = listenerGreeting.match(/whsec_[A-Za-z0-9]+/)?.[0];
      if (/Ready!/.test(listenerGreeting) && secret) {
        env.STRIPE_WEBHOOK_SECRET = secret;
        listenerReady = true;
      }
    });
  collect(listener);
  await until(
    () => listenerReady,
    "Stripe webhook forwarding did not become ready.",
    30000,
  );
  server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "0.0.0.0",
      "--port",
      String(port),
    ],
    { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  collect(server);
  await until(async () => {
    try {
      return (await fetch(base)).ok;
    } catch {
      return false;
    }
  }, "Billing verification server did not start.");
  await clerkSetup();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  async function login(role) {
    const email = run + "-" + role + "+clerk_test@example.com";
    const password = randomUUID() + "-Aa1!";
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await setupClerkTestingToken({ page });
    await page.goto(base + "/sign-up", { waitUntil: "domcontentloaded" });
    await page.getByLabel("Your name").fill("E2E " + role + " " + run);
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    await page.getByLabel("Verification code").fill("424242");
    await page
      .getByRole("button", { name: "Verify & continue", exact: true })
      .click();
    await page.waitForURL("**/workspace", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    const user = (await clerk.users.getUserList({ emailAddress: [email] }))
      .data[0];
    if (!user) throw new Error("Reserved Stripe verification user not found.");
    users.push(user.id);
    await clerk.users.updateUserMetadata(user.id, {
      privateMetadata: { invigiloE2E: run },
    });
    await page
      .getByRole("button", {
        name: role === "teacher" ? "I’m a teacher" : "I’m a student",
      })
      .click({ timeout: 30000 });
    await expect(
      page.getByRole("heading", { name: /Good to see you/ }),
    ).toBeVisible({ timeout: 30000 });
    console.log(
      JSON.stringify({
        stage: "billing " + role + " signup and onboarding",
        passed: true,
      }),
    );
    return { user, page };
  }
  const teacher = await login("teacher");
  const initial = await api(teacher.page, "/api/billing");
  expect(initial.pro).toBe(false);
  expect(initial.prices.map((value) => value.amount)).toEqual([1900, 19000]);
  const first = await api(teacher.page, "/api/billing/checkout", "POST", {
    interval: "month",
  });
  expect(first.kind).toBe("subscription");
  expect(typeof first.clientSecret === "string").toBe(true);
  expect(first.url).toBeUndefined();
  const again = await api(teacher.page, "/api/billing/checkout", "POST", {
    interval: "month",
  });
  expect(again.clientSecret === first.clientSecret).toBe(true);
  let account = await database
    .collection("billingAccounts")
    .findOne({ userId: teacher.user.id });
  customers.add(account.customerId);
  sessions.add(account.pending.sessionId);
  const monthly = await stripe.checkout.sessions.listLineItems(
    account.pending.sessionId,
  );
  expect(monthly.data[0].price.id).toBe(process.env.STRIPE_PRO_PRICE_ID);
  await api(teacher.page, "/api/billing/checkout", "POST", {
    interval: "year",
  });
  account = await database
    .collection("billingAccounts")
    .findOne({ userId: teacher.user.id });
  sessions.add(account.pending.sessionId);
  const annual = await stripe.checkout.sessions.listLineItems(
    account.pending.sessionId,
  );
  expect(annual.data[0].price.id).toBe(process.env.STRIPE_PRO_ANNUAL_PRICE_ID);
  expect((await api(teacher.page, "/api/billing")).pro).toBe(false);
  await teacher.page.goto(base + "/workspace/billing?checkout=complete", {
    waitUntil: "domcontentloaded",
  });
  await expect(
    teacher.page.getByRole("heading", {
      name: "Pay only for saved recordings.",
    }),
  ).toBeVisible();
  expect((await api(teacher.page, "/api/billing")).pro).toBe(false);
  console.log(
    JSON.stringify({
      stage:
        "real monthly/annual Elements sessions, duplicate-session reuse, and return URL cannot activate recording",
      passed: true,
    }),
  );
  await teacher.page
    .getByRole("button", { name: "Subscribe for recording", exact: true })
    .click();
  await fillCard(teacher.page, "4000000000000002");
  await teacher.page
    .getByRole("checkbox", { name: /I agree to a recurring subscription/ })
    .check();
  await teacher.page.getByRole("button", { name: /^Subscribe ·/ }).click();
  await expect(
    teacher.page.locator(".custom-payment-form [role=alert]"),
  ).toContainText(/declined|failed/i, { timeout: 30000 });
  expect((await api(teacher.page, "/api/billing")).pro).toBe(false);
  const retryAccount = await database
    .collection("billingAccounts")
    .findOne({ userId: teacher.user.id });
  sessions.add(retryAccount.pending.sessionId);
  await teacher.page
    .getByRole("button", { name: "Back to plans", exact: true })
    .click();
  await teacher.page
    .getByRole("button", { name: "Subscribe for recording", exact: true })
    .click();
  await fillCard(teacher.page, "4242424242424242");
  expect(
    (
      await database
        .collection("billingAccounts")
        .findOne({ userId: teacher.user.id })
    ).pending.sessionId,
  ).toBe(retryAccount.pending.sessionId);
  expect(new URL(teacher.page.url()).origin).toBe(base);
  const paymentFrame = teacher.page
    .frames()
    .find((frame) => frame.url().includes("elements-inner-payment"));
  const paymentBounds = await teacher.page
    .locator(".billing-payment-element")
    .boundingBox();
  expect(paymentBounds.width).toBeGreaterThan(400);
  if (paymentFrame) {
    const frameBounds = await (await paymentFrame.frameElement()).boundingBox();
    console.log(
      JSON.stringify({
        stage: "custom payment layout",
        containerWidth: paymentBounds.width,
        iframeWidth: frameBounds?.width,
      }),
    );
  }
  await teacher.page.screenshot({
    path: "artifacts/custom-checkout-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await teacher.page.setViewportSize({ width: 390, height: 844 });
  await expect(teacher.page.locator("aside.sidebar")).not.toBeInViewport();
  for (const frame of teacher.page.frames()) {
    const numberInput = frame.locator('input[name="number"]');
    if (await numberInput.isVisible().catch(() => false)) {
      await expect
        .poll(async () => {
          const box = await (await frame.frameElement()).boundingBox();
          const root = await teacher.page
            .locator(".billing-payment-element")
            .boundingBox();
          return Math.abs((box?.width || 0) - (root?.width || 0));
        })
        .toBeLessThan(12);
      break;
    }
  }
  expect(
    await teacher.page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await teacher.page.screenshot({
    path: "artifacts/custom-checkout-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await teacher.page
    .getByRole("checkbox", { name: /I agree to a recurring subscription/ })
    .check();
  await teacher.page.getByRole("button", { name: /^Subscribe ·/ }).click();
  await until(
    async () => (await api(teacher.page, "/api/billing")).pro,
    "Signed subscription/invoice webhooks did not activate recording.",
  );
  const record = await database
    .collection("subscriptions")
    .findOne({ userId: teacher.user.id });
  const subscription = await stripe.subscriptions.retrieve(
    record.subscriptionId,
  );
  subscriptions.add(subscription.id);
  await teacher.page.setViewportSize({ width: 1440, height: 1000 });
  await teacher.page.goto(base + "/workspace/billing", {
    waitUntil: "domcontentloaded",
  });
  await teacher.page
    .getByRole("button", { name: "Manage subscription", exact: true })
    .click();
  await expect(
    teacher.page.getByRole("heading", { name: "Payment method", exact: true }),
  ).toBeVisible();
  await teacher.page
    .getByRole("button", { name: "Update payment method", exact: true })
    .click();
  await fillCard(teacher.page, "5555555555554444");
  await teacher.page
    .getByRole("checkbox", { name: /I authorize this payment method/ })
    .check();
  await teacher.page
    .getByRole("button", { name: "Save payment method", exact: true })
    .click();
  await until(
    async () =>
      (await api(teacher.page, "/api/billing/management")).paymentMethod
        ?.last4 === "4444",
    "Custom payment method form did not update the owned account.",
  );
  const updatedSubscription = await stripe.subscriptions.retrieve(
    subscription.id,
  );
  const method = {
    id:
      typeof updatedSubscription.default_payment_method === "string"
        ? updatedSubscription.default_payment_method
        : updatedSubscription.default_payment_method.id,
  };
  console.log(
    JSON.stringify({
      stage:
        "in-app Elements checkout, declined payment recovery, same-session retry, real test payment and custom saved-method update",
      passed: true,
    }),
  );
  const invoices = await api(teacher.page, "/api/billing/invoices?limit=1");
  expect(invoices.items[0].status).toBe("paid");
  expect(invoices.items[0].amountPaid).toBe(1900);
  expect(invoices.items[0].downloadUrl).toBeTruthy();
  expect(
    (
      await teacher.page.request.get(base + "/api/billing/invoices?limit=101")
    ).status(),
  ).toBe(400);
  expect(
    (
      await teacher.page.request.post(base + "/api/billing/checkout", {
        data: { interval: "year" },
      })
    ).status(),
  ).toBe(409);
  expect(
    (await teacher.page.request.post(base + "/api/billing/portal")).status(),
  ).toBe(410);
  await teacher.page.goto(base + "/workspace/billing", {
    waitUntil: "domcontentloaded",
  });
  await teacher.page
    .getByRole("button", { name: "View invoices", exact: true })
    .click();
  await expect(
    teacher.page
      .getByRole("link", { name: "Download PDF", exact: true })
      .first(),
  ).toBeVisible();
  await teacher.page
    .getByRole("button", { name: "View invoice", exact: true })
    .first()
    .click();
  await expect(
    teacher.page.getByRole("dialog", { name: "Invoice details" }),
  ).toBeVisible();
  await teacher.page
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  expect(
    await teacher.page
      .locator(
        'a[href*="checkout.stripe.com"],a[href*="billing.stripe.com"],a[href*="invoice.stripe.com"]',
      )
      .count(),
  ).toBe(0);
  await teacher.page.screenshot({
    path: "artifacts/stripe-billing-desktop.png",
    fullPage: true,
  });
  await teacher.page.setViewportSize({ width: 390, height: 844 });
  expect(
    await teacher.page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await teacher.page.screenshot({
    path: "artifacts/stripe-billing-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  const student = await login("student");
  expect(
    (await student.page.request.get(base + "/api/billing/invoices")).status(),
  ).toBe(403);
  console.log(
    JSON.stringify({
      stage:
        "signed webhook activation, custom invoice view/PDF, hosted-portal removal, duplicate-billing denial, mobile UI and student denial",
      passed: true,
    }),
  );
  await teacher.page.setViewportSize({ width: 1440, height: 1000 });
  await teacher.page
    .getByRole("button", { name: "Manage subscription", exact: true })
    .click();
  await teacher.page
    .getByRole("button", { name: "Cancel renewal", exact: true })
    .click();
  await expect(
    teacher.page.getByRole("dialog", { name: "Stop subscription renewal?" }),
  ).toBeVisible();
  await teacher.page
    .getByRole("button", { name: "Confirm cancellation", exact: true })
    .click();
  await expect(
    teacher.page.getByRole("button", { name: "Resume renewal", exact: true }),
  ).toBeVisible();
  expect(
    (await stripe.subscriptions.retrieve(subscription.id)).cancel_at_period_end,
  ).toBe(true);
  await api(teacher.page, "/api/billing/refresh", "POST");
  expect((await api(teacher.page, "/api/billing")).pro).toBe(true);
  await teacher.page
    .getByRole("button", { name: "Resume renewal", exact: true })
    .click();
  await expect(
    teacher.page.getByRole("button", { name: "Cancel renewal", exact: true }),
  ).toBeVisible();
  expect(
    (await stripe.subscriptions.retrieve(subscription.id)).cancel_at_period_end,
  ).toBe(false);
  console.log(
    JSON.stringify({
      stage:
        "custom cancellation confirmation, access through paid period and renewal resume",
      passed: true,
    }),
  );
  await stripe.subscriptions.cancel(subscription.id);
  await until(
    async () => !(await api(teacher.page, "/api/billing")).pro,
    "Cancellation webhook did not revoke new recording access.",
  );
  const annualSubscription = await stripe.subscriptions.create({
    customer: account.customerId,
    items: [{ price: process.env.STRIPE_PRO_ANNUAL_PRICE_ID }],
    default_payment_method: method.id,
    payment_behavior: "error_if_incomplete",
    metadata: { invigiloE2E: run },
  });
  subscriptions.add(annualSubscription.id);
  await until(
    async () => (await api(teacher.page, "/api/billing")).pro,
    "Annual test subscription did not activate recording.",
  );
  const payments = await stripe.invoicePayments.list({
    invoice:
      typeof annualSubscription.latest_invoice === "string"
        ? annualSubscription.latest_invoice
        : annualSubscription.latest_invoice.id,
    limit: 10,
  });
  const paymentIntent = payments.data[0].payment.payment_intent;
  await stripe.refunds.create({
    payment_intent:
      typeof paymentIntent === "string" ? paymentIntent : paymentIntent.id,
    metadata: { invigiloE2E: run },
  });
  await until(
    async () => (await api(teacher.page, "/api/billing")).riskHold,
    "Refund webhook did not persist a billing review hold.",
  );
  await api(teacher.page, "/api/billing/refresh", "POST");
  expect((await api(teacher.page, "/api/billing")).pro).toBe(false);
  console.log(
    JSON.stringify({
      stage:
        "paid-period cancellation, immediate cancellation, annual entitlement and refund hold surviving reconciliation",
      passed: true,
    }),
  );
} catch (error) {
  for (const context of browser?.contexts() || [])
    for (const page of context.pages()) {
      await page
        .screenshot({
          path:
            "artifacts/stripe-failure-" +
            browser.contexts().indexOf(context) +
            ".png",
          fullPage: true,
        })
        .catch(() => {});
      console.error(
        JSON.stringify({
          page: new URL(page.url()).pathname,
          alerts: await page
            .locator("[role=alert]")
            .allTextContents()
            .catch(() => []),
        }),
      );
    }
  console.error(
    String(error.message)
      .split("\nCall log:")[0]
      .replace(/(?:sk|rk|pk)_(?:test|live)_[A-Za-z0-9]+/g, "[redacted]"),
  );
  console.error(logs);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await stop(listener);
  await stop(server);
  try {
    const database = mongo.db(databaseName);
    for (const role of ["teacher", "student"]) {
      const matches = await clerk.users.getUserList({
        emailAddress: [run + "-" + role + "+clerk_test@example.com"],
      });
      for (const user of matches.data)
        if (
          user.privateMetadata.invigiloE2E === run ||
          user.unsafeMetadata.displayName === "E2E " + role + " " + run
        ) {
          if (!users.includes(user.id)) users.push(user.id);
        }
    }
    for (const userId of users) {
      const account = await database
        .collection("billingAccounts")
        .findOne({ userId });
      if (account) {
        customers.add(account.customerId);
        if (account.pending?.sessionId) sessions.add(account.pending.sessionId);
      }
      const user = await clerk.users.getUser(userId);
      const email = user.emailAddresses[0]?.emailAddress;
      if (email?.startsWith(run + "-")) {
        const candidates = await stripe.customers.list({ email, limit: 100 });
        for (const customer of candidates.data)
          if (
            customer.metadata.invigiloUserId === userId ||
            customer.metadata.invigiloE2E === run
          )
            customers.add(customer.id);
      }
    }
    for (const id of sessions) {
      const session = await stripe.checkout.sessions.retrieve(id);
      if (session.status === "open") await stripe.checkout.sessions.expire(id);
    }
    for (const id of subscriptions) {
      const subscription = await stripe.subscriptions.retrieve(id);
      if (subscription.status !== "canceled")
        await stripe.subscriptions.cancel(id);
    }
    for (const id of customers) {
      const customer = await stripe.customers.retrieve(id);
      if (
        !customer.deleted &&
        (customer.metadata.invigiloE2E === run ||
          users.includes(customer.metadata.invigiloUserId))
      )
        await stripe.customers.del(id);
      else if (!customer.deleted)
        throw new Error("Unexpected Stripe customer ownership during cleanup.");
    }
    for (const id of users) {
      const user = await clerk.users.getUser(id);
      if (
        user.privateMetadata.invigiloE2E !== run &&
        !["teacher", "student"].some(
          (role) =>
            user.unsafeMetadata.displayName === "E2E " + role + " " + run,
        )
      )
        throw new Error("Unexpected Clerk cleanup owner.");
      await clerk.users.deleteUser(id);
    }
    if (!databaseName.startsWith("invigilo_verify_"))
      throw new Error("Unexpected verification database.");
    const collections = await database
      .listCollections({}, { nameOnly: true })
      .toArray();
    for (const collection of collections) {
      if (
        ![
          "profiles",
          "subscriptions",
          "billingAccounts",
          "billingAlerts",
        ].includes(collection.name) &&
        (await database.collection(collection.name).countDocuments({}))
      )
        throw new Error("Unexpected records; retaining isolated database.");
    }
    await database.dropDatabase();
    console.log(
      JSON.stringify({
        cleanup:
          "Removed exact tagged Clerk users, isolated app database and Stripe customers; expired Checkout sessions and canceled test subscriptions. Stripe retains test payment/invoice history.",
        database: databaseName,
      }),
    );
  } catch (error) {
    console.error("Billing cleanup incomplete: " + error.message);
    process.exitCode = 1;
  }
  await mongo.close();
}
