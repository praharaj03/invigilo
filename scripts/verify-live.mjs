// Runs the production build with a disposable database, preserving normal app data.
import nextEnv from "@next/env";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { DATABASE_INDEXES } from "../src/lib/database-indexes.ts";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_"))
  throw new Error("Live verification requires a Clerk development instance.");
if (process.env.NEXT_PUBLIC_DEMO_MODE !== "false")
  throw new Error(
    "Build in live mode (NEXT_PUBLIC_DEMO_MODE=false) before verification.",
  );
const dist = process.env.NEXT_TEST_DIST || ".next";
if (!existsSync(`${dist}/BUILD_ID`))
  throw new Error(`Build ${dist} before running npm run test:e2e.`);
const port = await new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on("error", reject);
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address();
    probe.close((error) => (error ? reject(error) : resolve(address.port)));
  });
});
// Atlas tiers can impose a 38-byte name limit; keep this at 31 ASCII bytes.
const database = `invigilo_verify_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
const base = `http://localhost:${port}`;
const indexClient = new MongoClient(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 8000,
});
try {
  await indexClient.connect();
  for (const [name, indexes] of Object.entries(DATABASE_INDEXES))
    await indexClient.db(database).collection(name).createIndexes(indexes);
} finally {
  await indexClient.close();
}
const env = {
  ...process.env,
  MONGODB_DB: database,
  TEST_BASE_URL: base,
  TEST_ISOLATED_RUN: "true",
  NEXT_TEST_DIST: dist,
  MONGODB_AUTO_INDEXES: "false",
  // Paid services are deliberately disabled in disposable verification runs.
  STRIPE_SECRET_KEY: "",
  STRIPE_WEBHOOK_SECRET: "",
  STRIPE_PRO_PRICE_ID: "price_invigilo_verification",
  STRIPE_PRO_ANNUAL_PRICE_ID: "",
  STRIPE_TAX_ENABLED: "false",
  COPYLEAKS_EMAIL: "",
  COPYLEAKS_API_KEY: "",
};
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "0.0.0.0",
    "--port",
    String(port),
  ],
  {
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let serverOutput = "";
let startupError;
server.on("error", (error) => {
  startupError = error;
});
for (const output of [server.stdout, server.stderr])
  output.on("data", (chunk) => {
    serverOutput = (serverOutput + chunk.toString()).slice(-12000);
  });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function run(script) {
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      env,
      windowsHide: true,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", resolve);
  });
  if (code !== 0) throw new Error(`${script} failed (exit ${code}).`);
}
try {
  const deadline = Date.now() + 30000;
  let ready = false;
  while (Date.now() < deadline) {
    if (startupError) throw startupError;
    if (server.exitCode !== null)
      throw new Error("Verification server exited during startup.");
    try {
      const response = await fetch(base, { signal: AbortSignal.timeout(2000) });
      await response.body?.cancel();
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      /* Startup can take a moment. */
    }
    await delay(300);
  }
  if (!ready) throw new Error("Verification server did not become ready.");
  console.log(
    JSON.stringify({
      verification: "isolated production workflow",
      database,
      base,
    }),
  );
  await run("scripts/live-flow-check.mjs");
  await run("scripts/browser-check.mjs");
} catch (error) {
  console.error(error.message);
  if (serverOutput) console.error(serverOutput);
  process.exitCode = 1;
} finally {
  if (server.exitCode === null) {
    await new Promise((resolve) => {
      server.once("exit", resolve);
      server.kill();
      setTimeout(resolve, 5000).unref();
    });
  }
  const mongo = new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
  });
  try {
    await mongo.connect();
    if (!database.startsWith("invigilo_verify_"))
      throw new Error("Unexpected cleanup database.");
    const db = mongo.db(database);
    const collections = await db
      .listCollections({}, { nameOnly: true })
      .toArray();
    for (const collection of collections) {
      if ((await db.collection(collection.name).countDocuments({})) !== 0)
        throw new Error(
          `Test cleanup incomplete; retained isolated database ${database}.`,
        );
    }
    await db.dropDatabase();
    console.log(
      JSON.stringify({
        cleanup: "Removed empty isolated verification database",
        database,
      }),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongo.close();
  }
}
