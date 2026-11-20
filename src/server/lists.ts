import "server-only";
import type { Filter } from "mongodb";
import { ApiError } from "@/lib/api-error";
import { listSearch, literalSearch, type PageOptions } from "@/lib/pagination";
import type { Exam } from "@/lib/types";

export function cursorFilter(
  field: "createdAt" | "startedAt",
  { cursor }: PageOptions,
) {
  if (!cursor) return {};
  return {
    $or: [
      { [field]: { $lt: cursor.at } },
      { [field]: cursor.at, id: { $lt: cursor.id } },
    ],
  };
}
export function examFilter(
  ownerId: string,
  params: URLSearchParams,
): Filter<Exam> {
  const q = listSearch(params);
  const status = params.get("status") || "All exams";
  const now = new Date().toISOString();
  const states: Record<string, Filter<Exam>> = {
    "All exams": {},
    Draft: { status: "draft" },
    Scheduled: { status: "published", startsAt: { $gt: now } },
    Live: {
      status: "published",
      startsAt: { $lte: now },
      endsAt: { $gte: now },
    },
    Completed: { status: "published", endsAt: { $lt: now } },
  };
  if (!Object.hasOwn(states, status))
    throw new ApiError(400, "Invalid exam status filter.");
  return {
    ownerId,
    ...states[status],
    ...(q
      ? {
          $or: [
            { title: literalSearch(q) },
            { subject: literalSearch(q) },
            { code: literalSearch(q) },
          ],
        }
      : {}),
  };
}
