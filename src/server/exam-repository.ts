import "server-only";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/auth";
import { enforceTime, finalize, HEARTBEAT_TIMEOUT } from "@/lib/exam-logic";
import { examSummary } from "@/lib/exam-summary";
import type { Attempt, AttemptSummary, Exam } from "@/lib/types";
import { attemptSummary } from "@/lib/attempt-summary";
import { readPage, pageResult } from "@/lib/pagination";
import { cursorFilter, examFilter } from "./lists";
import type { FileRecord } from "./files";
export async function getExam(id: string, ownerId?: string): Promise<Exam> {
  const exam = await (
    await db()
  )
    .collection<Exam>("exams")
    .findOne(
      { id, ...(ownerId ? { ownerId } : {}) },
      { projection: { _id: 0 } },
    );
  if (!exam) throw new ApiError(404, "Exam not found.");
  return exam;
}
export async function getAttempt(
  id: string,
  studentId?: string,
): Promise<Attempt> {
  const attempt = await (
    await db()
  )
    .collection<Attempt>("attempts")
    .findOne(
      { id, ...(studentId ? { studentId } : {}) },
      { projection: { _id: 0 } },
    );
  if (!attempt) throw new ApiError(404, "Attempt not found.");
  return attempt;
}
export async function finish(
  id: string,
  exam: Exam,
  reason: string,
  terminated = false,
): Promise<Attempt> {
  const collection = (await db()).collection<Attempt>("attempts");
  for (let tries = 0; tries < 5; tries++) {
    const current = await getAttempt(id);
    if (current.status !== "active") return current;
    const final = finalize(current, exam, reason, terminated);
    const { score, ...fields } = final;
    const result = await collection.findOneAndUpdate(
      { id, status: "active", revision: current.revision },
      {
        $set: { ...fields, ...(score !== undefined ? { score } : {}) },
      },
      { returnDocument: "after", projection: { _id: 0 } },
    );
    if (result) return result;
  }
  throw new ApiError(409, "Answers are still saving. Try again.");
}
export async function checkTime(attempt: Attempt, exam: Exam) {
  const checked = enforceTime(attempt, exam);
  if (checked.status !== attempt.status)
    return finish(
      attempt.id,
      exam,
      checked.reason!,
      checked.status === "terminated",
    );
  return attempt;
}
export async function checkSummaryTime(
  attempt: AttemptSummary,
  exam: Exam,
): Promise<AttemptSummary> {
  if (
    attempt.status === "active" &&
    (Date.now() >= Date.parse(attempt.deadline) ||
      Date.now() - Date.parse(attempt.lastSeen) > HEARTBEAT_TIMEOUT)
  )
    return attemptSummary(await checkTime(await getAttempt(attempt.id), exam));
  return attempt;
}
export async function verifyImages(
  exam: Pick<Exam, "questions">,
  ownerId: string,
) {
  const ids = [
    ...new Set(
      exam.questions.flatMap((q) =>
        q.image ? [q.image.split("/").pop()!] : [],
      ),
    ),
  ];
  if (!ids.length) return;
  const files = await (
    await db()
  )
    .collection<FileRecord>("files")
    .find(
      { id: { $in: ids }, ownerId, attemptId: { $exists: false } },
      { projection: { id: 1, contentType: 1 } },
    )
    .toArray();
  const valid = new Set(
    files
      .filter((file) => file.contentType.startsWith("image/"))
      .map((file) => file.id),
  );
  if (ids.some((id) => !valid.has(id)))
    throw new ApiError(400, "Question image does not belong to your account.");
}
export async function teacherSummary(ownerId: string, params: URLSearchParams) {
  const database = await db();
  const options = readPage(params);
  const filter = examFilter(ownerId, params);
  const rows = await database
    .collection<Exam>("exams")
    .find(
      { $and: [filter, cursorFilter("createdAt", options)] },
      { projection: { _id: 0 } },
    )
    .sort({ createdAt: -1, id: -1 })
    .limit(options.limit + 1)
    .toArray();
  const total = await database.collection<Exam>("exams").countDocuments(filter);
  const page = pageResult(rows, options, (exam) => exam.createdAt, total);
  const exams = page.items;
  if (!exams.length) return { ...page, items: [] };
  const byId = new Map(exams.map((exam) => [exam.id, exam]));
  const examIds = [...byId.keys()];
  const attempts = database.collection<Attempt>("attempts");
  const now = Date.now();
  // Only expired active attempts need their answers loaded for final grading.
  const expired = attempts
    .find(
      {
        examId: { $in: examIds },
        status: "active",
        $or: [
          { deadline: { $lte: new Date(now).toISOString() } },
          {
            lastSeen: { $lt: new Date(now - HEARTBEAT_TIMEOUT).toISOString() },
          },
        ],
      },
      { projection: { _id: 0, answers: 0, clientId: 0, revision: 0 } },
    )
    .batchSize(10);
  try {
    for await (const attempt of expired)
      await checkSummaryTime(attempt, byId.get(attempt.examId)!);
  } finally {
    await expired.close();
  }
  const counts = await attempts
    .aggregate<{
      _id: string;
      submittedCount: number;
      ungradedCount: number;
    }>([
      { $match: { examId: { $in: examIds }, status: { $ne: "active" } } },
      {
        $group: {
          _id: "$examId",
          submittedCount: { $sum: 1 },
          ungradedCount: { $sum: { $cond: ["$graded", 0, 1] } },
        },
      },
    ])
    .toArray();
  const byExam = new Map(counts.map((count) => [count._id, count]));
  return {
    ...page,
    items: exams.map((exam) => examSummary(exam, byExam.get(exam.id))),
  };
}
