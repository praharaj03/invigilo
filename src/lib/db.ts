import "server-only";
import { MongoClient } from "mongodb";
import { databaseOptions } from "@/server/settings";
import { DATABASE_INDEXES } from "./database-indexes";
const globalDb = globalThis as unknown as {
  mongo?: Promise<MongoClient>;
  indexes?: Promise<void>;
};
export async function db() {
  if (!process.env.MONGODB_URI)
    throw new Error(
      "MongoDB is not configured. Add MONGODB_URI to .env.local.",
    );
  if (!globalDb.mongo) {
    const client = new MongoClient(process.env.MONGODB_URI, databaseOptions());
    globalDb.mongo = client.connect().catch(async (error) => {
      globalDb.mongo = undefined;
      await client.close().catch(() => {});
      throw error;
    });
  }
  const database = (await globalDb.mongo).db(
    process.env.MONGODB_DB || "invigilo",
  );
  if (process.env.MONGODB_AUTO_INDEXES !== "false") {
    globalDb.indexes ??= (async () => {
      // Reserve at most one pool connection for cold-start index work. The
      // configured pool can be smaller than the number of collections.
      for (const [name, indexes] of Object.entries(DATABASE_INDEXES))
        await database.collection(name).createIndexes(indexes);
    })().catch((error) => {
      globalDb.indexes = undefined;
      throw error;
    });
    await globalDb.indexes;
  }
  return database;
}
