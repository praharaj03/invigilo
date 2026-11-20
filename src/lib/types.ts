export const QUESTION_TYPES = {
  single: "Multiple choice",
  multiple: "Multiple select",
  true_false: "True / false",
  short: "Short answer",
  long: "Long answer",
  numeric: "Numerical answer",
  fill_blank: "Fill in the blank",
  matching: "Match the pairs",
  ordering: "Arrange in order",
  file: "File response",
} as const;
export type QuestionType = keyof typeof QUESTION_TYPES;
export type Role = "teacher" | "student";
export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export interface Question {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  options: string[];
  correctAnswers?: string[];
  image?: string;
  explanation?: string;
  matchChoices?: string[];
}
export interface Exam {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  teacherName: string;
  description: string;
  duration: number;
  startsAt: string;
  endsAt: string;
  status: "draft" | "published";
  code: string;
  createdAt: string;
  questions: Question[];
  fields: { id: string; label: string; required: boolean }[];
  security: {
    fullscreen: boolean;
    strictFocus: boolean;
    blockClipboard: boolean;
    maxViolations: number;
    shuffle: boolean;
  };
  resultsPublished: boolean;
}
export type Answer = string | string[];
export type Answers = Record<string, Answer>;
export interface Violation {
  type: string;
  at: string;
}
export interface Attempt {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  details: Record<string, string>;
  answers: Answers;
  startedAt: string;
  deadline: string;
  lastSeen: string;
  clientId: string;
  revision: number;
  status: "active" | "submitted" | "terminated";
  submittedAt?: string;
  reason?: string;
  violations: Violation[];
  marks: Record<string, number>;
  score?: number;
  graded: boolean;
  remarks: string;
  feedback?: { rating: number; ease: number; comment: string; at: string };
}
export type AttemptSummary = Omit<Attempt, "answers" | "clientId" | "revision">;
export interface Page<T> {
  items: T[];
  total: number;
  nextCursor: string | null;
}
export interface StudentResult extends AttemptSummary {
  examTitle: string;
  totalPoints: number;
  resultsPublished: boolean;
}
export type ExamSummary = Pick<
  Exam,
  | "id"
  | "title"
  | "subject"
  | "code"
  | "duration"
  | "startsAt"
  | "endsAt"
  | "status"
> & {
  questionCount: number;
  totalPoints: number;
  submittedCount: number;
  ungradedCount: number;
};
export const totalPoints = (exam: Pick<Exam, "questions">) =>
  exam.questions.reduce((sum, q) => sum + q.points, 0);
export function examState(exam: Pick<Exam, "status" | "startsAt" | "endsAt">) {
  if (exam.status === "draft") return "Draft";
  if (Date.now() < new Date(exam.startsAt).getTime()) return "Scheduled";
  if (Date.now() > new Date(exam.endsAt).getTime()) return "Completed";
  return "Live";
}
