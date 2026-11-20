import "server-only";
export type FileRecord = {
  id: string;
  ownerId: string;
  url: string;
  contentType: string;
  name: string;
  attemptId?: string;
  questionId?: string;
};
