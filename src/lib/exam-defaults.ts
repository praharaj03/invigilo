import type { Exam, Question } from "./types";

export function newQuestion(): Question {
  return {
    id: crypto.randomUUID(),
    type: "single",
    prompt: "",
    points: 1,
    options: ["Option A", "Option B", "Option C", "Option D"],
    correctAnswers: [],
  };
}

export function newExam(
  name = "",
): Omit<Exam, "id" | "ownerId" | "code" | "createdAt" | "resultsPublished"> {
  return {
    title: "",
    subject: "",
    teacherName: name,
    description: "",
    duration: 30,
    startsAt: new Date(Date.now() + 3_600_000).toISOString(),
    endsAt: new Date(Date.now() + 7_200_000).toISOString(),
    status: "draft",
    questions: [newQuestion()],
    fields: [],
    security: {
      fullscreen: false,
      strictFocus: true,
      blockClipboard: true,
      maxViolations: 3,
      shuffle: false,
    },
  };
}
