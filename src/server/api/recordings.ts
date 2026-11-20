import "server-only";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { get, put, del } from "@vercel/blob";
import { z } from "zod";
import { db } from "@/lib/db";
import { profile, ApiError } from "@/lib/auth";
import type { Attempt } from "@/lib/types";
import type { RecordingClip } from "@/lib/media";
import { MAX_CLIP_BYTES } from "@/lib/media";
import { readPage } from "@/lib/pagination";
import { json, body, uploadForm } from "../http";
import { getAttempt, getExam } from "../exam-repository";
type StoredClip = RecordingClip & { url: string };
export async function handleRecordings(req: NextRequest, p: string[]) {
  if (!p[1]) return;
  const user = await profile();
  const attempt = await getAttempt(p[1]);
  const exam = await getExam(attempt.examId);
  const teacher = user.role === "teacher" && user.id === exam.ownerId;
  const student = user.role === "student" && user.id === attempt.studentId;
  if (!teacher && !student) throw new ApiError(404, "Recording not found.");
  const database = await db();
  const clips = database.collection<StoredClip>("recordings");
  if (p.length === 3 && p[2] === "status" && req.method === "GET") {
    const last = await clips.findOne(
      { attemptId: attempt.id },
      { sort: { sequence: -1 }, projection: { sequence: 1 } },
    );
    return json({
      nextSequence: last ? last.sequence + 1 : 0,
      media: attempt.media || null,
    });
  }
  if (p.length === 2 && req.method === "GET" && teacher) {
    const { limit } = readPage(
      new URLSearchParams({
        limit: req.nextUrl.searchParams.get("limit") || "24",
      }),
    );
    const raw = req.nextUrl.searchParams.get("after");
    const after = raw === null ? -1 : Number(raw);
    if (!Number.isInteger(after) || after < -1)
      throw new ApiError(400, "Invalid clip position.");
    const rows = await clips
      .find(
        { attemptId: attempt.id, sequence: { $gt: after } },
        { projection: { _id: 0, url: 0 } },
      )
      .sort({ sequence: 1 })
      .limit(limit + 1)
      .toArray();
    const items = rows.slice(0, limit);
    return json({
      items,
      total: await clips.countDocuments({ attemptId: attempt.id }),
      nextAfter: rows.length > limit ? items.at(-1)!.sequence : null,
      media: attempt.media || null,
    });
  }
  if (p.length === 4 && p[2] === "clips" && req.method === "GET" && teacher) {
    const clip = await clips.findOne({ id: p[3], attemptId: attempt.id });
    if (!clip) throw new ApiError(404, "Clip not found.");
    const result = await get(clip.url, { access: "private" });
    if (!result || result.statusCode !== 200)
      throw new ApiError(404, "Clip unavailable.");
    return new Response(result.stream, {
      headers: {
        "Content-Type": clip.mimeType,
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  if (!student || req.method !== "POST" || attempt.media?.mode !== "recording")
    throw new ApiError(403, "Saved recording is not enabled for this attempt.");
  const endedAt = Math.min(
    Date.parse(attempt.deadline),
    Date.parse(attempt.submittedAt || attempt.deadline),
  );
  if (Date.now() - endedAt > 10 * 60_000)
    throw new ApiError(409, "The recording upload window has closed.");
  if (p.length === 3 && p[2] === "complete") {
    const data = z
      .object({
        clientId: z.string().uuid(),
        expectedClips: z.number().int().min(0).max(2000),
      })
      .parse(await body(req));
    if (data.clientId !== attempt.clientId)
      throw new ApiError(403, "Another session owns this recording.");
    const all = await clips
      .find({ attemptId: attempt.id }, { projection: { sequence: 1 } })
      .sort({ sequence: 1 })
      .limit(2001)
      .toArray();
    const complete =
      data.expectedClips > 0 &&
      all.length === data.expectedClips &&
      all.every((clip, i) => clip.sequence === i);
    await database.collection<Attempt>("attempts").updateOne(
      { id: attempt.id },
      {
        $set: {
          "media.state": complete ? "complete" : "incomplete",
          "media.expectedClips": data.expectedClips,
          "media.uploadedClips": all.length,
        },
      },
    );
    return json({ complete, uploadedClips: all.length });
  }
  if (p.length !== 2) return;
  const form = await uploadForm(req);
  const client = form.get("clientId");
  if (client !== attempt.clientId)
    throw new ApiError(403, "Another session owns this recording.");
  const sequence = Number(form.get("sequence"));
  const durationMs = Number(form.get("durationMs"));
  if (
    !Number.isInteger(sequence) ||
    sequence < 0 ||
    sequence > Math.ceil(exam.duration * 4) + 4 ||
    !Number.isFinite(durationMs) ||
    durationMs < 50 ||
    durationMs > 60_000
  )
    throw new ApiError(400, "Invalid recording clip metadata.");
  const existing = await clips.findOne({ attemptId: attempt.id, sequence });
  if (existing) return json({ id: existing.id, sequence, saved: true });
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > MAX_CLIP_BYTES)
    throw new ApiError(413, "Recording clips must be at most 3 MB.");
  const mimeType = file.type.split(";")[0];
  if (!["video/webm", "video/mp4"].includes(mimeType))
    throw new ApiError(400, "Use WebM or MP4 video.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const valid =
    mimeType === "video/webm"
      ? bytes[0] === 0x1a &&
        bytes[1] === 0x45 &&
        bytes[2] === 0xdf &&
        bytes[3] === 0xa3
      : new TextDecoder().decode(bytes.slice(4, 8)) === "ftyp";
  if (!valid)
    throw new ApiError(400, "Video content does not match its MIME type.");
  const configuredLimit = Number(
    process.env.RECORDING_MAX_BYTES_PER_ATTEMPT?.trim() || "750000000",
  );
  if (
    !Number.isSafeInteger(configuredLimit) ||
    configuredLimit < MAX_CLIP_BYTES
  )
    throw new ApiError(503, "Invalid recording storage quota configuration.");
  const attempts = database.collection<Attempt>("attempts");
  const reserved = await attempts.updateOne(
    {
      id: attempt.id,
      "media.bytesReserved": { $lte: configuredLimit - file.size },
    },
    { $inc: { "media.bytesReserved": file.size } },
  );
  if (!reserved.matchedCount)
    throw new ApiError(
      413,
      "The recording storage allowance for this attempt is full.",
    );
  let url: string | undefined;
  try {
    const blob = await put(
      `recordings/${attempt.id}/${sequence}`,
      Buffer.from(bytes),
      { access: "private", contentType: mimeType, addRandomSuffix: true },
    );
    url = blob.url;
    const clip: StoredClip = {
      id: randomUUID(),
      attemptId: attempt.id,
      sequence,
      durationMs,
      bytes: file.size,
      mimeType,
      createdAt: new Date().toISOString(),
      url,
    };
    await clips.insertOne({ ...clip });
    await attempts
      .updateOne(
        { id: attempt.id },
        {
          $set: { "media.state": "recording" },
          $inc: { "media.uploadedClips": 1 },
        },
      )
      .catch(() => {
        console.error(
          JSON.stringify({ event: "recording_counter_update_failed" }),
        );
      });
    return json({ id: clip.id, sequence, saved: true }, 201);
  } catch (error) {
    if (url) await del(url).catch(() => {});
    await attempts.updateOne(
      { id: attempt.id },
      { $inc: { "media.bytesReserved": -file.size } },
    );
    if ((error as { code?: number }).code === 11000) {
      const existing = await clips.findOne({ attemptId: attempt.id, sequence });
      if (existing) return json({ id: existing.id, sequence, saved: true });
    }
    throw error;
  }
}
