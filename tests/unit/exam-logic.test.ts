import { describe, expect, it } from "vitest";
import {
  cleanAnswers,
  enforceTime,
  finalize,
  gradeMcq,
  studentAttempt,
  studentExam,
} from "../../src/lib/exam-logic";
import { examSchema } from "../../src/lib/validation";
import type { Attempt, Exam } from "../../src/lib/types";
const exam: Exam = {
  id: crypto.randomUUID(),
  ownerId: "teacher",
  title: "A thoughtful exam",
  subject: "Science",
  teacherName: "Teacher",
  description: "",
  duration: 30,
  startsAt: new Date(Date.now() - 60000).toISOString(),
  endsAt: new Date(Date.now() + 3600000).toISOString(),
  status: "published",
  code: "TEST1234",
  createdAt: new Date().toISOString(),
  questions: [
    {
      id: crypto.randomUUID(),
      type: "single",
      prompt: "Choose one",
      options: ["A", "B"],
      correctAnswers: ["A"],
      points: 2,
      explanation: "Private marking rubric",
    },
    {
      id: crypto.randomUUID(),
      type: "multiple",
      prompt: "Choose several",
      options: ["A", "B", "C"],
      correctAnswers: ["A", "C"],
      points: 3,
    },
    {
      id: crypto.randomUUID(),
      type: "long",
      prompt: "Explain",
      options: [],
      points: 5,
    },
  ],
  fields: [],
  security: {
    fullscreen: false,
    strictFocus: true,
    blockClipboard: true,
    maxViolations: 3,
    shuffle: false,
  },
  resultsPublished: false,
};
function attempt(): Attempt {
  return {
    id: crypto.randomUUID(),
    examId: exam.id,
    studentId: "student",
    studentName: "Student",
    studentEmail: "student@example.com",
    details: {},
    answers: {},
    startedAt: new Date().toISOString(),
    deadline: new Date(Date.now() + 60000).toISOString(),
    lastSeen: new Date().toISOString(),
    clientId: crypto.randomUUID(),
    revision: 0,
    status: "active",
    violations: [],
    marks: {},
    graded: false,
    remarks: "",
  };
}
describe("MCQ grading", () => {
  it("grades only keyed MCQs and leaves written answers for review", () => {
    const result = gradeMcq(exam.questions, {
      [exam.questions[0].id]: "A",
      [exam.questions[1].id]: ["C", "A"],
      [exam.questions[2].id]: "Some answer",
    });
    expect(result).toEqual({
      [exam.questions[0].id]: 2,
      [exam.questions[1].id]: 3,
    });
  });
  it("requires an exact multi-select match with no extra or missing options", () => {
    expect(
      gradeMcq(exam.questions, { [exam.questions[1].id]: ["A", "B", "C"] })[
        exam.questions[1].id
      ],
    ).toBe(0);
    expect(
      gradeMcq(exam.questions, { [exam.questions[1].id]: ["A"] })[
        exam.questions[1].id
      ],
    ).toBe(0);
  });
  it("does not assign automatic marks when no key is set", () => {
    expect(
      gradeMcq([{ ...exam.questions[0], correctAnswers: [] }], {}),
    ).toEqual({});
  });
  it("leaves mixed-format work under review until manually marked", () => {
    const final = finalize(attempt(), exam);
    expect(final.graded).toBe(false);
    expect(final.score).toBeUndefined();
  });
  it("finishes an entirely keyed MCQ exam with a calculated score", () => {
    const a = attempt();
    a.answers = {
      [exam.questions[0].id]: "A",
      [exam.questions[1].id]: ["C", "A"],
    };
    const final = finalize(a, {
      ...exam,
      questions: exam.questions.slice(0, 2),
    });
    expect(final.graded).toBe(true);
    expect(final.score).toBe(5);
  });
});
describe("attempt security", () => {
  it("uses server deadlines even if the client still reports an active timer", () => {
    const a = attempt();
    a.deadline = new Date(Date.now() - 1).toISOString();
    expect(enforceTime(a, exam).reason).toBe("Time limit reached");
  });
  it("terminates on stale heartbeat", () => {
    const a = attempt();
    a.lastSeen = new Date(Date.now() - 36000).toISOString();
    const final = enforceTime(a, exam);
    expect(final.status).toBe("terminated");
    expect(final.reason).toBe("Connection heartbeat lost");
  });
  it("does not reopen or recalculate an already submitted attempt", () => {
    const a = {
      ...attempt(),
      status: "submitted" as const,
      marks: { manual: 4 },
      score: 4,
    };
    expect(finalize(a, exam)).toBe(a);
  });
  it("removes every answer key and private marking note from student question data", () => {
    const safe = studentExam(exam);
    expect(JSON.stringify(safe)).not.toContain("correctAnswers");
    expect(JSON.stringify(safe)).not.toContain("Private marking rubric");
  });
  it("does not expose matching pairs or the authored ordering solution", () => {
    const safe = studentExam({
      ...exam,
      questions: [
        {
          ...exam.questions[0],
          type: "matching",
          options: ["Stack → LIFO", "Queue → FIFO"],
        },
        {
          ...exam.questions[0],
          type: "ordering",
          options: ["Zebra", "Apple", "Moon"],
        },
      ],
    });
    expect(safe.questions[0].options).toEqual(["Stack", "Queue"]);
    expect(safe.questions[0].matchChoices).toEqual(["FIFO", "LIFO"]);
    expect(safe.questions[1].options).toEqual(["Apple", "Moon", "Zebra"]);
  });
  it("hides all marks, score and remarks before results are released", () => {
    const safe = studentAttempt(
      { ...attempt(), marks: { a: 5 }, score: 5, remarks: "Teacher notes" },
      false,
    );
    expect(safe.score).toBeUndefined();
    expect(safe.marks).toEqual({});
    expect(safe.remarks).toBe("");
  });
  it("exposes marks and remarks after release", () => {
    const a = { ...attempt(), score: 5, remarks: "Great work" };
    expect(studentAttempt(a, true).remarks).toBe("Great work");
  });
  it("rejects forged selection values and ignores unknown question IDs", () => {
    expect(() =>
      cleanAnswers({ [exam.questions[0].id]: "Forged" }, exam),
    ).toThrow();
    expect(cleanAnswers({ unknown: "Injected" }, exam)).toEqual({});
  });
  it("deduplicates multiple choice selections", () => {
    expect(
      cleanAnswers({ [exam.questions[1].id]: ["A", "A"] }, exam)[
        exam.questions[1].id
      ],
    ).toEqual(["A"]);
  });
  it("rejects arbitrary response file URLs", () => {
    const fileExam = {
      ...exam,
      questions: [{ ...exam.questions[0], type: "file" as const, options: [] }],
    };
    expect(() =>
      cleanAnswers(
        { [exam.questions[0].id]: "https://external.example/attack" },
        fileExam,
      ),
    ).toThrow("Invalid file");
  });
});
describe("exam validation", () => {
  it("rejects an end time before the start", () => {
    expect(
      examSchema.safeParse({ ...exam, endsAt: exam.startsAt }).success,
    ).toBe(false);
  });
  it("rejects duplicate question IDs", () => {
    expect(
      examSchema.safeParse({
        ...exam,
        questions: [exam.questions[0], exam.questions[0]],
      }).success,
    ).toBe(false);
  });
  it("rejects answer keys that do not belong to the options", () => {
    expect(
      examSchema.safeParse({
        ...exam,
        questions: [{ ...exam.questions[0], correctAnswers: ["Forged"] }],
      }).success,
    ).toBe(false);
  });
  it("accepts a complete valid exam", () => {
    expect(examSchema.safeParse(exam).success).toBe(true);
  });
});
