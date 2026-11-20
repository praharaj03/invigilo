import { NextRequest, NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { put, get, del } from "@vercel/blob";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, clerkDetails, identity, profile } from "@/lib/auth";
import { answerSchema, examSchema, feedbackSchema } from "@/lib/validation";
import {
  cleanAnswers,
  enforceTime,
  finalize,
  HEARTBEAT_TIMEOUT,
  studentAttempt,
  studentExam,
} from "@/lib/exam-logic";
import { examSummary } from "@/lib/exam-summary";
import {
  totalPoints,
  type Attempt,
  type Exam,
  type Profile,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type FileRecord = {
  id: string;
  ownerId: string;
  url: string;
  contentType: string;
  name: string;
  attemptId?: string;
  questionId?: string;
};
const json = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
async function body(req: Request) {
  const text = await req.text();
  if (text.length > 2_000_000) throw new ApiError(413, "Request is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "Invalid JSON request.");
  }
}
async function getExam(id: string, ownerId?: string): Promise<Exam> {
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
async function getAttempt(id: string, studentId?: string): Promise<Attempt> {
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
async function finish(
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
async function checkTime(attempt: Attempt, exam: Exam) {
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
async function verifyImages(exam: Pick<Exam, "questions">, ownerId: string) {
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
async function teacherSummary(ownerId: string) {
  const database = await db();
  const exams = await database
    .collection<Exam>("exams")
    .find({ ownerId }, { projection: { _id: 0 } })
    .sort({ createdAt: -1 })
    .toArray();
  if (!exams.length) return [];
  const byId = new Map(exams.map((exam) => [exam.id, exam]));
  const examIds = [...byId.keys()];
  const attempts = database.collection<Attempt>("attempts");
  const now = Date.now();
  // Only expired active attempts need their answers loaded for final grading.
  const expired = await attempts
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
      { projection: { _id: 0 } },
    )
    .toArray();
  await Promise.all(
    expired.map((attempt) => checkTime(attempt, byId.get(attempt.examId)!)),
  );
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
  return exams.map((exam) => examSummary(exam, byExam.get(exam.id)));
}
async function dispatch(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    if (req.method !== "GET") {
      const origin = req.headers.get("origin");
      // Next's bind address can differ from the browser hostname in local development.
      if (origin && new URL(origin).host !== req.headers.get("host"))
        throw new ApiError(403, "Cross-origin request blocked.");
    }
    const p = (await params).path;
    const method = req.method;
    if (p[0] === "session" && method === "GET") {
      const id = await identity();
      return json({
        profile: await (
          await db()
        )
          .collection<Profile>("profiles")
          .findOne({ id }, { projection: { _id: 0 } }),
      });
    }
    if (p[0] === "profile" && method === "POST") {
      const id = await identity();
      const { role } = z
        .object({ role: z.enum(["teacher", "student"]) })
        .parse(await body(req));
      const details = await clerkDetails();
      const collection = (await db()).collection<Profile>("profiles");
      await collection.updateOne(
        { id },
        { $setOnInsert: { id, role, ...details } },
        { upsert: true },
      );
      return json(await collection.findOne({ id }, { projection: { _id: 0 } }));
    }
    if (p[0] === "exams") {
      const user = await profile("teacher");
      const collection = (await db()).collection<Exam>("exams");
      if (p.length === 2 && p[1] === "summary" && method === "GET")
        return json(await teacherSummary(user.id));
      if (p.length === 1 && method === "GET")
        return json(
          await collection
            .find({ ownerId: user.id }, { projection: { _id: 0 } })
            .sort({ createdAt: -1 })
            .toArray(),
        );
      if (p.length === 1 && method === "POST") {
        const data = examSchema.parse(await body(req));
        await verifyImages(data, user.id);
        const exam: Exam = {
          ...data,
          id: randomUUID(),
          ownerId: user.id,
          code: randomBytes(5).toString("hex").toUpperCase(),
          createdAt: new Date().toISOString(),
          resultsPublished: false,
        };
        await collection.insertOne(exam);
        return json(exam, 201);
      }
      const exam = await getExam(p[1], user.id);
      if (p.length === 2 && method === "GET") return json(exam);
      if (p.length === 2 && method === "PATCH") {
        if (Date.now() >= Date.parse(exam.startsAt))
          throw new ApiError(
            409,
            "The exam has started; questions and timing are locked.",
          );
        const data = examSchema.parse(await body(req));
        await verifyImages(data, user.id);
        const result = await collection.updateOne(
          {
            id: exam.id,
            ownerId: user.id,
            startsAt: { $gt: new Date().toISOString() },
          },
          { $set: data },
        );
        if (!result.matchedCount)
          throw new ApiError(409, "The exam has started; editing is locked.");
        return json({ ...exam, ...data });
      }
      if (p[2] === "visibility" && method === "PATCH") {
        const data = z
          .object({ published: z.boolean() })
          .parse(await body(req));
        await collection.updateOne(
          { id: exam.id },
          { $set: { resultsPublished: data.published } },
        );
        return json({ ...exam, resultsPublished: data.published });
      }
      if (p[2] === "submissions" && method === "GET") {
        const attempts = await (
          await db()
        )
          .collection<Attempt>("attempts")
          .find({ examId: exam.id }, { projection: { _id: 0 } })
          .sort({ startedAt: -1 })
          .toArray();
        return json(await Promise.all(attempts.map((a) => checkTime(a, exam))));
      }
    }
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
      if (!exam)
        throw new ApiError(404, "No published exam matches this code.");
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
        };
        try {
          await (await db()).collection<Attempt>("attempts").insertOne(attempt);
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
    if (p[0] === "attempts") {
      const user = await profile();
      const collection = (await db()).collection<Attempt>("attempts");
      if (p.length === 1 && method === "GET") {
        if (user.role !== "student")
          throw new ApiError(403, "Student account required.");
        const attempts = await collection
          .find({ studentId: user.id }, { projection: { _id: 0 } })
          .sort({ startedAt: -1 })
          .toArray();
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
        return json(
          await Promise.all(
            attempts.map(async (a) => {
              const exam = byId.get(a.examId);
              if (!exam) throw new ApiError(404, "Exam not found.");
              return {
                ...studentAttempt(
                  await checkTime(a, exam),
                  exam.resultsPublished,
                ),
                examTitle: exam.title,
                totalPoints: totalPoints(exam),
                resultsPublished: exam.resultsPublished,
              };
            }),
          ),
        );
      }
      let attempt = await getAttempt(p[1]);
      const exam = await getExam(attempt.examId);
      const isOwner = user.id === exam.ownerId && user.role === "teacher";
      if (
        !isOwner &&
        (user.id !== attempt.studentId || user.role !== "student")
      )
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
    if (p[0] === "files") {
      const user = await profile();
      const collection = (await db()).collection<FileRecord>("files");
      if (p.length === 1 && method === "POST") {
        if (!process.env.BLOB_READ_WRITE_TOKEN)
          throw new ApiError(503, "Private Blob storage is not configured.");
        if (Number(req.headers.get("content-length") || 0) > 3_500_000)
          throw new ApiError(413, "Maximum file size is 3 MB.");
        const form = await req.formData();
        const file = form.get("file");
        if (!(file instanceof File) || file.size > 3_000_000 || file.size === 0)
          throw new ApiError(400, "Choose a file smaller than 3 MB.");
        const attemptId = String(form.get("attemptId") || "");
        const questionId = String(form.get("questionId") || "");
        if (user.role === "student") {
          const attempt = await getAttempt(attemptId, user.id);
          const exam = await getExam(attempt.examId);
          if ((await checkTime(attempt, exam)).status !== "active")
            throw new ApiError(409, "This attempt has ended.");
          if (
            !exam.questions.some(
              (q) => q.id === questionId && q.type === "file",
            )
          )
            throw new ApiError(400, "Invalid response question.");
        }
        const allowed = [
          "image/jpeg",
          "image/png",
          "image/webp",
          ...(user.role === "student" ? ["application/pdf", "text/plain"] : []),
        ];
        if (!allowed.includes(file.type))
          throw new ApiError(
            400,
            "Use JPG, PNG, WebP, or (for responses) PDF / TXT.",
          );
        const bytes = new Uint8Array(await file.arrayBuffer());
        const matches =
          file.type === "image/png"
            ? bytes[0] === 137 &&
              bytes[1] === 80 &&
              bytes[2] === 78 &&
              bytes[3] === 71
            : file.type === "image/jpeg"
              ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
              : file.type === "image/webp"
                ? new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
                  new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
                : file.type === "application/pdf"
                  ? new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-"
                  : !bytes.includes(0);
        if (!matches)
          throw new ApiError(400, "The file content does not match its type.");
        const id = randomUUID();
        const blob = await put(`exams/${user.id}/${id}`, Buffer.from(bytes), {
          access: "private",
          contentType: file.type,
          addRandomSuffix: true,
        });
        try {
          await collection.insertOne({
            id,
            ownerId: user.id,
            url: blob.url,
            contentType: file.type,
            name: file.name.slice(0, 180),
            ...(user.role === "student" ? { attemptId, questionId } : {}),
          });
        } catch (error) {
          await del(blob.url);
          throw error;
        }
        return json({ url: `/api/files/${id}`, name: file.name }, 201);
      }
      if (p[1] && method === "GET") {
        const file = await collection.findOne({ id: p[1] });
        if (!file) throw new ApiError(404, "File not found.");
        let allowed = file.ownerId === user.id;
        if (!allowed && file.attemptId) {
          const attempt = await getAttempt(file.attemptId);
          allowed = (await getExam(attempt.examId)).ownerId === user.id;
        }
        if (!allowed && !file.attemptId) {
          const exams = await (
            await db()
          )
            .collection<Exam>("exams")
            .find(
              { "questions.image": `/api/files/${file.id}` },
              { projection: { id: 1 } },
            )
            .toArray();
          allowed = !!(await (
            await db()
          )
            .collection<Attempt>("attempts")
            .findOne({
              studentId: user.id,
              examId: { $in: exams.map((e) => e.id) },
            }));
        }
        if (!allowed) throw new ApiError(404, "File not found.");
        const result = await get(file.url, { access: "private" });
        if (!result || result.statusCode !== 200)
          throw new ApiError(404, "File unavailable.");
        return new Response(result.stream, {
          headers: {
            "Content-Type": file.contentType,
            "Content-Disposition": `${file.contentType.startsWith("image/") ? "inline" : "attachment"}; filename="${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }
    throw new ApiError(404, "Endpoint not found.");
  } catch (error) {
    if (error instanceof ApiError)
      return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError)
      return json(
        {
          error: error.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; "),
        },
        400,
      );
    console.error(
      "API operation failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    return json(
      {
        error:
          "The request could not be completed. Check your service configuration or try again.",
      },
      500,
    );
  }
}
export const GET = dispatch;
export const POST = dispatch;
export const PATCH = dispatch;
