// Creates two reserved Clerk test accounts, then removes only this run's accounts and MongoDB records.
import nextEnv from "@next/env";
import { chromium, expect } from "@playwright/test";
import { clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";
import { createClerkClient } from "@clerk/backend";
import { MongoClient } from "mongodb";
import { mkdir } from "node:fs/promises";
import { del } from "@vercel/blob";
import { runMediaChecks } from "./media-flow-check.mjs";
import {
  completeExamEnvironment,
  checkReadinessFailures,
} from "./exam-readiness-check.mjs";
nextEnv.loadEnvConfig(process.cwd());
if (
  process.env.TEST_ISOLATED_RUN !== "true" ||
  !process.env.MONGODB_DB?.startsWith("invigilo_verify_")
)
  throw new Error(
    "Use npm run test:e2e to run against an isolated verification database.",
  );
if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_"))
  throw new Error("This check only runs against a Clerk development instance.");
await clerkSetup();
await mkdir("artifacts", { recursive: true });
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const mongo = new MongoClient(process.env.MONGODB_URI);
await mongo.connect();
const database = mongo.db(process.env.MONGODB_DB || "invigilo");
const run = `invigilo-e2e-${Date.now()}`;
const addresses = [
  `${run}-teacher+clerk_test@example.com`,
  `${run}-student+clerk_test@example.com`,
];
const testUsers = [];
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVh0AAAAASUVORK5CYII=",
  "base64",
);
let imageUrl;
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
  ],
});
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
async function signup(role, address) {
  const context = await browser.newContext({
    permissions: ["camera", "microphone"],
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(30000);
  await setupClerkTestingToken({ page });
  await page.goto(`${base}/sign-up`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Your name").fill(`E2E ${role} ${run}`);
  await page.getByLabel("Email address").fill(address);
  await page
    .getByLabel("Password", { exact: true })
    .fill("Invigilo-E2E-Strong!74");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  try {
    await page.getByLabel("Verification code").waitFor({ timeout: 20000 });
  } catch (error) {
    console.log(
      JSON.stringify({
        stage: "sign-up",
        message: await page.locator("[role=alert]").allTextContents(),
      }),
    );
    throw error;
  }
  await page.getByLabel("Verification code").fill("424242");
  await page.getByRole("button", { name: "Verify & continue" }).click();
  await page.waitForURL("**/workspace", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  const result = await clerk.users.getUserList({ emailAddress: [address] });
  const user = result.data[0];
  if (!user) throw new Error("Test account not found after verification.");
  await clerk.users.updateUserMetadata(user.id, {
    privateMetadata: { invigiloE2E: run },
  });
  testUsers.push(user.id);
  await page
    .getByRole("button", {
      name: role === "teacher" ? "I’m a teacher" : "I’m a student",
    })
    .click();
  await expect(
    page.getByRole("heading", { name: /Good to see you/ }),
  ).toBeVisible({ timeout: 25000 });
  console.log(
    JSON.stringify({
      stage: `custom sign-up + email verification + ${role} onboarding`,
      passed: true,
    }),
  );
  return { context, page };
}
async function request(page, path, method = "GET", data) {
  const response = await page.request.fetch(`${base}${path}`, {
    method,
    data,
    timeout: 60000,
  });
  const result = await response.json();
  if (!response.ok())
    throw new Error(`${method} ${path}: ${response.status()} ${result.error}`);
  return result;
}
try {
  const teacher = await signup("teacher", addresses[0]);
  await expect(
    teacher.page.getByRole("heading", { name: /Your exams/ }),
  ).toBeVisible({ timeout: 20000 });
  await teacher.page.screenshot({
    path: "artifacts/teacher-live-desktop.png",
    fullPage: true,
  });
  await teacher.page.goto(`${base}/workspace/new`, {
    waitUntil: "domcontentloaded",
  });
  await teacher.page.getByLabel("Exam name").fill(`${run} assessment`);
  await teacher.page
    .getByLabel("Subject", { exact: false })
    .fill("Computer Science");
  await teacher.page
    .getByRole("button", { name: /Questions/ })
    .first()
    .click();
  await teacher.page.getByLabel("Marks", { exact: true }).fill("2");
  await teacher.page
    .getByLabel("Question *", { exact: true })
    .fill("Which structure uses FIFO?");
  await teacher.page.getByLabel("Correct answer 2 for question 1").check();
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const response = teacher.page.waitForResponse(
      (r) => r.url().endsWith("/api/files") && r.request().method() === "POST",
    );
    await teacher.page.locator("input[type=file]").setInputFiles({
      name: "diagram.png",
      mimeType: "image/png",
      buffer: png,
    });
    const uploaded = await response;
    expect(uploaded.status()).toBe(201);
    imageUrl = (await uploaded.json()).url;
    expect(imageUrl).toMatch(/^\/api\/files\//);
    await teacher.page.waitForFunction(() => {
      const img = document.querySelector(".image-preview img");
      return img?.complete && img.naturalWidth > 0;
    });
  }
  await teacher.page
    .getByRole("button", { name: "Save draft", exact: true })
    .click();
  await teacher.page.waitForURL(/\/workspace\/exams\//, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  let exams = await request(teacher.page, "/api/exams");
  const savedExam = exams.items.find((e) => e.title === `${run} assessment`);
  let exam = savedExam
    ? await request(teacher.page, `/api/exams/${savedExam.id}`)
    : null;
  if (!exam) throw new Error("Saved exam was not persisted.");
  expect(exam._id).toBeUndefined();
  const extra = {
    id: crypto.randomUUID(),
    type: "long",
    prompt: "Explain a stack and a queue.",
    points: 4,
    options: [],
    explanation: "Look for LIFO and FIFO.",
  };
  const fileQuestion = {
    id: crypto.randomUUID(),
    type: "file",
    prompt: "Attach your notes.",
    points: 2,
    options: [],
  };
  exam = await request(teacher.page, `/api/exams/${exam.id}`, "PATCH", {
    ...exam,
    duration: 3,
    questions: [...exam.questions, extra, ...(imageUrl ? [fileQuestion] : [])],
    fields: [{ id: crypto.randomUUID(), label: "Student ID", required: true }],
    status: "published",
    monitoring: {
      camera: false,
      recording: false,
      recordAudio: false,
      faceDetection: false,
      phoneDetection: false,
      answerReview: false,
    },
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 1200000).toISOString(),
    security: {
      ...exam.security,
      strictFocus: false,
      fullscreen: false,
      blockClipboard: true,
    },
  });
  const student = await signup("student", addresses[1]);
  const denied = await student.page.request.get(`${base}/api/exams/${exam.id}`);
  expect(denied.status()).toBe(403);
  if (imageUrl)
    expect((await student.page.request.get(base + imageUrl)).status()).toBe(
      404,
    );
  await checkReadinessFailures(student.page, exam.code, base);
  expect(
    await database
      .collection("attempts")
      .countDocuments({ studentId: testUsers[1] }),
  ).toBe(0);
  await student.page.goto(`${base}/join/${exam.code}`, {
    waitUntil: "domcontentloaded",
  });
  await student.page.getByLabel("Student ID").fill("E2E-001");
  await completeExamEnvironment(student.page);
  const startResponse = student.page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/join/${exam.code}/start`) &&
      response.request().method() === "POST",
  );
  await student.page.getByRole("button", { name: "Begin exam" }).click();
  expect((await (await startResponse).json()).attempt._id).toBeUndefined();
  await student.page.waitForURL(/\/exam\//, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  if (imageUrl) {
    await student.page.waitForFunction(() => {
      const img = document.querySelector(".question-image");
      return img?.complete && img.naturalWidth > 0;
    });
    expect((await student.page.request.get(base + imageUrl)).status()).toBe(
      200,
    );
  }
  const attemptId = new URL(student.page.url()).pathname.split("/").pop();
  await student.page.getByText("Option B", { exact: true }).click();
  await student.page.getByRole("button", { name: "Next question" }).click();
  await student.page
    .getByLabel("Your answer", { exact: true })
    .fill("A stack uses LIFO. A queue uses FIFO.");
  if (imageUrl) {
    await student.page.getByRole("button", { name: "Next question" }).click();
    const upload = student.page.waitForResponse(
      (r) => r.url().endsWith("/api/files") && r.request().method() === "POST",
    );
    await student.page.locator("input[type=file]").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("My answer notes: FIFO queues and LIFO stacks."),
    });
    expect((await upload).status()).toBe(201);
    await expect(
      student.page.getByText("Response attached", { exact: true }),
    ).toBeVisible();
  }
  const detail = await request(student.page, `/api/attempts/${attemptId}`);
  expect(JSON.stringify(detail.exam)).not.toContain("correctAnswers");
  expect(JSON.stringify(detail.exam)).not.toContain("Look for LIFO");
  await student.page.screenshot({
    path: "artifacts/exam-live-desktop.png",
    fullPage: true,
  });
  await student.page
    .getByRole("button", { name: "Submit exam", exact: true })
    .click();
  await student.page.getByRole("button", { name: "Submit my exam" }).click();
  await student.page.waitForURL(/\/feedback\//, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  await student.page
    .getByRole("button", { name: "5 stars", exact: true })
    .click();
  await student.page.locator('input[name=ease][value="5"]').check();
  await student.page
    .getByRole("button", { name: "Send feedback & finish" })
    .click();
  await expect(
    student.page.getByRole("heading", {
      name: "Every effort moves you forward.",
    }),
  ).toBeVisible();
  const before = await request(student.page, "/api/attempts");
  expect(before.items[0].score).toBeUndefined();
  expect(before.items[0].marks).toEqual({});
  expect(before.items[0].answers).toBeUndefined();
  expect(before.items[0].clientId).toBeUndefined();
  const pendingSummary = await request(teacher.page, "/api/exams/summary");
  expect(pendingSummary.items.find((item) => item.id === exam.id)).toEqual({
    id: exam.id,
    title: exam.title,
    subject: exam.subject,
    code: exam.code,
    duration: exam.duration,
    startsAt: exam.startsAt,
    endsAt: exam.endsAt,
    status: exam.status,
    questionCount: exam.questions.length,
    totalPoints: imageUrl ? 8 : 6,
    submittedCount: 1,
    ungradedCount: 1,
  });
  expect(
    (await student.page.request.get(`${base}/api/exams/summary`)).status(),
  ).toBe(403);
  await teacher.page.goto(`${base}/workspace/exams/${exam.id}/submissions`, {
    waitUntil: "domcontentloaded",
  });
  await teacher.page.getByRole("button", { name: "Mark answers" }).click();
  await expect(teacher.page.getByLabel("Marks for question 1")).toHaveValue(
    "2",
  );
  await teacher.page.getByLabel("Marks for question 2").fill("3");
  if (imageUrl) {
    await teacher.page.getByLabel("Marks for question 3").fill("2");
    const link = teacher.page.getByRole("link", {
      name: "Open response attachment",
    });
    expect(
      (
        await teacher.page.request.get(base + (await link.getAttribute("href")))
      ).status(),
    ).toBe(200);
  }
  await teacher.page
    .getByLabel("Remarks for this student")
    .fill("Clear examples. Keep practicing.");
  await teacher.page
    .getByRole("button", { name: "Save marks & remarks" })
    .click();
  await teacher.page
    .getByRole("button", { name: "Release results", exact: true })
    .click();
  await expect(
    teacher.page.getByRole("button", { name: "Hide results", exact: true }),
  ).toBeVisible();
  const gradedSummary = await request(teacher.page, "/api/exams/summary");
  expect(
    gradedSummary.items.find((item) => item.id === exam.id).ungradedCount,
  ).toBe(0);
  const dashboardRequests = [];
  const trackDashboard = (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith("/api/exams")) dashboardRequests.push(path);
  };
  teacher.page.on("request", trackDashboard);
  await teacher.page.goto(`${base}/workspace`, {
    waitUntil: "domcontentloaded",
  });
  await expect(
    teacher.page.getByRole("link", { name: exam.title, exact: true }),
  ).toBeVisible();
  teacher.page.off("request", trackDashboard);
  expect(dashboardRequests.length).toBeGreaterThan(0);
  expect([...new Set(dashboardRequests)]).toEqual(["/api/exams/summary"]);
  console.log(
    JSON.stringify({
      stage:
        "dashboard uses summary endpoint only; accurate grading counts without question/answer payloads",
      passed: true,
    }),
  );
  await student.page.goto(`${base}/workspace?tab=results`, {
    waitUntil: "domcontentloaded",
  });
  await expect(
    student.page.getByText(imageUrl ? "7 / 8" : "5 / 6", { exact: true }),
  ).toBeVisible();
  await expect(
    student.page.getByText("Clear examples. Keep practicing.", { exact: true }),
  ).toBeVisible();
  await student.page.setViewportSize({ width: 390, height: 844 });
  expect(
    await student.page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await student.page.screenshot({
    path: "artifacts/results-live-mobile.png",
    fullPage: true,
  });
  console.log(
    JSON.stringify({
      stage:
        "create → MongoDB save → publish → join → MCQ + essay → submit → feedback → grade → release → mobile results",
      passed: true,
    }),
  );
  if (imageUrl) {
    const anonymous = await browser.newContext();
    expect((await anonymous.request.get(base + imageUrl)).status()).toBe(401);
    await anonymous.close();
    console.log(
      JSON.stringify({
        stage:
          "private Blob question image + student file response + authorized teacher download + access denial",
        passed: true,
      }),
    );
  }
  console.log(
    JSON.stringify({
      stage:
        "student cannot read teacher API; answer keys and unreleased scores are hidden",
      passed: true,
    }),
  );
  // Exercise real browser policy events on separate exams, preserving the completed result above.
  async function policyExam(title, maxViolations) {
    return request(teacher.page, "/api/exams", "POST", {
      ...exam,
      title: `${run} ${title}`,
      questions: [exam.questions[0]],
      fields: [],
      security: { ...exam.security, strictFocus: false, maxViolations },
      startsAt: new Date(Date.now() - 1000).toISOString(),
    });
  }
  async function enterPolicyExam(exam) {
    await student.page.goto(`${base}/join/${exam.code}`, {
      waitUntil: "domcontentloaded",
    });
    await completeExamEnvironment(student.page);
    await student.page.getByRole("button", { name: "Begin exam" }).click();
    await student.page.waitForURL(/\/exam\//, {
      waitUntil: "domcontentloaded",
    });
    await student.page
      .getByRole("heading", { name: "Which structure uses FIFO?" })
      .waitFor();
    return new URL(student.page.url()).pathname.split("/").pop();
  }
  const shortcutExam = await policyExam("shortcut policy", 1);
  const shortcutId = await enterPolicyExam(shortcutExam);
  await student.page.keyboard.press("F12");
  await student.page.waitForURL(/\/feedback\//, {
    waitUntil: "domcontentloaded",
  });
  const shortcutAttempt = await request(
    student.page,
    `/api/attempts/${shortcutId}`,
  );
  expect(shortcutAttempt.attempt.status).toBe("terminated");
  expect(shortcutAttempt.attempt.reason).toBe(
    "Security violation limit reached",
  );
  await request(student.page, `/api/attempts/${shortcutId}/feedback`, "POST", {
    rating: 4,
    ease: 4,
    comment: "Automated policy check",
  });
  const offlineExam = await policyExam("offline policy", 3);
  const offlineId = await enterPolicyExam(offlineExam);
  await student.context.setOffline(true);
  await expect(
    student.page.getByRole("heading", {
      name: "Your exam has ended.",
      exact: true,
    }),
  ).toBeVisible();
  await student.context.setOffline(false);
  await student.page.waitForURL(/\/feedback\//, {
    waitUntil: "domcontentloaded",
  });
  const offlineAttempt = await request(
    student.page,
    `/api/attempts/${offlineId}`,
  );
  expect(offlineAttempt.attempt.status).toBe("terminated");
  expect(offlineAttempt.attempt.reason).toBe("Internet connection lost");
  console.log(
    JSON.stringify({
      stage: "F12 violation threshold + offline termination and reconnection",
      passed: true,
    }),
  );
  const expiryExam = await policyExam("summary expiry", 3);
  expect(expiryExam._id).toBeUndefined();
  const fixtures = [
    {
      studentId: `${run}-deadline`,
      deadline: new Date(Date.now() - 1000).toISOString(),
      lastSeen: new Date().toISOString(),
    },
    {
      studentId: `${run}-heartbeat`,
      deadline: new Date(Date.now() + 120000).toISOString(),
      lastSeen: new Date(Date.now() - 60000).toISOString(),
    },
    {
      studentId: `${run}-active`,
      deadline: new Date(Date.now() + 120000).toISOString(),
      lastSeen: new Date(Date.now() + 60000).toISOString(),
    },
  ].map((fixture) => ({
    ...detail.attempt,
    ...fixture,
    id: crypto.randomUUID(),
    examId: expiryExam.id,
    answers: { [expiryExam.questions[0].id]: "Option B" },
  }));
  await database.collection("attempts").insertMany(fixtures);
  const expirySummary = await request(teacher.page, "/api/exams/summary");
  expect(
    expirySummary.items.find((item) => item.id === expiryExam.id),
  ).toMatchObject({ submittedCount: 2, ungradedCount: 0 });
  const saved = await database
    .collection("attempts")
    .find({ examId: expiryExam.id })
    .toArray();
  expect(
    saved.find((item) => item.studentId.endsWith("-deadline")),
  ).toMatchObject({
    status: "submitted",
    reason: "Time limit reached",
    score: 2,
  });
  expect(
    saved.find((item) => item.studentId.endsWith("-heartbeat")),
  ).toMatchObject({
    status: "terminated",
    reason: "Connection heartbeat lost",
    score: 2,
  });
  expect(saved.find((item) => item.studentId.endsWith("-active")).status).toBe(
    "active",
  );
  console.log(
    JSON.stringify({
      stage:
        "summary finalizes expired deadlines and heartbeats, preserves active attempts, and counts auto-graded MCQs",
      passed: true,
    }),
  );
  // The same timestamp on every fixture exercises the ID tie-break across pages.
  const at = new Date().toISOString();
  const { _id: _internalExamId, ...expiryExamFixture } = expiryExam;
  const paginationExams = Array.from({ length: 25 }, (_, i) => ({
    ...expiryExamFixture,
    id: crypto.randomUUID(),
    code: crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase(),
    title: `${run} cursor exam ${i}`,
    createdAt: at,
  }));
  const foreignExam = {
    ...paginationExams[0],
    id: crypto.randomUUID(),
    code: crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase(),
    ownerId: testUsers[1],
    title: `${run} cursor exam foreign`,
  };
  await database
    .collection("exams")
    .insertMany([...paginationExams, foreignExam]);
  const params = new URLSearchParams({ limit: "1", q: `${run} cursor exam` });
  const firstPage = await request(teacher.page, `/api/exams/summary?${params}`);
  expect(firstPage.total).toBe(25);
  expect(firstPage.items).toHaveLength(1);
  params.set("cursor", firstPage.nextCursor);
  const secondPage = await request(
    teacher.page,
    `/api/exams/summary?${params}`,
  );
  expect(secondPage.items[0].id).not.toBe(firstPage.items[0].id);
  for (const query of ["limit=0", "limit=101", "cursor=invalid"]) {
    const response = await teacher.page.request.get(
      `${base}/api/exams/summary?${query}`,
    );
    expect(response.status()).toBe(400);
    expect(response.headers()["x-request-id"]).toMatch(/^[a-f0-9-]{36}$/);
  }
  const oversized = await teacher.page.request.post(`${base}/api/profile`, {
    data: { role: "teacher", padding: "x".repeat(2_000_001) },
  });
  expect(oversized.status()).toBe(413);
  const { _id: _internalAttemptId, ...attemptFixture } = fixtures[0];
  const extraAttempts = Array.from({ length: 26 }, (_, i) => ({
    ...attemptFixture,
    id: crypto.randomUUID(),
    studentId: `${run}-page-${i}`,
    studentName: `Pagination student ${i}`,
    status: "submitted",
    submittedAt: at,
    graded: true,
    marks: { [expiryExam.questions[0].id]: 2 },
    score: 2,
  }));
  await database.collection("attempts").insertMany(extraAttempts);
  const submissions = await request(
    teacher.page,
    `/api/exams/${expiryExam.id}/submissions?limit=1`,
  );
  expect(submissions.total).toBe(29);
  expect(submissions.items).toHaveLength(1);
  expect(submissions.items[0].answers).toBeUndefined();
  const submissionsNext = await request(
    teacher.page,
    `/api/exams/${expiryExam.id}/submissions?limit=1&cursor=${encodeURIComponent(submissions.nextCursor)}`,
  );
  expect(submissionsNext.items[0].id).not.toBe(submissions.items[0].id);
  const history = await request(student.page, "/api/attempts?limit=1");
  expect(history.items).toHaveLength(1);
  expect(history.nextCursor).toBeTruthy();
  expect(history.items[0].answers).toBeUndefined();
  const csv = await teacher.page.request.get(
    `${base}/api/exams/${expiryExam.id}/export`,
  );
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect((await csv.text()).trimEnd().split("\r\n")).toHaveLength(30);
  expect(
    (
      await student.page.request.get(
        `${base}/api/exams/${expiryExam.id}/export`,
      )
    ).status(),
  ).toBe(403);
  await teacher.page.goto(`${base}/workspace`, {
    waitUntil: "domcontentloaded",
  });
  await teacher.page
    .getByRole("button", { name: "Next page", exact: true })
    .click();
  await expect(teacher.page.getByText(/Page 2 ·/)).toBeVisible();
  await teacher.page.setViewportSize({ width: 390, height: 844 });
  expect(
    await teacher.page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await teacher.page.screenshot({
    path: "artifacts/pagination-teacher-mobile.png",
    fullPage: true,
  });
  await teacher.page.setViewportSize({ width: 1440, height: 1000 });
  await teacher.page.goto(
    `${base}/workspace/exams/${expiryExam.id}/submissions`,
    { waitUntil: "domcontentloaded" },
  );
  await teacher.page
    .getByRole("button", { name: "Next page", exact: true })
    .click();
  await expect(teacher.page.getByText(/Page 2 ·/)).toBeVisible();
  console.log(
    JSON.stringify({
      stage:
        "cursor pages, timestamp ties, owner isolation, answer-free lists, complete CSV, body limit, request IDs and mobile page navigation",
      passed: true,
    }),
  );
  await runMediaChecks({
    teacher,
    student,
    database,
    request,
    base,
    run,
    testUsers,
    exam,
    offlineId,
  });
} catch (error) {
  // Playwright request traces can include session-cookie headers.
  console.error(
    String(error.message).startsWith("locator.")
      ? error.message
      : String(error.message).split("\nCall log:")[0],
  );
  for (const context of browser.contexts())
    for (const page of context.pages())
      await page
        .screenshot({
          path: `artifacts/live-failure-${browser.contexts().indexOf(context)}.png`,
          fullPage: true,
        })
        .catch(() => {});
  process.exitCode = 1;
} finally {
  // Each account is independently cleaned even if database cleanup fails.
  let cleanupFailed = false;
  for (const address of addresses) {
    try {
      const matches = await clerk.users.getUserList({
        emailAddress: [address],
      });
      for (const user of matches.data) {
        const role = address === addresses[0] ? "teacher" : "student";
        // The display marker is set at signup, before a navigation can fail.
        if (
          user.privateMetadata.invigiloE2E !== run &&
          user.unsafeMetadata.displayName !== `E2E ${role} ${run}`
        )
          continue;
        try {
          const owned = await database
            .collection("exams")
            .find({ ownerId: user.id })
            .toArray();
          const files = await database
            .collection("files")
            .find({ ownerId: user.id })
            .toArray();
          for (const file of files) await del(file.url);
          const attempts = await database
            .collection("attempts")
            .find(
              {
                $or: [
                  { studentId: user.id },
                  { examId: { $in: owned.map((e) => e.id) } },
                ],
              },
              { projection: { id: 1 } },
            )
            .toArray();
          const ids = attempts.map((attempt) => attempt.id);
          const recordings = await database
            .collection("recordings")
            .find({ attemptId: { $in: ids } })
            .toArray();
          for (const clip of recordings) await del(clip.url);
          await database
            .collection("recordings")
            .deleteMany({ attemptId: { $in: ids } });
          await database
            .collection("answerReviews")
            .deleteMany({ attemptId: { $in: ids } });
          await database
            .collection("answerReviewUsage")
            .deleteMany({ teacherId: user.id });
          await database
            .collection("subscriptions")
            .deleteMany({ userId: user.id });
          await database.collection("files").deleteMany({ ownerId: user.id });
          await database.collection("attempts").deleteMany({
            $or: [
              { studentId: user.id },
              { examId: { $in: owned.map((e) => e.id) } },
            ],
          });
          await database.collection("exams").deleteMany({ ownerId: user.id });
          await database.collection("profiles").deleteMany({ id: user.id });
        } finally {
          await clerk.users.deleteUser(user.id);
        }
      }
    } catch (error) {
      cleanupFailed = true;
      process.exitCode = 1;
      console.error(
        JSON.stringify({ stage: "test cleanup", errorName: error.name }),
      );
    }
  }
  await browser.close();
  await mongo.close();
  console.log(
    JSON.stringify({
      cleanup: cleanupFailed
        ? "Incomplete; retain isolated database for inspection."
        : "Removed only accounts, files and records marked for this test run.",
    }),
  );
}
