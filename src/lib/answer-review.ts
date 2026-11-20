export interface AnswerReview {
  kind: "text-ai" | "code-similarity";
  at: string;
  notice: string;
  score?: number;
  modelVersion?: string;
  compared?: number;
  scopeLimited?: boolean;
  matches?: { attemptId: string; studentName: string; similarity: number }[];
}
