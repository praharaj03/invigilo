"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import type { AnswerReview } from "@/lib/answer-review";
export function AnswerReviewButton({
  attemptId,
  questionId,
  code,
}: {
  attemptId: string;
  questionId: string;
  code: boolean;
}) {
  const [result, setResult] = useState<AnswerReview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="answer-review">
      <button
        className="button secondary small"
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            setResult(
              await api(`/api/reviews/${attemptId}/${questionId}`, "POST", {
                confirmExternal: true,
              }),
            );
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy
          ? "Reviewing…"
          : code
            ? "Check code similarity"
            : "Send answer to Copyleaks for AI review"}
      </button>
      {!code && (
        <p className="field-help">
          Sends this written answer to Copyleaks and may use site API credits.
          No automatic marking changes.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="callout">
          <div>
            <b>
              {result.kind === "text-ai"
                ? `Provider AI signal: ${result.score}%`
                : `Compared with ${result.compared} submitted answers${result.scopeLimited ? " (comparison limit reached)" : ""}`}
            </b>
            {result.matches?.map((match) => (
              <p key={match.attemptId}>
                {match.studentName}: {match.similarity}% structural similarity
              </p>
            ))}
            {result.kind === "code-similarity" && !result.matches?.length && (
              <p>No high-similarity match in the compared set.</p>
            )}
            <p>{result.notice}</p>
          </div>
        </div>
      )}
    </div>
  );
}
