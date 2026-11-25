// Read-only by default. Reconciliation requires stopped app instances and an
// operator's explicit confirmation that no provider request remains unsettled.
import nextEnv from "@next/env";
import { createHash } from "node:crypto";
import { MongoClient } from "mongodb";
nextEnv.loadEnvConfig(process.cwd());
const flags = process.argv.slice(2);
if (flags.some((flag) => !["--reconcile", "--confirm-idle"].includes(flag)))
  throw new Error(
    "Use no flags to check, or --reconcile --confirm-idle after stopping every app instance and verifying no unsettled scans.",
  );
const reconcile = flags.includes("--reconcile");
if (reconcile !== flags.includes("--confirm-idle"))
  throw new Error(
    "Reconciliation requires both --reconcile and --confirm-idle.",
  );
const email = process.env.COPYLEAKS_EMAIL?.trim();
const key = process.env.COPYLEAKS_API_KEY?.trim();
if (!email || !key || !process.env.MONGODB_URI)
  throw new Error("Configure Copyleaks and MongoDB in .env.local first.");
const reserve = Number(process.env.PAID_API_CREDIT_RESERVE?.trim() || "1");
if (!Number.isSafeInteger(reserve) || reserve < 1 || reserve > 1000000)
  throw new Error("Invalid paid API credit reserve configuration.");
async function providerJson(url, init) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new Error(
      `Copyleaks request failed (HTTP ${response.status}). No scan submitted.`,
    );
  return response.json();
}
try {
  const login = await providerJson(
    "https://id.copyleaks.com/v3/account/login/api",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, key }),
    },
  );
  if (typeof login.access_token !== "string" || !login.access_token)
    throw new Error("Copyleaks did not return an access token.");
  const balance = await providerJson(
    "https://api.copyleaks.com/v2/writer-detector/credits",
    {
      headers: { Authorization: `Bearer ${login.access_token}` },
    },
  );
  if (!Number.isSafeInteger(balance.credits) || balance.credits < 0)
    throw new Error("Copyleaks returned an invalid balance.");
  const client = new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
  });
  try {
    await client.connect();
    const wallets = client
      .db(process.env.MONGODB_DB || "invigilo")
      .collection("providerCreditWallets", {
        writeConcern: { w: "majority" },
        readPreference: "primary",
      });
    const id = `copyleaks-ai:${createHash("sha256").update(email.toLowerCase()).digest("hex")}`;
    const wallet = await wallets.findOne({ id });
    if (reconcile && wallet) {
      const result = await wallets.updateOne(
        {
          id,
          state: wallet.state,
          updatedAt: wallet.updatedAt,
          token: wallet.token ?? { $exists: false },
        },
        {
          $set: {
            state: "idle",
            ceiling: balance.credits,
            providerBalance: balance.credits,
            reserve,
            updatedAt: new Date().toISOString(),
          },
          $unset: { token: "", reservedCredits: "" },
        },
      );
      if (!result.matchedCount)
        throw new Error(
          "Wallet changed during reconciliation. Stop every app instance and try again.",
        );
    }
    console.log(
      JSON.stringify({
        provider: "Copyleaks AI text",
        providerCredits: balance.credits,
        reserve,
        walletState:
          reconcile && wallet ? "idle" : wallet?.state || "not initialized",
        localCeiling:
          reconcile && wallet ? balance.credits : (wallet?.ceiling ?? null),
        reconciled: Boolean(reconcile && wallet),
        paidScansSubmitted: 0,
      }),
    );
  } finally {
    await client.close();
  }
} catch (error) {
  // Avoid printing provider response bodies, tokens or connection strings.
  console.error(
    error instanceof Error &&
      error.name === "Error" &&
      !/mongodb|mongo(server|network|parse)/i.test(error.name)
      ? error.message
      : "Credit check failed; inspect service connectivity.",
  );
  process.exitCode = 1;
}
