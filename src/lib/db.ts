import "server-only";
import { MongoClient } from "mongodb";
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
    const client = new MongoClient(process.env.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    globalDb.mongo = client.connect().catch(async (error) => {
      globalDb.mongo = undefined;
      await client.close().catch(() => {});
      throw error;
    });
  }
  const database = (await globalDb.mongo).db(
    process.env.MONGODB_DB || "invigilo",
  );
  globalDb.indexes ??= (async () => {
    await Promise.all([
      database.collection("profiles").createIndex({ id: 1 }, { unique: true }),
      database.collection("exams").createIndex({ id: 1 }, { unique: true }),
      database.collection("exams").createIndex({ code: 1 }, { unique: true }),
      database.collection("exams").createIndex({ ownerId: 1, createdAt: -1 }),
      database.collection("exams").createIndex({ "questions.image": 1 }),
      database.collection("attempts").createIndex({ id: 1 }, { unique: true }),
      database
        .collection("attempts")
        .createIndex({ examId: 1, studentId: 1 }, { unique: true }),
      database
        .collection("attempts")
        .createIndex({ studentId: 1, startedAt: -1 }),
      database.collection("attempts").createIndex({ examId: 1, startedAt: -1 }),
      database.collection("attempts").createIndex({ examId: 1, status: 1 }),
      database.collection("files").createIndex({ id: 1 }, { unique: true }),
    ]);
  })().catch((error) => {
    globalDb.indexes = undefined;
    throw error;
  });
  await globalDb.indexes;
  return database;
}
