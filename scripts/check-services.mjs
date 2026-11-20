import nextEnv from "@next/env";
import { MongoClient } from "mongodb";
nextEnv.loadEnvConfig(process.cwd());
const checks = await Promise.allSettled([
  (async () => {
    if (!process.env.MONGODB_URI)
      return { service: "MongoDB", configured: false };
    const client = new MongoClient(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
    });
    try {
      await client.connect();
      await client.db(process.env.MONGODB_DB || "invigilo").command({ ping: 1 });
      return { service: "MongoDB", connected: true };
    } catch (error) {
      return {
        service: "MongoDB",
        connected: false,
        errorType: error.name,
        code: error.code || null,
      };
    } finally {
      await client.close();
    }
  })(),
  (async () => {
    if (!process.env.CLERK_SECRET_KEY)
      return { service: "Clerk", configured: false };
    const res = await fetch("https://api.clerk.com/v1/instance", {
      headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` },
      signal: AbortSignal.timeout(10000),
    });
    return { service: "Clerk", credentialValid: res.ok, status: res.status };
  })(),
]);
for (const check of checks)
  console.log(
    JSON.stringify(
      check.status === "fulfilled"
        ? check.value
        : {
            connected: false,
            errorType: check.reason?.name || "Network error",
          },
    ),
  );
console.log(
  JSON.stringify({
    service: "Private Blob",
    configured: !!process.env.BLOB_READ_WRITE_TOKEN,
  }),
);
