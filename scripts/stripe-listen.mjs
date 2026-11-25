import nextEnv from "@next/env";
import { spawn, execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_"))
  throw new Error("Local webhook forwarding requires a test key.");
const origin = new URL(
  process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
);
if (!["localhost", "127.0.0.1"].includes(origin.hostname))
  throw new Error("This local helper only forwards to localhost.");
const args = [
  "listen",
  "--latest",
  "--forward-to",
  origin.origin + "/api/billing/webhook",
  "--events",
  "customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,checkout.session.completed,checkout.session.async_payment_succeeded,invoice.paid,invoice.payment_failed,charge.refunded,charge.dispute.created,radar.early_fraud_warning.created",
];
let executable = "stripe";
if (process.platform === "win32") {
  const launcher = execFileSync("where.exe", ["stripe"], {
    encoding: "utf8",
    windowsHide: true,
  })
    .split(/\r?\n/)
    .find((value) => value.endsWith(".cmd"));
  if (!launcher) throw new Error("Install the Stripe CLI first.");
  args.unshift(
    join(dirname(launcher), "node_modules", "@stripe", "cli", "bin", "shim.js"),
  );
  executable = process.execPath;
}
const child = spawn(executable, args, {
  env: { ...process.env, STRIPE_API_KEY: process.env.STRIPE_SECRET_KEY },
  windowsHide: true,
  stdio: ["inherit", "pipe", "pipe"],
});
for (const stream of [child.stdout, child.stderr]) {
  let pending = "";
  const print = (text) => {
    const secret = text.match(/whsec_[A-Za-z0-9]+/)?.[0];
    if (secret && secret !== process.env.STRIPE_WEBHOOK_SECRET)
      console.error(
        "The local relay signing secret differs from server configuration. Run npm run stripe:setup, then restart the app and relay.",
      );
    process.stdout.write(
      text.replace(/whsec_[A-Za-z0-9]+/g, "[signing secret redacted]"),
    );
  };
  stream.on("data", (chunk) => {
    pending += chunk.toString();
    const end = pending.lastIndexOf("\n");
    if (end >= 0) {
      print(pending.slice(0, end + 1));
      pending = pending.slice(end + 1);
    }
  });
  stream.on("end", () => print(pending));
}
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code || 0;
});
