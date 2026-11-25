// Test-mode only. Creates the reusable recording catalog, never a charge.
import nextEnv from "@next/env";
import Stripe from "stripe";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_"))
  throw new Error(
    "This setup command requires a Stripe test key in ignored .env.local.",
  );
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  timeout: 20000,
  maxNetworkRetries: 1,
});
const tag = "invigilo-recording-v1";
const products = await stripe.products.search({
  query: `metadata['invigiloManaged']:'${tag}'`,
  limit: 10,
});
if (products.data.length > 1)
  throw new Error(
    "Multiple managed recording products exist; review the catalog first.",
  );
const product =
  products.data[0] ||
  (await stripe.products.create(
    {
      name: "Invigilo Pro — saved video recordings",
      description:
        "Teacher subscription for private exam video storage. Core exams and student access remain free. Per-attempt recording quota applies.",
      metadata: { invigiloManaged: tag },
    },
    { idempotencyKey: `${tag}-product` },
  ));
const prices = {};
for (const [interval, amount] of [
  ["month", 1900],
  ["year", 19000],
]) {
  const lookup = `${tag}-usd-${interval}`;
  const existing = await stripe.prices.list({
    lookup_keys: [lookup],
    active: true,
    limit: 2,
  });
  const price =
    existing.data[0] ||
    (await stripe.prices.create(
      {
        product: product.id,
        currency: "usd",
        unit_amount: amount,
        recurring: { interval },
        tax_behavior: "exclusive",
        lookup_key: lookup,
        metadata: { invigiloManaged: tag },
      },
      { idempotencyKey: lookup },
    ));
  if (
    price.product !== product.id ||
    price.unit_amount !== amount ||
    price.currency !== "usd" ||
    price.recurring?.interval !== interval
  )
    throw new Error(
      "An existing price differs from the standard recording plan. Review it before continuing.",
    );
  prices[interval] = price.id;
}
const configurations = await stripe.billingPortal.configurations.list({
  active: true,
  limit: 100,
});
const portal =
  configurations.data.find(
    (value) => value.metadata?.invigiloManaged === tag,
  ) ||
  (await stripe.billingPortal.configurations.create(
    {
      business_profile: {
        headline: "Manage your Invigilo recording subscription",
      },
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
        subscription_update: {
          enabled: true,
          default_allowed_updates: ["price"],
          proration_behavior: "create_prorations",
          products: [{ product: product.id, prices: Object.values(prices) }],
        },
      },
      metadata: { invigiloManaged: tag },
    },
    { idempotencyKey: `${tag}-portal` },
  ));
let config = readFileSync(".env.local", "utf8");
function set(name, value) {
  const pattern = new RegExp(`^${name}=.*$`, "m");
  config = pattern.test(config)
    ? config.replace(pattern, `${name}=${value}`)
    : `${config.trimEnd()}\n${name}=${value}\n`;
}
set("STRIPE_PRO_PRICE_ID", prices.month);
set("STRIPE_PRO_ANNUAL_PRICE_ID", prices.year);
set("STRIPE_PORTAL_CONFIGURATION_ID", portal.id);
set("STRIPE_TAX_ENABLED", "false");
if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) {
  let executable = "stripe";
  let args = ["listen", "--print-secret"];
  if (process.platform === "win32") {
    const launcher = execFileSync("where.exe", ["stripe"], {
      encoding: "utf8",
      windowsHide: true,
    })
      .split(/\r?\n/)
      .find((value) => value.endsWith(".cmd"));
    const shim =
      launcher &&
      join(
        dirname(launcher),
        "node_modules",
        "@stripe",
        "cli",
        "bin",
        "shim.js",
      );
    if (!shim || !existsSync(shim))
      throw new Error(
        "Install the Stripe CLI with npm install -g @stripe/cli first.",
      );
    executable = process.execPath;
    args = [shim, ...args];
  }
  const output = execFileSync(executable, args, {
    env: { ...process.env, STRIPE_API_KEY: process.env.STRIPE_SECRET_KEY },
    encoding: "utf8",
    windowsHide: true,
    timeout: 30000,
  });
  const secret = output.match(/whsec_[A-Za-z0-9]+/)?.[0];
  if (!secret)
    throw new Error("Stripe did not return a local webhook signing secret.");
  set("STRIPE_WEBHOOK_SECRET", secret);
}
writeFileSync(".env.local", config);
console.log(
  JSON.stringify({
    mode: "test",
    product: product.id,
    monthlyPrice: prices.month,
    annualPrice: prices.year,
    portal: portal.id,
    localConfigurationUpdated: true,
    taxEnabled: false,
    chargesCreated: 0,
  }),
);
