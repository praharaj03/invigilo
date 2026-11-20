import {
  cleanAnswers,
  enforceTime,
  finalize,
  studentAttempt,
  studentExam,
} from "./exam-logic";
import { examSchema, feedbackSchema } from "./validation";
import { newExam, newQuestion } from "./exam-defaults";
import { examSummary } from "./exam-summary";
import { attemptSummary } from "./attempt-summary";
import { readPage, pageArray, listSearch } from "./pagination";
import {
  totalPoints,
  examState,
  type Attempt,
  type Exam,
  type Profile,
} from "./types";
const KEY = "invigilo-demo-v1";
const teacher: Profile = {
  id: "demo-teacher",
  name: "Sarah Wilson",
  email: "sarah@example.com",
  role: "teacher",
};
const student: Profile = {
  id: "demo-student",
  name: "Alex Morgan",
  email: "alex@example.com",
  role: "student",
};
interface Store {
  exams: Exam[];
  attempts: Attempt[];
  role: "teacher" | "student";
}
function seed(): Store {
  const q1 = {
    ...newQuestion(),
    prompt:
      "Which data structure follows the First In, First Out (FIFO) principle?",
    options: ["Stack", "Queue", "Binary tree", "Graph"],
    correctAnswers: ["Queue"],
    points: 5,
  };
  const q2 = {
    ...newQuestion(),
    prompt: "Select all the linear data structures.",
    type: "multiple" as const,
    options: ["Array", "Linked list", "Graph", "Stack"],
    correctAnswers: ["Array", "Linked list", "Stack"],
    points: 5,
  };
  const q3 = {
    ...newQuestion(),
    prompt:
      "Explain the difference between a stack and a queue. Include one real-world use case for each.",
    type: "long" as const,
    options: [],
    points: 10,
  };
  const common = {
    ...newExam("Sarah Wilson"),
    monitoring: {
      camera: false,
      recording: false,
      recordAudio: false,
      faceDetection: false,
      phoneDetection: false,
      answerReview: false,
    },
    ownerId: teacher.id,
    createdAt: new Date().toISOString(),
    resultsPublished: false,
    description:
      "A short assessment of the concepts we explored in class. Read each question carefully and keep this window open throughout your exam.",
    questions: [q1, q2, q3],
  };
  const exams: Exam[] = [
    {
      ...common,
      id: crypto.randomUUID(),
      title: "Data Structures & Algorithms",
      subject: "Computer Science",
      code: "DEMO2026",
      status: "published",
      startsAt: new Date(Date.now() - 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 86_400_000).toISOString(),
      duration: 45,
    },
    {
      ...common,
      id: crypto.randomUUID(),
      title: "Mathematics · Midterm",
      subject: "Mathematics",
      code: "MATH2026",
      status: "published",
      duration: 60,
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 90_000_000).toISOString(),
    },
    {
      ...common,
      id: crypto.randomUUID(),
      title: "Introduction to Physics",
      subject: "Physics",
      code: "PHYS2026",
      status: "draft",
      duration: 30,
    },
  ];
  const attempts: Attempt[] = ["Jamie Chen", "Riya Sharma", "Oliver Smith"].map(
    (name, i) => ({
      id: crypto.randomUUID(),
      examId: exams[0].id,
      studentId: `sample-${i}`,
      studentName: name,
      studentEmail: `${name.split(" ")[0].toLowerCase()}@example.com`,
      details: {},
      answers: {
        [q1.id]: i === 1 ? "Stack" : "Queue",
        [q2.id]: ["Array", "Linked list", "Stack"],
        [q3.id]:
          "A stack uses last in, first out, like an undo history. A queue uses first in, first out, like jobs waiting to be printed.",
      },
      startedAt: new Date(Date.now() - 3_000_000).toISOString(),
      deadline: new Date(Date.now() - 300_000).toISOString(),
      lastSeen: new Date(Date.now() - 300_000).toISOString(),
      clientId: crypto.randomUUID(),
      revision: 1,
      status: "submitted",
      submittedAt: new Date(Date.now() - 300_000).toISOString(),
      violations: [],
      marks: {
        [q1.id]: i === 1 ? 0 : 5,
        [q2.id]: 5,
        ...(i === 0 ? { [q3.id]: 8 } : {}),
      },
      score: i === 0 ? 18 : undefined,
      graded: i === 0,
      remarks: i === 0 ? "Clear explanations. Well done!" : "",
      reason: "Submitted by student",
      feedback: {
        rating: 5,
        ease: 4,
        comment: "Easy to use!",
        at: new Date().toISOString(),
      },
    }),
  );
  return { exams, attempts, role: "teacher" };
}
export function demoStore(): Store {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      /* reset corrupt demo data */
    }
  }
  const data = seed();
  save(data);
  return data;
}
function save(data: Store) {
  localStorage.setItem(KEY, JSON.stringify(data));
}
export function demoProfile() {
  return demoStore().role === "teacher" ? teacher : student;
}
export function setDemoRole(role: Store["role"]) {
  const data = demoStore();
  data.role = role;
  save(data);
  return demoProfile();
}
export async function demoRequest(
  path: string,
  method = "GET",
  payload?: unknown,
): Promise<unknown> {
  const data = demoStore();
  const user = demoProfile();
  const url = new URL(path, "http://invigilo.local");
  const p = url.pathname.replace(/^\/api\//, "").split("/");
  const value = payload as Record<string, unknown>;
  if (p[0] === "session") return { profile: user };
  if (p[0] === "profile") return setDemoRole(value.role as Store["role"]);
  if (p[0] === "exams") {
    if (user.role !== "teacher")
      throw new Error("Switch to the teacher demo first.");
    if (
      (p.length === 1 || (p[1] === "summary" && p.length === 2)) &&
      method === "GET"
    ) {
      const exams = new Map(data.exams.map((exam) => [exam.id, exam]));
      data.attempts = data.attempts.map((attempt) =>
        enforceTime(attempt, exams.get(attempt.examId)!),
      );
      save(data);
      const counts = new Map<
        string,
        { submittedCount: number; ungradedCount: number }
      >();
      for (const attempt of data.attempts) {
        if (attempt.status === "active") continue;
        const count = counts.get(attempt.examId) || {
          submittedCount: 0,
          ungradedCount: 0,
        };
        count.submittedCount++;
        if (!attempt.graded) count.ungradedCount++;
        counts.set(attempt.examId, count);
      }
      const query = listSearch(url.searchParams).toLowerCase();
      const status = url.searchParams.get("status") || "All exams";
      const matches = data.exams.filter(
        (exam) =>
          `${exam.title} ${exam.subject} ${exam.code}`
            .toLowerCase()
            .includes(query) &&
          (status === "All exams" || examState(exam) === status),
      );
      const page = pageArray(
        matches,
        readPage(url.searchParams),
        (exam) => exam.createdAt,
      );
      return {
        ...page,
        items: page.items.map((exam) => examSummary(exam, counts.get(exam.id))),
      };
    }
    if (p.length === 1 && method === "POST") {
      const validated = validateDemoExam(payload);
      const exam: Exam = {
        ...validated,
        id: crypto.randomUUID(),
        ownerId: teacher.id,
        code: crypto.randomUUID().slice(0, 8).toUpperCase(),
        createdAt: new Date().toISOString(),
        resultsPublished: false,
      };
      data.exams.unshift(exam);
      save(data);
      return exam;
    }
    const exam = data.exams.find((e) => e.id === p[1]);
    if (!exam) throw new Error("Exam not found.");
    if (p[2] === "submissions") {
      data.attempts = data.attempts.map((a) =>
        a.examId === exam.id ? enforceTime(a, exam) : a,
      );
      save(data);
      const query = listSearch(url.searchParams).toLowerCase();
      return pageArray(
        data.attempts
          .filter(
            (a) =>
              a.examId === exam.id &&
              `${a.studentName} ${a.studentEmail}`
                .toLowerCase()
                .includes(query),
          )
          .map(attemptSummary),
        readPage(url.searchParams),
        (a) => a.startedAt,
      );
    }
    if (p[2] === "visibility") {
      exam.resultsPublished = value.published as boolean;
      save(data);
      return exam;
    }
    if (method === "PATCH") {
      if (Date.now() >= Date.parse(exam.startsAt))
        throw new Error("The exam has started; editing is locked.");
      Object.assign(exam, validateDemoExam(payload));
      save(data);
    }
    return exam;
  }
  if (p[0] === "join") {
    if (user.role !== "student")
      throw new Error("Switch to the student demo to join an exam.");
    const exam = data.exams.find(
      (e) => e.code === p[1].toUpperCase() && e.status === "published",
    );
    if (!exam) throw new Error("No published exam matches this code.");
    if (method === "GET")
      return {
        ...studentExam(exam),
        questions: undefined,
        questionCount: exam.questions.length,
        totalPoints: totalPoints(exam),
      };
    if (Date.now() < Date.parse(exam.startsAt))
      throw new Error("This exam has not started yet.");
    if (Date.now() >= Date.parse(exam.endsAt))
      throw new Error("The exam window has closed.");
    let attempt = data.attempts.find(
      (a) => a.examId === exam.id && a.studentId === student.id,
    );
    if (!attempt) {
      if (
        data.attempts.some(
          (a) =>
            a.studentId === student.id && a.status !== "active" && !a.feedback,
        )
      )
        throw new Error(
          "Complete the pending site feedback in your workspace before starting another exam.",
        );
      for (const field of exam.fields)
        if (
          field.required &&
          !(value.details as Record<string, string>)[field.id]
        )
          throw new Error(`${field.label} is required.`);
      attempt = {
        id: crypto.randomUUID(),
        examId: exam.id,
        studentId: student.id,
        studentName: student.name,
        studentEmail: student.email,
        details: value.details as Record<string, string>,
        answers: {},
        startedAt: new Date().toISOString(),
        deadline: new Date(
          Math.min(
            Date.now() + exam.duration * 60_000,
            Date.parse(exam.endsAt),
          ),
        ).toISOString(),
        lastSeen: new Date().toISOString(),
        clientId: value.clientId as string,
        revision: 0,
        status: "active",
        violations: [],
        marks: {},
        graded: false,
        remarks: "",
      };
      data.attempts.push(attempt);
    } else {
      Object.assign(attempt, enforceTime(attempt, exam));
    }
    save(data);
    return {
      attempt: studentAttempt(attempt, exam.resultsPublished),
      exam: studentExam(exam),
    };
  }
  if (p[0] === "attempts") {
    if (p.length === 1) {
      data.attempts = data.attempts.map((a) =>
        enforceTime(
          a,
          data.exams.find((e) => e.id === a.examId)!,
        ),
      );
      save(data);
      const results = data.attempts
        .filter((a) => a.studentId === student.id)
        .map((a) => {
          const exam = data.exams.find((e) => e.id === a.examId)!;
          return {
            ...attemptSummary(studentAttempt(a, exam.resultsPublished)),
            examTitle: exam.title,
            totalPoints: totalPoints(exam),
            resultsPublished: exam.resultsPublished,
          };
        });
      return pageArray(results, readPage(url.searchParams), (a) => a.startedAt);
    }
    const attempt = data.attempts.find((a) => a.id === p[1]);
    if (!attempt) throw new Error("Attempt not found.");
    const exam = data.exams.find((e) => e.id === attempt.examId)!;
    Object.assign(attempt, enforceTime(attempt, exam));
    if (p[2] === "grade") {
      const marks = value.marks as Record<string, number>;
      for (const q of exam.questions)
        if (
          marks[q.id] === undefined ||
          marks[q.id] < 0 ||
          marks[q.id] > q.points
        )
          throw new Error("Check the marks for each question.");
      attempt.marks = Object.fromEntries(
        exam.questions.map((q) => [q.id, marks[q.id]]),
      );
      attempt.remarks = value.remarks as string;
      attempt.graded = true;
      attempt.score = Object.values(attempt.marks).reduce((s, n) => s + n, 0);
    } else if (p[2] === "feedback") {
      attempt.feedback = {
        ...feedbackSchema.parse(payload),
        at: new Date().toISOString(),
      };
    } else if (attempt.status === "active" && p[2] === "events") {
      const type = value.type as string;
      const counts =
        ["offline", "page_exit", "shortcut"].includes(type) ||
        (type === "clipboard" && exam.security.blockClipboard) ||
        (["focus", "visibility"].includes(type) && exam.security.strictFocus) ||
        (type === "fullscreen" && exam.security.fullscreen);
      if (counts)
        attempt.violations.push({ type, at: new Date().toISOString() });
      if (
        ["offline", "page_exit"].includes(type) ||
        attempt.violations.length >= exam.security.maxViolations
      )
        Object.assign(
          attempt,
          finalize(
            attempt,
            exam,
            type === "offline"
              ? "Internet connection lost"
              : "Security violation limit reached",
            true,
          ),
        );
    } else if (
      attempt.status === "active" &&
      (method === "PATCH" || p[2] === "submit")
    ) {
      if ((value.revision as number) > attempt.revision) {
        const raw = value.answers as Attempt["answers"];
        const sanitized = { ...raw };
        const files: Attempt["answers"] = {};
        for (const q of exam.questions.filter((q) => q.type === "file")) {
          const file = raw[q.id];
          if (typeof file === "string" && file.startsWith("data:")) {
            if (file.length > 810000)
              throw new Error("Demo file is too large.");
            files[q.id] = file;
            delete sanitized[q.id];
          }
        }
        attempt.answers = { ...cleanAnswers(sanitized, exam), ...files };
        attempt.revision = value.revision as number;
        if (Array.isArray(value.reviewIds))
          attempt.reviewIds = [
            ...new Set(
              (value.reviewIds as string[]).filter((id) =>
                exam.questions.some((q) => q.id === id),
              ),
            ),
          ];
      }
      attempt.lastSeen = new Date().toISOString();
      if (p[2] === "submit") Object.assign(attempt, finalize(attempt, exam));
    }
    save(data);
    const safe =
      user.role === "teacher"
        ? attempt
        : studentAttempt(attempt, exam.resultsPublished);
    return method === "GET"
      ? {
          attempt: safe,
          exam: user.role === "teacher" ? exam : studentExam(exam),
        }
      : p[2] === "grade" || p[2] === "feedback"
        ? safe
        : { attempt: safe };
  }
  throw new Error("This action requires live service configuration.");
}
function validateDemoExam(payload: unknown) {
  const raw = payload as Exam;
  const validated = examSchema.parse({
    ...raw,
    questions: raw.questions.map((q) => ({
      ...q,
      image: q.image?.startsWith("data:") ? undefined : q.image,
    })),
  });
  return {
    ...validated,
    questions: validated.questions.map((q, i) => ({
      ...q,
      image: raw.questions[i].image,
    })),
  };
}
