import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/auth";
import { json, body } from "../http";
import { randomUUID } from "node:crypto";
import { profile } from "@/lib/auth";
import { totalPoints, type Attempt, type Exam } from "@/lib/types";
import { studentAttempt, studentExam } from "@/lib/exam-logic";
import { checkTime } from "../exam-repository";
import { assertRecordingPlan } from "../subscriptions";

export async function handleJoin(req: NextRequest, p: string[]) {
  const method = req.method;
  if (p[0] === "join") {
    const user = await profile("student");
    const code = p[1]?.toUpperCase();
    if (!/^[A-Z0-9]{6,12}$/.test(code || ""))
      throw new ApiError(400, "Enter a valid exam code.");
    const exam = await (
      await db()
    )
      .collection<Exam>("exams")
      .findOne({ code, status: "published" }, { projection: { _id: 0 } });
    if (!exam) throw new ApiError(404, "No published exam matches this code.");
    const { questions: _questions, ...overview } = exam;
    if (method === "GET")
      return json({
        ...overview,
        questionCount: exam.questions.length,
        totalPoints: totalPoints(exam),
      });
    if (p[2] === "start" && method === "POST") {
      const data = z
        .object({
          clientId: z.string().uuid(),
          consent: z.literal(true),
          mediaConsent: z.boolean().optional(),
          details: z.record(z.string().max(100), z.string().trim().max(300)),
        })
        .parse(await body(req));
      if (Date.now() < Date.parse(exam.startsAt))
        throw new ApiError(409, "This exam has not started yet.");
      if (Date.now() >= Date.parse(exam.endsAt))
        throw new ApiError(409, "The exam window has closed.");
      const old = await (
        await db()
      )
        .collection<Attempt>("attempts")
        .findOne(
          { examId: exam.id, studentId: user.id },
          { projection: { _id: 0 } },
        );
      if (old) {
        const checked = await checkTime(old, exam);
        if (checked.clientId !== data.clientId && checked.status === "active")
          throw new ApiError(
            409,
            "This exam is already active in another session.",
          );
        return json({
          attempt: studentAttempt(checked, exam.resultsPublished),
          exam: studentExam(exam),
        });
      }
      if (exam.monitoring?.camera && !data.mediaConsent)
        throw new ApiError(
          400,
          "Consent to the displayed camera and recording policy before starting.",
        );
      await assertRecordingPlan(exam.ownerId, exam.monitoring?.recording);
      const unfinishedFeedback = await (
        await db()
      )
        .collection<Attempt>("attempts")
        .findOne({
          studentId: user.id,
          status: { $ne: "active" },
          feedback: { $exists: false },
        });
      if (unfinishedFeedback)
        throw new ApiError(
          409,
          "Complete the pending site feedback in your workspace before starting another exam.",
        );
      for (const field of exam.fields)
        if (field.required && !data.details[field.id]?.trim())
          throw new ApiError(400, `${field.label} is required.`);
      const attempt: Attempt = {
        id: randomUUID(),
        examId: exam.id,
        studentId: user.id,
        studentName: user.name,
        studentEmail: user.email,
        details: Object.fromEntries(
          exam.fields.map((f) => [f.id, data.details[f.id] || ""]),
        ),
        answers: {},
        startedAt: new Date().toISOString(),
        deadline: new Date(
          Math.min(
            Date.now() + exam.duration * 60_000,
            Date.parse(exam.endsAt),
          ),
        ).toISOString(),
        lastSeen: new Date().toISOString(),
        clientId: data.clientId,
        revision: 0,
        status: "active",
        violations: [],
        marks: {},
        graded: false,
        remarks: "",
        reviewIds: [],
        ...(exam.monitoring?.camera
          ? {
              media: {
                mode: exam.monitoring.recording
                  ? ("recording" as const)
                  : ("preview" as const),
                consentAt: new Date().toISOString(),
                recordAudio:
                  exam.monitoring.recording && exam.monitoring.recordAudio,
                state: "pending" as const,
                uploadedClips: 0,
                bytesReserved: 0,
              },
            }
          : {}),
      };
      try {
        await (
          await db()
        )
          .collection<Attempt>("attempts")
          .insertOne({ ...attempt });
      } catch (error) {
        if ((error as { code?: number }).code === 11000)
          throw new ApiError(
            409,
            "An attempt already exists. Open it from your dashboard.",
          );
        throw error;
      }
      return json({ attempt, exam: studentExam(exam) }, 201);
    }
  }
}
