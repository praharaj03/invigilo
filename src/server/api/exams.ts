import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/auth";
import { json, body } from "../http";
import { randomBytes, randomUUID } from "node:crypto";
import { profile } from "@/lib/auth";
import { examSchema } from "@/lib/validation";
import type { AttemptSummary, Exam } from "@/lib/types";
import {
  readPage,
  pageResult,
  listSearch,
  literalSearch,
} from "@/lib/pagination";
import { cursorFilter } from "../lists";
import { exportResults } from "../export";
import { assertRecordingPlan } from "../subscriptions";
import {
  getExam,
  verifyImages,
  teacherSummary,
  checkSummaryTime,
} from "../exam-repository";

export async function handleExams(req: NextRequest, p: string[]) {
  const method = req.method;
  if (p[0] === "exams") {
    const user = await profile("teacher");
    const collection = (await db()).collection<Exam>("exams");
    if (
      (p.length === 1 || (p.length === 2 && p[1] === "summary")) &&
      method === "GET"
    )
      return json(await teacherSummary(user.id, req.nextUrl.searchParams));
    if (p.length === 1 && method === "POST") {
      const data = examSchema.parse(await body(req));
      await assertRecordingPlan(user.id, data.monitoring?.recording);
      await verifyImages(data, user.id);
      const exam: Exam = {
        ...data,
        id: randomUUID(),
        ownerId: user.id,
        code: randomBytes(5).toString("hex").toUpperCase(),
        createdAt: new Date().toISOString(),
        resultsPublished: false,
      };
      await collection.insertOne({ ...exam });
      return json(exam, 201);
    }
    const exam = await getExam(p[1], user.id);
    if (p.length === 3 && p[2] === "export" && method === "GET")
      return exportResults(exam);
    if (p.length === 2 && method === "GET") return json(exam);
    if (p.length === 2 && method === "PATCH") {
      if (Date.now() >= Date.parse(exam.startsAt))
        throw new ApiError(
          409,
          "The exam has started; questions and timing are locked.",
        );
      const data = examSchema.parse(await body(req));
      await assertRecordingPlan(user.id, data.monitoring?.recording);
      await verifyImages(data, user.id);
      const result = await collection.updateOne(
        {
          id: exam.id,
          ownerId: user.id,
          $or: [
            { startsAt: "" },
            { startsAt: { $gt: new Date().toISOString() } },
          ],
        },
        { $set: data },
      );
      if (!result.matchedCount)
        throw new ApiError(409, "The exam has started; editing is locked.");
      return json({ ...exam, ...data });
    }
    if (p[2] === "visibility" && method === "PATCH") {
      const data = z.object({ published: z.boolean() }).parse(await body(req));
      await collection.updateOne(
        { id: exam.id },
        { $set: { resultsPublished: data.published } },
      );
      return json({ ...exam, resultsPublished: data.published });
    }
    if (p[2] === "submissions" && method === "GET") {
      const options = readPage(req.nextUrl.searchParams);
      const q = listSearch(req.nextUrl.searchParams);
      const filter = {
        examId: exam.id,
        ...(q
          ? {
              $or: [
                { studentName: literalSearch(q) },
                { studentEmail: literalSearch(q) },
              ],
            }
          : {}),
      };
      const collection = (await db()).collection<AttemptSummary>("attempts");
      const attempts = await collection
        .find(
          { $and: [filter, cursorFilter("startedAt", options)] },
          { projection: { _id: 0, answers: 0, clientId: 0, revision: 0 } },
        )
        .sort({ startedAt: -1, id: -1 })
        .limit(options.limit + 1)
        .toArray();
      const page = pageResult(
        attempts,
        options,
        (attempt) => attempt.startedAt,
        await collection.countDocuments(filter),
      );
      const items: AttemptSummary[] = [];
      for (const attempt of page.items)
        items.push(await checkSummaryTime(attempt, exam));
      return json({ ...page, items });
    }
  }
}
