import "server-only";
import { db } from "@/lib/db";
import { csvHeader, csvAttempt } from "@/lib/csv";
import type { AttemptSummary, Exam } from "@/lib/types";
import { checkSummaryTime } from "./exam-repository";

export async function exportResults(exam: Exam) {
  const cursor = (await db())
    .collection<AttemptSummary>("attempts")
    .find(
      { examId: exam.id },
      { projection: { _id: 0, answers: 0, clientId: 0, revision: 0 } },
    )
    .sort({ startedAt: -1, id: -1 })
    .batchSize(10);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(csvHeader(exam)));
    },
    async pull(controller) {
      try {
        const next = await cursor.next();
        if (!next) {
          await cursor.close();
          controller.close();
          return;
        }
        controller.enqueue(
          encoder.encode(csvAttempt(exam, await checkSummaryTime(next, exam))),
        );
      } catch (error) {
        await cursor.close();
        console.error(
          JSON.stringify({
            event: "csv_export_failed",
            errorName: error instanceof Error ? error.name : "UnknownError",
          }),
        );
        controller.error(error);
      }
    },
    async cancel() {
      await cursor.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exam.title.replace(/[^a-z0-9]/gi, "-")}-results.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
