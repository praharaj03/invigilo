import "server-only";
import type { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { identity } from "@/lib/auth";
import { json } from "../http";
export async function handleCompatibility(req: NextRequest, p: string[]) {
  if (p.length !== 1 || req.method !== "GET") return;
  await identity();
  if (req.nextUrl.searchParams.get("download") === "true") {
    const bytes = randomBytes(262144);
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  }
  return json({ online: true, at: new Date().toISOString() });
}
