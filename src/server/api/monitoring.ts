import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { profile, ApiError } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Attempt } from "@/lib/types";
import { body, json } from "../http";
import { getAttempt, getExam } from "../exam-repository";
export async function handleMonitoring(req: NextRequest, p: string[]) {
  if (p.length !== 2) return;
  const user = await profile();
  const attempt = await getAttempt(p[1]);
  const exam = await getExam(attempt.examId);
  const teacher = user.role === "teacher" && user.id === exam.ownerId;
  const student = user.role === "student" && user.id === attempt.studentId;
  if (!teacher && !student) throw new ApiError(404, "Attempt not found.");
  if (req.method === "GET")
    return json({
      events: attempt.monitoringEvents || [],
      counts: attempt.monitoringCounts || {},
      media: attempt.media || null,
    });
  if (req.method !== "POST" || !student) return;
  const data = z
    .object({
      clientId: z.string().uuid(),
      type: z.enum([
        "no_face",
        "multiple_faces",
        "phone",
        "camera_lost",
        "recording_error",
        "detector_error",
      ]),
      confidence: z.number().min(0).max(1).optional(),
    })
    .parse(await body(req));
  if (data.clientId !== attempt.clientId || !attempt.media)
    throw new ApiError(
      403,
      "Camera monitoring is not enabled for this session.",
    );
  if (attempt.status !== "active" || Date.now() >= Date.parse(attempt.deadline))
    return json({ accepted: false });
  const prior = attempt.monitoringEvents?.findLast(
    (event) => event.type === data.type,
  );
  if (prior && Date.now() - Date.parse(prior.at) < 30_000)
    return json({ accepted: false });
  const event = {
    type: data.type,
    at: new Date().toISOString(),
    ...(data.confidence !== undefined ? { confidence: data.confidence } : {}),
  };
  const updated = await (await db()).collection<Attempt>("attempts").updateOne(
    {
      id: attempt.id,
      status: "active",
      monitoringEvents: {
        $not: {
          $elemMatch: {
            type: data.type,
            at: { $gte: new Date(Date.now() - 30_000).toISOString() },
          },
        },
      },
    },
    {
      $push: { monitoringEvents: { $each: [event], $slice: -200 } },
      $inc: { [`monitoringCounts.${data.type}`]: 1 },
    },
  );
  return json({ accepted: updated.matchedCount > 0 });
}
