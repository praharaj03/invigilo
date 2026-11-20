import { beforeEach, describe, expect, it } from "vitest";
import { demoRequest, demoStore, setDemoRole } from "../../src/lib/demo";
import type { Attempt, Exam, ExamSummary, Page } from "../../src/lib/types";
beforeEach(() => {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
});
describe("isolated browser demo", () => {
  it("returns dashboard counts without question bodies or student responses", async () => {
    const data = demoStore();
    const { items: summaries } = (await demoRequest(
      "/api/exams/summary",
    )) as Page<ExamSummary>;
    expect(
      summaries.find((item) => item.id === data.exams[0].id),
    ).toMatchObject({
      id: data.exams[0].id,
      questionCount: 3,
      totalPoints: 20,
      submittedCount: 3,
      ungradedCount: 2,
    });
    expect(summaries[0]).not.toHaveProperty("questions");
    expect(JSON.stringify(summaries)).not.toContain("studentEmail");
    expect(
      summaries.find((item) => item.id === data.exams[1].id)?.submittedCount,
    ).toBe(0);
  });
  it("persists a sample workspace and supports explicit role switching", () => {
    const first = demoStore();
    expect(demoStore().exams[0].id).toBe(first.exams[0].id);
    expect(setDemoRole("student").role).toBe("student");
  });
  it("lets a student join, submit, and complete mandatory feedback", async () => {
    setDemoRole("student");
    const started = (await demoRequest("/api/join/DEMO2026/start", "POST", {
      clientId: crypto.randomUUID(),
      details: {},
      consent: true,
    })) as { attempt: Attempt; exam: Exam };
    expect(JSON.stringify(started.exam)).not.toContain("correctAnswers");
    const result = (await demoRequest(
      `/api/attempts/${started.attempt.id}/submit`,
      "POST",
      { revision: 1, answers: { [started.exam.questions[0].id]: "Queue" } },
    )) as { attempt: Attempt };
    expect(result.attempt.status).toBe("submitted");
    expect(result.attempt.marks).toEqual({});
    const feedback = (await demoRequest(
      `/api/attempts/${started.attempt.id}/feedback`,
      "POST",
      { rating: 5, ease: 5, comment: "Easy to use" },
    )) as Attempt;
    expect(feedback.feedback?.rating).toBe(5);
  });
  it("keeps a demo response attachment across submission", async () => {
    const data = demoStore();
    data.exams[0].questions[0].type = "file";
    localStorage.setItem("invigilo-demo-v1", JSON.stringify(data));
    setDemoRole("student");
    const { attempt, exam } = (await demoRequest(
      "/api/join/DEMO2026/start",
      "POST",
      { clientId: crypto.randomUUID(), details: {}, consent: true },
    )) as { attempt: Attempt; exam: Exam };
    const attachment = "data:text/plain;base64," + "a".repeat(30000);
    const result = (await demoRequest(
      `/api/attempts/${attempt.id}/submit`,
      "POST",
      { revision: 1, answers: { [exam.questions[0].id]: attachment } },
    )) as { attempt: Attempt };
    expect(result.attempt.answers[exam.questions[0].id]).toBe(attachment);
  });
});
