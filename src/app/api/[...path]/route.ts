import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api-error";
import { respond } from "@/server/http";
import { handleAccounts } from "@/server/api/accounts";
import { handleExams } from "@/server/api/exams";
import { handleJoin } from "@/server/api/join";
import { handleAttempts } from "@/server/api/attempts";
import { handleFiles } from "@/server/api/files";
import { handleBilling } from "@/server/api/billing";
import { handleMonitoring } from "@/server/api/monitoring";
import { handleRecordings } from "@/server/api/recordings";
import { handleCompatibility } from "@/server/api/compatibility";
import { handleReviews } from "@/server/api/reviews";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const handlers = {
  session: handleAccounts,
  profile: handleAccounts,
  exams: handleExams,
  join: handleJoin,
  attempts: handleAttempts,
  files: handleFiles,
  billing: handleBilling,
  monitoring: handleMonitoring,
  recordings: handleRecordings,
  compatibility: handleCompatibility,
  reviews: handleReviews,
};
async function dispatch(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return respond(req, async () => {
    const path = (await params).path;
    const handler = Object.hasOwn(handlers, path[0])
      ? handlers[path[0] as keyof typeof handlers]
      : undefined;
    const response = handler ? await handler(req, path) : undefined;
    if (!response) throw new ApiError(404, "Endpoint not found.");
    return response;
  });
}
export const GET = dispatch;
export const POST = dispatch;
export const PATCH = dispatch;
