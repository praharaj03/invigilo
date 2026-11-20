import nextEnv from "@next/env";
import { MongoClient } from "mongodb";
import { DATABASE_INDEXES } from "../src/lib/database-indexes.ts";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
const client = new MongoClient(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 8000,
});
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "invigilo");
  for (const [collection, indexes] of Object.entries(DATABASE_INDEXES)) {
    await db.collection(collection).createIndexes(indexes);
    console.log(JSON.stringify({ collection, ensuredIndexes: indexes.length }));
  }
} finally {
  await client.close();
}
