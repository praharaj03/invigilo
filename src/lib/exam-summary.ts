import { totalPoints, type Exam, type ExamSummary } from "./types";

export function examSummary(
  exam: Exam,
  counts = { submittedCount: 0, ungradedCount: 0 },
): ExamSummary {
  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject,
    code: exam.code,
    duration: exam.duration,
    startsAt: exam.startsAt,
    endsAt: exam.endsAt,
    status: exam.status,
    questionCount: exam.questions.length,
    totalPoints: totalPoints(exam),
    submittedCount: counts.submittedCount,
    ungradedCount: counts.ungradedCount,
  };
}
