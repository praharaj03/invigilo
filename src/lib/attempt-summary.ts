import type { Attempt, AttemptSummary } from "./types";
export function attemptSummary(attempt: Attempt): AttemptSummary {
  const {
    answers: _answers,
    clientId: _clientId,
    revision: _revision,
    ...summary
  } = attempt;
  return summary;
}
