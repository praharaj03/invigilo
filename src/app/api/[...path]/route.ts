import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api-error";
import { respond } from "@/server/http";
import { handleAccounts } from "@/server/api/accounts";
import { handleExams } from "@/server/api/exams";
import { handleJoin } from "@/server/api/join";
import { handleAttempts } from "@/server/api/attempts";
import { handleFiles } from "@/server/api/files";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const handlers = {
  session: handleAccounts,
  profile: handleAccounts,
  exams: handleExams,
  join: handleJoin,
  attempts: handleAttempts,
  files: handleFiles,
};
async function dispatch(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return respond(req, async () => {
    const path = (await params).path;
    const handler = Object.hasOwn(handlers, path[0]) ? handlers[path[0] as keyof typeof handlers] : undefined;
    const response = handler ? await handler(req, path) : undefined;
    if (!response) throw new ApiError(404, "Endpoint not found.");
    return response;
  });
}
export const GET = dispatch;
export const POST = dispatch;
export const PATCH = dispatch;
