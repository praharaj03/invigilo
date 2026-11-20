import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/api-error";
export const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
export async function readLimited(req: Request, maxBytes: number) {
  if (Number(req.headers.get("content-length") || 0) > maxBytes)
    throw new ApiError(413, "Request is too large.");
  const reader = req.body?.getReader();
  if (!reader) throw new ApiError(400, "Request body is required.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ApiError(413, "Request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}
export async function body(req: Request) {
  const bytes = await readLimited(req, 2_000_000);
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new ApiError(400, "Invalid JSON request.");
  }
}
export async function uploadForm(req: Request) {
  const bytes = await readLimited(req, 3_500_000);
  try {
    return await new Response(bytes, {
      headers: { "Content-Type": req.headers.get("content-type") || "" },
    }).formData();
  } catch {
    throw new ApiError(400, "Invalid upload form.");
  }
}
export async function respond(req: Request, action: () => Promise<Response>) {
  const requestId = randomUUID();
  const started = Date.now();
  let response: Response;
  let errorName: string | undefined;
  try {
    if (req.method !== "GET") {
      const origin = req.headers.get("origin");
      if (origin && new URL(origin).host !== req.headers.get("host"))
        throw new ApiError(403, "Cross-origin request blocked.");
    }
    response = await action();
  } catch (error) {
    errorName = error instanceof Error ? error.name : "UnknownError";
    if (error instanceof ApiError)
      response = json({ error: error.message, requestId }, error.status);
    else if (error instanceof z.ZodError)
      response = json(
        {
          error: error.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; "),
          requestId,
        },
        400,
      );
    else
      response = json(
        {
          error:
            "The request could not be completed. Check your service configuration or try again.",
          requestId,
        },
        500,
      );
  }
  response.headers.set("X-Request-Id", requestId);
  const durationMs = Date.now() - started;
  if (
    response.status >= 500 ||
    durationMs > 2000 ||
    process.env.LOG_API_REQUESTS === "true"
  ) {
    const segment = new URL(req.url).pathname.split("/")[2];
    const resource = [
      "session",
      "profile",
      "exams",
      "join",
      "attempts",
      "files",
      "billing",
      "monitoring",
      "recordings",
      "compatibility",
      "reviews",
    ].includes(segment)
      ? segment
      : "unknown";
    const record = JSON.stringify({
      event: "api_request",
      requestId,
      method: req.method,
      resource,
      status: response.status,
      durationMs,
      errorName,
    });
    if (response.status >= 500) console.error(record);
    else console.info(record);
  }
  return response;
}
