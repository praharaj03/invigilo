import nextEnv from "@next/env";
import { createClerkClient } from "@clerk/backend";
import { MongoClient } from "mongodb";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_"))
  throw new Error("Development instances only.");
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const mongo = new MongoClient(process.env.MONGODB_URI);
await mongo.connect();
try {
  const db = mongo.db(process.env.MONGODB_DB || "invigilo");
  const users = await clerk.users.getUserList({
    query: "invigilo-e2e-",
    limit: 100,
  });
  let removed = 0;
  for (const user of users.data) {
    if (
      typeof user.privateMetadata.invigiloE2E !== "string" ||
      !user.privateMetadata.invigiloE2E.startsWith("invigilo-e2e-") ||
      !user.emailAddresses.every((e) => e.emailAddress.includes("+clerk_test@"))
    )
      continue;
    const exams = await db
      .collection("exams")
      .find({ ownerId: user.id })
      .toArray();
    await db
      .collection("attempts")
      .deleteMany({
        $or: [
          { studentId: user.id },
          { examId: { $in: exams.map((e) => e.id) } },
        ],
      });
    await db.collection("exams").deleteMany({ ownerId: user.id });
    await db.collection("profiles").deleteMany({ id: user.id });
    await clerk.users.deleteUser(user.id);
    removed++;
  }
  console.log(JSON.stringify({ removedMarkedTestUsers: removed }));
} finally {
  await mongo.close();
}
