import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/api-error";
let token: { value: string; expires: number } | undefined;
let login: Promise<string> | undefined;
async function accessToken() {
  if (token && token.expires > Date.now()) return token.value;
  if (login) return login;
  login = (async () => {
    const email = process.env.COPYLEAKS_EMAIL?.trim();
    const key = process.env.COPYLEAKS_API_KEY?.trim();
    if (!email || !key)
      throw new ApiError(
        503,
        "AI text review is not configured. Add COPYLEAKS_EMAIL and COPYLEAKS_API_KEY.",
      );
    const response = await fetch(
      "https://id.copyleaks.com/v3/account/login/api",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, key }),
        signal: AbortSignal.timeout(10000),
        cache: "no-store",
      },
    );
    if (!response.ok)
      throw new ApiError(
        502,
        "AI review provider authentication failed. Check the server credentials.",
      );
    const value = z
      .object({ access_token: z.string().min(10) })
      .parse(await response.json());
    token = {
      value: value.access_token,
      expires: Date.now() + 47 * 60 * 60 * 1000,
    };
    return token.value;
  })();
  try {
    return await login;
  } finally {
    login = undefined;
  }
}
export async function reviewWrittenAnswer(text: string) {
  if (text.length < 255)
    throw new ApiError(
      422,
      "The text detector requires at least 255 characters. Review shorter answers manually.",
    );
  const bearer = await accessToken();
  const response = await fetch(
    `https://api.copyleaks.com/v2/writer-detector/${randomUUID()}/check`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearer}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text,
        sandbox: false,
        explain: false,
        sensitivity: 1,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    },
  );
  if (response.status === 401) token = undefined;
  if (!response.ok)
    throw new ApiError(
      502,
      "The AI review provider could not analyze this answer. Check credits, language support and credentials.",
    );
  const result = z
    .object({
      modelVersion: z.string().max(100).optional(),
      summary: z.object({ ai: z.number().min(0).max(1) }),
    })
    .parse(await response.json());
  return {
    score: Math.round(result.summary.ai * 100),
    modelVersion: result.modelVersion,
  };
}
