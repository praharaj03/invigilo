import type { Answers, Attempt, Exam, Question } from "./types";
export const HEARTBEAT_TIMEOUT = 35_000;
export function gradeMcq(questions: Question[], answers: Answers) {
  const marks: Record<string, number> = {};
  for (const q of questions) {
    if (
      (q.type !== "single" && q.type !== "multiple") ||
      !q.correctAnswers?.length
    )
      continue;
    const answer = answers[q.id];
    const selected = (Array.isArray(answer) ? answer : answer ? [answer] : [])
      .slice()
      .sort();
    const expected = q.correctAnswers.slice().sort();
    marks[q.id] =
      selected.length === expected.length &&
      selected.every((v, i) => v === expected[i])
        ? q.points
        : 0;
  }
  return marks;
}
export function finalize(
  attempt: Attempt,
  exam: Exam,
  reason = "Submitted by student",
  terminated = false,
): Attempt {
  if (attempt.status !== "active") return attempt;
  const marks = gradeMcq(exam.questions, attempt.answers);
  const graded = exam.questions.every((q) => q.id in marks);
  return {
    ...attempt,
    status: terminated ? "terminated" : "submitted",
    reason,
    submittedAt: new Date().toISOString(),
    marks,
    graded,
    score: graded ? Object.values(marks).reduce((s, n) => s + n, 0) : undefined,
  };
}
export function enforceTime(
  attempt: Attempt,
  exam: Exam,
  now = Date.now(),
): Attempt {
  if (attempt.status !== "active") return attempt;
  if (now >= Date.parse(attempt.deadline))
    return finalize(attempt, exam, "Time limit reached");
  if (now - Date.parse(attempt.lastSeen) > HEARTBEAT_TIMEOUT)
    return finalize(attempt, exam, "Connection heartbeat lost", true);
  return attempt;
}
export function studentExam(exam: Exam): Exam {
  return {
    ...exam,
    questions: exam.questions.map(
      ({ correctAnswers: _key, explanation: _explanation, ...q }) => {
        if (q.type === "matching") {
          const pairs = q.options.map((option) => option.split(/\s*→\s*/));
          return {
            ...q,
            options: pairs.map((pair) => pair[0]),
            matchChoices: pairs
              .map((pair) => pair[1] || pair[0])
              .sort((a, b) => a.localeCompare(b)),
          };
        }
        if (q.type === "ordering")
          return {
            ...q,
            options: [...q.options].sort((a, b) => a.localeCompare(b)),
          };
        return q;
      },
    ),
  };
}
export function studentAttempt(
  attempt: Attempt,
  resultsPublished: boolean,
): Attempt {
  const { marks: _marks, score: _score, remarks: _remarks, ...safe } = attempt;
  return resultsPublished ? attempt : { ...safe, marks: {}, remarks: "" };
}
export function cleanAnswers(answers: Answers, exam: Exam): Answers {
  const cleaned: Answers = {};
  for (const q of exam.questions) {
    const value = answers[q.id];
    if (value === undefined) continue;
    if (q.type === "multiple") {
      if (
        !Array.isArray(value) ||
        value.length > q.options.length ||
        value.some((v) => !q.options.includes(v))
      )
        throw new Error("Invalid answer selection");
      cleaned[q.id] = [...new Set(value)];
    } else {
      if (typeof value !== "string" || value.length > 20000)
        throw new Error("Invalid answer");
      if (
        ["single", "true_false"].includes(q.type) &&
        value &&
        !q.options.includes(value)
      )
        throw new Error("Invalid answer option");
      if (
        q.type === "file" &&
        value &&
        !/^\/api\/files\/[a-f0-9-]+$/i.test(value)
      )
        throw new Error("Invalid file reference");
      cleaned[q.id] = value;
    }
  }
  return cleaned;
}
