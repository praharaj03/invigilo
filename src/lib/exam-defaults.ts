import type { Exam, Question } from "./types";

export function newQuestion(): Question {
  return {
    id: crypto.randomUUID(),
    type: "single",
    prompt: "",
    points: 0,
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
    duration: 0,
    startsAt: "",
    endsAt: "",
    status: "draft",
    questions: [newQuestion()],
    fields: [],
    monitoring: {
      camera: true,
      recording: false,
      recordAudio: false,
      faceDetection: true,
      phoneDetection: true,
      answerReview: false,
    },
    security: {
      fullscreen: false,
      strictFocus: true,
      blockClipboard: true,
      maxViolations: 3,
      shuffle: false,
    },
  };
}
