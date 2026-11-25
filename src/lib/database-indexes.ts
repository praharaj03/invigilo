import type { IndexDescription } from "mongodb";
// Additive definitions shared by runtime initialization and the deployment script.
// Never drop or change a unique constraint here without a separate data migration.
export const DATABASE_INDEXES: Record<string, IndexDescription[]> = {
  profiles: [{ key: { id: 1 }, unique: true }],
  exams: [
    { key: { id: 1 }, unique: true },
    { key: { code: 1 }, unique: true },
    { key: { ownerId: 1, createdAt: -1, id: -1 } },
    { key: { "questions.image": 1 } },
  ],
  attempts: [
    { key: { id: 1 }, unique: true },
    { key: { examId: 1, studentId: 1 }, unique: true },
    { key: { studentId: 1, startedAt: -1, id: -1 } },
    { key: { examId: 1, startedAt: -1, id: -1 } },
    { key: { examId: 1, status: 1 } },
  ],
  files: [{ key: { id: 1 }, unique: true }],
  subscriptions: [{ key: { userId: 1 }, unique: true }],
  billingAccounts: [
    { key: { userId: 1 }, unique: true },
    { key: { customerId: 1 }, unique: true },
  ],
  billingAlerts: [
    { key: { eventId: 1 }, unique: true },
    { key: { userId: 1, created: -1, eventId: -1 } },
  ],
  recordings: [
    { key: { id: 1 }, unique: true },
    { key: { attemptId: 1, sequence: 1 }, unique: true },
  ],
  answerReviews: [
    { key: { attemptId: 1, questionId: 1, contentHash: 1 }, unique: true },
  ],
  answerReviewUsage: [{ key: { teacherId: 1, day: 1 }, unique: true }],
  providerCreditWallets: [{ key: { id: 1 }, unique: true }],
};
