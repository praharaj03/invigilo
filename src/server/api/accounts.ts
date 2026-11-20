import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/auth";
import { json, body } from "../http";
import { identity, clerkDetails } from "@/lib/auth";
import type { Profile } from "@/lib/types";

export async function handleAccounts(req: NextRequest, p: string[]) {
  const method = req.method;
  if (p[0] === "session" && method === "GET") {
    const id = await identity();
    return json({
      profile: await (
        await db()
      )
        .collection<Profile>("profiles")
        .findOne({ id }, { projection: { _id: 0 } }),
    });
  }
  if (p[0] === "profile" && method === "POST") {
    const id = await identity();
    const { role } = z
      .object({ role: z.enum(["teacher", "student"]) })
      .parse(await body(req));
    const details = await clerkDetails();
    const collection = (await db()).collection<Profile>("profiles");
    await collection.updateOne(
      { id },
      { $setOnInsert: { id, role, ...details } },
      { upsert: true },
    );
    return json(await collection.findOne({ id }, { projection: { _id: 0 } }));
  }
}
