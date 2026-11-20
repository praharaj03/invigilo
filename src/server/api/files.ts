import "server-only";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/auth";
import { json, uploadForm } from "../http";
import { randomUUID } from "node:crypto";
import { put, get, del } from "@vercel/blob";
import { profile } from "@/lib/auth";
import type { Attempt, Exam } from "@/lib/types";
import { getExam, getAttempt, checkTime } from "../exam-repository";
import type { FileRecord } from "../files";

export async function handleFiles(req: NextRequest, p: string[]) {
  const method = req.method;
  if (p[0] === "files") {
    const user = await profile();
    const collection = (await db()).collection<FileRecord>("files");
    if (p.length === 1 && method === "POST") {
      if (!process.env.BLOB_READ_WRITE_TOKEN)
        throw new ApiError(503, "Private Blob storage is not configured.");
      if (Number(req.headers.get("content-length") || 0) > 3_500_000)
        throw new ApiError(413, "Maximum file size is 3 MB.");
      const form = await uploadForm(req);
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
          !exam.questions.some((q) => q.id === questionId && q.type === "file")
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
}
