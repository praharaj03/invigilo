import "server-only";
import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { profile, ApiError } from "@/lib/auth";
import type { Attempt } from "@/lib/types";
import type { AnswerReview } from "@/lib/answer-review";
import { codeFingerprint, codeSimilarity } from "@/lib/code-review";
import { body, json } from "../http";
import { getExam, getAttempt } from "../exam-repository";
import { reviewWrittenAnswer } from "../copyleaks";
export async function handleReviews(req: NextRequest, p: string[]) {
  if (p.length !== 3 || req.method !== "POST") return;
  const user = await profile("teacher");
  const attempt = await getAttempt(p[1]);
  const exam = await getExam(attempt.examId, user.id);
  if (!exam.monitoring?.answerReview)
    throw new ApiError(
      403,
      "Answer review was not enabled in this exam's policy.",
    );
  if (attempt.status === "active")
    throw new ApiError(
      409,
      "Wait for the student to finish before reviewing originality signals.",
    );
  const question = exam.questions.find((q) => q.id === p[2]);
  if (!question) throw new ApiError(404, "Question not found.");
  const answer = attempt.answers[question.id];
  if (typeof answer !== "string" || !answer.trim())
    throw new ApiError(400, "This answer has no text to review.");
  const database = await db();
  if (question.type === "code") {
    const fingerprint = codeFingerprint(answer);
    if (fingerprint.tokens < 30)
      throw new ApiError(
        422,
        "Too little code for a meaningful similarity comparison.",
      );
    const candidates = await database
      .collection<Attempt>("attempts")
      .find(
        { examId: exam.id, id: { $ne: attempt.id }, status: { $ne: "active" } },
        {
          projection: {
            _id: 0,
            id: 1,
            studentName: 1,
            [`answers.${question.id}`]: 1,
          },
        },
      )
      .sort({ startedAt: -1, id: -1 })
      .limit(201)
      .toArray();
    const matches = candidates
      .slice(0, 200)
      .flatMap((peer) => {
        const value = peer.answers?.[question.id];
        if (typeof value !== "string") return [];
        const similarity = codeSimilarity(fingerprint, codeFingerprint(value));
        return similarity !== null && similarity >= 50
          ? [{ attemptId: peer.id, studentName: peer.studentName, similarity }]
          : [];
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 5);
    const result: AnswerReview = {
      kind: "code-similarity",
      at: new Date().toISOString(),
      compared: Math.min(candidates.length, 200),
      scopeLimited: candidates.length > 200,
      matches,
      notice:
        "Code similarity is a review aid, not AI attribution or proof of copying. Shared templates and short standard solutions can match. Copyleaks no longer supports AI-generated source-code classification.",
    };
    return json(result);
  }
  if (!["long", "short", "fill_blank"].includes(question.type))
    throw new ApiError(
      400,
      "This question type is not supported for AI text review.",
    );
  z.object({ confirmExternal: z.literal(true) }).parse(await body(req));
  if (
    !process.env.COPYLEAKS_EMAIL?.trim() ||
    !process.env.COPYLEAKS_API_KEY?.trim()
  )
    throw new ApiError(
      503,
      "AI text review is not configured. Add the Copyleaks account email and API key.",
    );
  const contentHash = createHash("sha256").update(answer).digest("hex");
  const filter = {
    attemptId: attempt.id,
    questionId: question.id,
    contentHash,
  };
  const collection = database.collection<{
    attemptId: string;
    questionId: string;
    contentHash: string;
    result?: AnswerReview;
    createdAt: string;
  }>("answerReviews");
  const existing = await collection.findOne(filter);
  if (existing?.result) return json(existing.result);
  if (existing)
    throw new ApiError(
      409,
      "This answer is already being reviewed. Retry shortly.",
    );
  try {
    await collection.insertOne({
      ...filter,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000)
      throw new ApiError(409, "This answer is already being reviewed.");
    throw error;
  }
  try {
    const reserveDailyAttempt = async () => {
      const limit = Number(process.env.AI_REVIEW_DAILY_LIMIT?.trim() || "25");
      if (!Number.isInteger(limit) || limit < 1 || limit > 10000)
        throw new ApiError(503, "Invalid AI review allowance configuration.");
      const usage = database.collection<{
        teacherId: string;
        day: string;
        count: number;
      }>("answerReviewUsage");
      const key = {
        teacherId: user.id,
        day: new Date().toISOString().slice(0, 10),
      };
      try {
        await usage.updateOne(
          key,
          { $setOnInsert: { ...key, count: 0 } },
          { upsert: true },
        );
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
      const reserved = await usage.updateOne(
        { ...key, count: { $lt: limit } },
        { $inc: { count: 1 } },
      );
      if (!reserved.matchedCount)
        throw new ApiError(
          429,
          "Your daily AI text-review allowance is used. Cached results and code similarity remain available.",
        );
    };
    const result: AnswerReview = {
      kind: "text-ai",
      at: new Date().toISOString(),
      ...(await reviewWrittenAnswer(answer, reserveDailyAttempt)),
      notice:
        "This is the provider's AI signal, not a misconduct verdict. It can be incorrect. Compare the student's work, sources and explanation before deciding; grades are unchanged.",
    };
    await collection.updateOne(filter, { $set: { result } });
    return json(result);
  } catch (error) {
    await collection.deleteOne(filter);
    throw error;
  }
}
