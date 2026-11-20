import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/auth";
import { json, body } from "../http";
import { profile } from "@/lib/auth";
import { answerSchema, feedbackSchema } from "@/lib/validation";
import {
  totalPoints,
  type Attempt,
  type AttemptSummary,
  type Exam,
  type StudentResult,
} from "@/lib/types";
import { readPage, pageResult } from "@/lib/pagination";
import { cursorFilter } from "../lists";
import { cleanAnswers, studentAttempt, studentExam } from "@/lib/exam-logic";
import {
  getExam,
  getAttempt,
  checkTime,
  checkSummaryTime,
  finish,
} from "../exam-repository";
import type { FileRecord } from "../files";

export async function handleAttempts(req: NextRequest, p: string[]) {
  const method = req.method;
  if (p[0] === "attempts") {
    const user = await profile();
    const collection = (await db()).collection<Attempt>("attempts");
    if (p.length === 1 && method === "GET") {
      if (user.role !== "student")
        throw new ApiError(403, "Student account required.");
      const options = readPage(req.nextUrl.searchParams);
      const rows = await (
        await db()
      )
        .collection<AttemptSummary>("attempts")
        .find(
          {
            $and: [{ studentId: user.id }, cursorFilter("startedAt", options)],
          },
          { projection: { _id: 0, answers: 0, clientId: 0, revision: 0 } },
        )
        .sort({ startedAt: -1, id: -1 })
        .limit(options.limit + 1)
        .toArray();
      const page = pageResult(
        rows,
        options,
        (attempt) => attempt.startedAt,
        await collection.countDocuments({ studentId: user.id }),
      );
      const attempts = page.items;
      const exams = await (
        await db()
      )
        .collection<Exam>("exams")
        .find(
          {
            id: {
              $in: [...new Set(attempts.map((attempt) => attempt.examId))],
            },
          },
          { projection: { _id: 0 } },
        )
        .toArray();
      const byId = new Map(exams.map((exam) => [exam.id, exam]));
      const items: StudentResult[] = [];
      for (const a of attempts) {
        const exam = byId.get(a.examId);
        if (!exam) throw new ApiError(404, "Exam not found.");
        const checked = await checkSummaryTime(a, exam);
        const { marks, score, remarks, ...safe } = checked;
        items.push({
          ...safe,
          marks: exam.resultsPublished ? marks : {},
          ...(exam.resultsPublished && score !== undefined ? { score } : {}),
          remarks: exam.resultsPublished ? remarks : "",
          examTitle: exam.title,
          totalPoints: totalPoints(exam),
          resultsPublished: exam.resultsPublished,
        });
      }
      return json({ ...page, items });
    }
    let attempt = await getAttempt(p[1]);
    const exam = await getExam(attempt.examId);
    const isOwner = user.id === exam.ownerId && user.role === "teacher";
    if (!isOwner && (user.id !== attempt.studentId || user.role !== "student"))
      throw new ApiError(404, "Attempt not found.");
    attempt = await checkTime(attempt, exam);
    if (p.length === 2 && method === "GET")
      return json({
        attempt: isOwner
          ? attempt
          : studentAttempt(attempt, exam.resultsPublished),
        exam: isOwner ? exam : studentExam(exam),
      });
    if (p[2] === "grade" && method === "PATCH" && isOwner) {
      if (attempt.status === "active")
        throw new ApiError(409, "Wait until the student submits.");
      const data = z
        .object({
          marks: z.record(z.string(), z.number().finite().nonnegative()),
          remarks: z.string().trim().max(3000),
        })
        .parse(await body(req));
      for (const q of exam.questions)
        if (data.marks[q.id] === undefined || data.marks[q.id] > q.points)
          throw new ApiError(
            400,
            `Enter a score from 0 to ${q.points} for each question.`,
          );
      const marks = Object.fromEntries(
        exam.questions.map((q) => [q.id, data.marks[q.id]]),
      );
      const score = Object.values(marks).reduce((s, n) => s + n, 0);
      await collection.updateOne(
        { id: attempt.id },
        { $set: { marks, remarks: data.remarks, score, graded: true } },
      );
      return json({
        ...attempt,
        marks,
        score,
        remarks: data.remarks,
        graded: true,
      });
    }
    if (isOwner) throw new ApiError(405, "Unsupported operation.");
    if (p[2] === "feedback" && method === "POST") {
      if (attempt.status === "active")
        throw new ApiError(409, "Submit the exam before leaving feedback.");
      const feedback = {
        ...feedbackSchema.parse(await body(req)),
        at: new Date().toISOString(),
      };
      await collection.updateOne({ id: attempt.id }, { $set: { feedback } });
      return json({
        ...studentAttempt(attempt, exam.resultsPublished),
        feedback,
      });
    }
    if (attempt.status !== "active")
      return json({
        attempt: studentAttempt(attempt, exam.resultsPublished),
        ended: true,
      });
    if (p[2] === "events" && method === "POST") {
      const data = z
        .object({
          clientId: z.string().uuid(),
          type: z.enum([
            "visibility",
            "focus",
            "fullscreen",
            "shortcut",
            "clipboard",
            "offline",
            "page_exit",
          ]),
        })
        .parse(await body(req));
      if (data.clientId !== attempt.clientId)
        throw new ApiError(409, "Another session owns this exam.");
      const counts =
        ["offline", "page_exit"].includes(data.type) ||
        data.type === "shortcut" ||
        (data.type === "clipboard" && exam.security.blockClipboard) ||
        (["visibility", "focus"].includes(data.type) &&
          exam.security.strictFocus) ||
        (data.type === "fullscreen" && exam.security.fullscreen);
      if (!counts)
        return json({
          attempt: studentAttempt(attempt, exam.resultsPublished),
        });
      const updated = await collection.findOneAndUpdate(
        {
          id: attempt.id,
          status: "active",
          "violations.99": { $exists: false },
        },
        {
          $push: {
            violations: { type: data.type, at: new Date().toISOString() },
          },
        },
        { returnDocument: "after", projection: { _id: 0 } },
      );
      if (
        updated &&
        (["offline", "page_exit"].includes(data.type) ||
          updated.violations.length >= exam.security.maxViolations)
      )
        attempt = await finish(
          attempt.id,
          exam,
          data.type === "offline"
            ? "Internet connection lost"
            : data.type === "page_exit"
              ? "Exam page closed"
              : "Security violation limit reached",
          true,
        );
      else attempt = updated || (await getAttempt(attempt.id));
      return json({
        attempt: studentAttempt(attempt, exam.resultsPublished),
      });
    }
    if (
      (p.length === 2 && method === "PATCH") ||
      (p[2] === "submit" && method === "POST")
    ) {
      const data = answerSchema.parse(await body(req));
      if (data.clientId !== attempt.clientId)
        throw new ApiError(409, "Another session owns this exam.");
      const answers = cleanAnswers(data.answers, exam);
      const reviewIds = data.reviewIds?.filter((id) =>
        exam.questions.some((q) => q.id === id),
      );
      for (const q of exam.questions.filter((q) => q.type === "file"))
        if (answers[q.id]) {
          const record = await (
            await db()
          )
            .collection<FileRecord>("files")
            .findOne({
              id: String(answers[q.id]).split("/").pop(),
              ownerId: user.id,
              attemptId: attempt.id,
              questionId: q.id,
            });
          if (!record)
            throw new ApiError(
              400,
              "Response attachment does not belong to this question and attempt.",
            );
        }
      const updated = await collection.findOneAndUpdate(
        {
          id: attempt.id,
          status: "active",
          revision: { $lt: data.revision },
        },
        {
          $set: {
            answers,
            ...(reviewIds ? { reviewIds } : {}),
            revision: data.revision,
            lastSeen: new Date().toISOString(),
          },
        },
        { returnDocument: "after", projection: { _id: 0 } },
      );
      attempt = updated || (await getAttempt(attempt.id));
      if (p[2] === "submit")
        attempt = await finish(attempt.id, exam, "Submitted by student");
      return json({
        attempt: studentAttempt(attempt, exam.resultsPublished),
      });
    }
  }
}
