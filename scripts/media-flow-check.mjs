import { expect } from "@playwright/test";
import { completeExamEnvironment } from "./exam-readiness-check.mjs";

export async function runMediaChecks({
  teacher,
  student,
  database,
  request,
  base,
  run,
  testUsers,
  exam,
  offlineId,
}) {
  if (
    !database.databaseName.startsWith("invigilo_verify_") ||
    process.env.TEST_ISOLATED_RUN !== "true"
  )
    throw new Error("Media checks require an isolated database.");
  await request(student.page, `/api/attempts/${offlineId}/feedback`, "POST", {
    rating: 4,
    ease: 4,
    comment: "Media test prerequisites",
  });
  await student.page.addInitScript(() => {
    const Original = window.MediaRecorder;
    window.__recordersCreated = 0;
    if (Original)
      window.MediaRecorder = class extends Original {
        constructor(...args) {
          super(...args);
          window.__recordersCreated++;
        }
      };
  });
  await student.page.setViewportSize({ width: 1280, height: 960 });
  await student.page.goto(`${base}/workspace/device-check`, {
    waitUntil: "domcontentloaded",
  });
  await student.page
    .getByRole("button", { name: "Run all checks", exact: true })
    .click();
  // Chrome's simulated camera can emit ended when the concurrent fake audio
  // probe closes. Exercise the visible reconnect action once in that case;
  // permission errors, timeouts and a failed reconnect must still fail.
  await expect(
    student.page.getByRole("button", { name: "Run all checks", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  if (
    await student.page
      .getByText("Camera disconnected — check it again before starting.", {
        exact: true,
      })
      .isVisible()
  ) {
    await student.page
      .getByRole("button", { name: "Check camera", exact: true })
      .click();
    await expect(
      student.page.getByText("Camera ready — local preview only", {
        exact: true,
      }),
    ).toBeVisible({ timeout: 15000 });
    console.log(
      JSON.stringify({
        stage:
          "reconnect a stopped Chrome simulated camera after the concurrent microphone probe",
        passed: true,
      }),
    );
  }
  await expect(
    student.page.getByText("Camera ready — local preview only", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    student.page.getByText(/Microphone ready|Microphone allowed/),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(student.page.getByText(/Server reachable/)).toBeVisible();
  await expect(student.page.getByText(/Compatible with camera/)).toBeVisible();
  expect(await student.page.evaluate(() => window.__recordersCreated)).toBe(0);
  await student.page
    .getByRole("button", { name: "Run all checks", exact: true })
    .waitFor({ state: "visible" });
  await expect(
    student.page.getByRole("button", { name: "Run all checks", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  // Simulate denied permission, then recover using the real simulated device.
  await student.page.evaluate(() => {
    window.__getUserMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException(
        "Camera permission denied for verification",
        "NotAllowedError",
      );
    };
  });
  await student.page
    .getByRole("button", { name: "Check camera", exact: true })
    .click();
  await expect(
    student.page.getByText("Camera permission denied for verification", {
      exact: true,
    }),
  ).toBeVisible();
  await student.page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = window.__getUserMedia;
  });
  await student.page
    .getByRole("button", { name: "Check camera", exact: true })
    .click();
  await expect(
    student.page.getByText("Camera ready — local preview only", {
      exact: true,
    }),
  ).toBeVisible();
  // An audio setup error after permission must release the acquired tracks.
  await student.page.evaluate(() => {
    window.__AudioContext = window.AudioContext;
    window.AudioContext = class {
      constructor() {
        throw new Error("Audio setup unavailable for verification");
      }
    };
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await window.__getUserMedia(constraints);
      window.__checkedMicStream = stream;
      return stream;
    };
  });
  await student.page
    .getByRole("button", { name: "Check microphone", exact: true })
    .click();
  await expect(
    student.page.getByText("Audio setup unavailable for verification", {
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await student.page.evaluate(() =>
      window.__checkedMicStream
        .getTracks()
        .every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  await student.page.evaluate(() => {
    window.AudioContext = window.__AudioContext;
    navigator.mediaDevices.getUserMedia = window.__getUserMedia;
  });
  await student.page
    .getByRole("button", { name: "Check microphone", exact: true })
    .click();
  await expect(
    student.page.getByText(/Microphone ready|Microphone allowed/),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    student.page.getByRole("button", { name: "Run all checks", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  await student.page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      student.page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    .toBe(true);
  await student.page.screenshot({
    path: "artifacts/device-check-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await student.page.setViewportSize({ width: 1280, height: 960 });
  console.log(
    JSON.stringify({
      stage:
        "account device checks using simulated media, camera permission recovery and microphone cleanup after audio setup failure; no recorder created",
      passed: true,
    }),
  );
  const policy = {
    camera: true,
    recording: false,
    recordAudio: false,
    faceDetection: true,
    phoneDetection: true,
    answerReview: false,
  };
  const template = {
    ...exam,
    title: `${run} preview policy`,
    questions: [{ ...exam.questions[0], points: 7 }],
    fields: [],
    duration: 4,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 15 * 60000).toISOString(),
    monitoring: policy,
    security: {
      ...exam.security,
      strictFocus: false,
      blockClipboard: false,
      fullscreen: false,
      maxViolations: 3,
    },
  };
  const denied = await teacher.page.request.post(`${base}/api/exams`, {
    data: { ...template, monitoring: { ...policy, recording: true } },
  });
  expect(denied.status()).toBe(403);
  const preview = await request(teacher.page, "/api/exams", "POST", template);
  async function enter(value, allChecks = false) {
    await student.page.goto(`${base}/join/${value.code}`, {
      waitUntil: "domcontentloaded",
    });
    const begin = student.page.getByRole("button", {
      name: "Begin exam",
      exact: true,
    });
    if (!allChecks) {
      await student.page
        .getByRole("button", { name: "Check camera", exact: true })
        .click();
      await expect(
        student.page.getByText("Camera ready — local preview only", {
          exact: true,
        }),
      ).toBeVisible();
      await completeExamEnvironment(student.page);
      await expect(begin).toBeDisabled();
      await student.page.evaluate(() => {
        window.__realMedia = navigator.mediaDevices.getUserMedia.bind(
          navigator.mediaDevices,
        );
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          if (constraints.audio)
            throw new DOMException(
              "Microphone denied for readiness verification",
              "NotAllowedError",
            );
          return window.__realMedia(constraints);
        };
      });
      await student.page
        .getByRole("button", { name: "Check microphone", exact: true })
        .click();
      await expect(
        student.page.getByText("Microphone denied for readiness verification", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(begin).toBeDisabled();
      await student.page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = window.__realMedia;
        window.__readAudioSamples =
          AnalyserNode.prototype.getByteTimeDomainData;
        AnalyserNode.prototype.getByteTimeDomainData = function (samples) {
          samples.fill(128);
        };
      });
      await student.page
        .getByRole("button", { name: "Check microphone", exact: true })
        .click();
      await expect(
        student.page.getByText(/Microphone allowed — no sound detected/),
      ).toBeVisible({ timeout: 15000 });
      await expect(begin).toBeDisabled();
      await student.page.evaluate(() => {
        AnalyserNode.prototype.getByteTimeDomainData =
          window.__readAudioSamples;
      });
      console.log(
        JSON.stringify({
          stage:
            "preview exam requires microphone as well as camera; denied microphone and silent input block entry",
          passed: true,
        }),
      );
    }
    await student.page
      .getByRole("button", {
        name: "Run all checks",
        exact: true,
      })
      .click();
    await expect(
      student.page.getByText("Camera ready — local preview only", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      student.page.getByRole("button", {
        name: "Run all checks",
        exact: true,
      }),
    ).toBeEnabled({ timeout: 15000 });
    await completeExamEnvironment(student.page);
    await student.page
      .getByRole("button", { name: "Begin exam", exact: true })
      .click();
    await student.page.waitForURL(/\/exam\//, {
      waitUntil: "domcontentloaded",
    });
    return new URL(student.page.url()).pathname.split("/").pop();
  }
  const previewId = await enter(preview);
  await expect(
    student.page.getByText("Camera preview — not saved", { exact: true }),
  ).toBeVisible();
  await expect(
    student.page.getByText("Visual checks active", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await expect
    .poll(
      async () =>
        (
          await request(teacher.page, `/api/monitoring/${previewId}`)
        ).events.some((event) => event.type === "no_face"),
      { timeout: 20000 },
    )
    .toBe(true);
  expect(await student.page.evaluate(() => window.__recordersCreated)).toBe(0);
  expect(
    (await request(teacher.page, `/api/recordings/${previewId}`)).total,
  ).toBe(0);
  const blockedUpload = await student.page.request.post(
    `${base}/api/recordings/${previewId}`,
    { data: {} },
  );
  expect(blockedUpload.status()).toBe(403);
  const previewClient = (
    await request(student.page, `/api/attempts/${previewId}`)
  ).attempt.clientId;
  const concurrentSignals = await Promise.all(
    Array.from({ length: 4 }, () =>
      request(student.page, `/api/monitoring/${previewId}`, "POST", {
        clientId: previewClient,
        type: "camera_lost",
      }),
    ),
  );
  expect(concurrentSignals.filter((result) => result.accepted)).toHaveLength(1);
  expect(
    (await request(teacher.page, `/api/monitoring/${previewId}`)).counts
      .camera_lost,
  ).toBe(1);
  await student.page
    .getByRole("button", { name: "Mark for review", exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (await request(student.page, `/api/attempts/${previewId}`)).attempt
          .reviewIds,
    )
    .toEqual([preview.questions[0].id]);
  await student.page
    .getByRole("button", { name: "Unmark review", exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (await request(student.page, `/api/attempts/${previewId}`)).attempt
          .reviewIds,
    )
    .toEqual([]);
  await student.page.getByText("Option B", { exact: true }).click();
  await student.page.screenshot({
    path: "artifacts/camera-preview-exam.png",
    fullPage: true,
    animations: "disabled",
  });
  async function submit() {
    await student.page
      .getByRole("button", { name: "Submit exam", exact: true })
      .click();
    await student.page
      .getByRole("button", { name: "Submit my exam", exact: true })
      .click();
    await student.page.waitForURL(/\/feedback\//, {
      waitUntil: "domcontentloaded",
    });
  }
  await submit();
  expect(
    (await request(teacher.page, `/api/attempts/${previewId}`)).attempt.score,
  ).toBe(7);
  await request(student.page, `/api/attempts/${previewId}/feedback`, "POST", {
    rating: 5,
    ease: 5,
    comment: "Preview privacy check",
  });
  console.log(
    JSON.stringify({
      stage:
        "real local model worker, no-face review signal, preview creates no recording, Pro gate and persisted review/unmark controls",
      passed: true,
    }),
  );
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    await database.collection("subscriptions").insertOne({
      userId: testUsers[0],
      customerId: `cus_${run}`,
      subscriptionId: `sub_${run}`,
      priceId: process.env.STRIPE_PRO_PRICE_ID,
      status: "active",
      currentPeriodEnd: new Date(Date.now() + 86400000).toISOString(),
      source: "stripe",
      updatedAt: new Date().toISOString(),
    });
    expect((await request(teacher.page, "/api/billing")).pro).toBe(true);
    const recorded = await request(teacher.page, "/api/exams", "POST", {
      ...template,
      title: `${run} saved recording`,
      questions: [{ ...template.questions[0], points: 3 }],
      monitoring: {
        ...policy,
        recording: true,
        recordAudio: true,
        faceDetection: false,
        phoneDetection: false,
      },
    });
    const recordedId = await enter(recorded, true);
    await expect(
      student.page.getByText("Recording", { exact: true }),
    ).toBeVisible({ timeout: 20000 });
    expect(
      await student.page.evaluate(() => window.__recordersCreated),
    ).toBeGreaterThan(0);
    await expect
      .poll(
        async () =>
          (await request(teacher.page, `/api/recordings/${recordedId}`)).total,
        { timeout: 45000 },
      )
      .toBeGreaterThan(0);
    // Chrome's simulated device can disconnect after a clip is captured.
    // Require the visible recovery path and a new saved clip, never bypass it.
    if (
      await student.page
        .getByText("Camera disconnected. Reconnect it and retry.", {
          exact: true,
        })
        .isVisible()
    ) {
      await expect(student.page.locator(".answer-fieldset")).toBeDisabled();
      const previous = (
        await request(teacher.page, `/api/recordings/${recordedId}`)
      ).total;
      await student.page
        .getByRole("button", { name: "Retry camera", exact: true })
        .click();
      await expect(
        student.page.getByText("Recording", { exact: true }),
      ).toBeVisible({ timeout: 20000 });
      await expect(student.page.locator(".answer-fieldset")).toBeEnabled();
      await expect
        .poll(
          async () =>
            (await request(teacher.page, `/api/recordings/${recordedId}`))
              .total,
          { timeout: 45000 },
        )
        .toBeGreaterThan(previous);
      console.log(
        JSON.stringify({
          stage:
            "simulated camera disconnect blocks answers; visible retry resumes recording and saves a new clip",
          passed: true,
        }),
      );
    }
    await student.page.getByText("Option B", { exact: true }).click();
    await submit();
    await expect
      .poll(
        async () =>
          (await request(teacher.page, `/api/recordings/${recordedId}`)).media
            .state,
        { timeout: 45000 },
      )
      .toBe("complete");
    const recording = await request(
      teacher.page,
      `/api/recordings/${recordedId}`,
    );
    expect(recording.items[0].url).toBeUndefined();
    expect(recording.items[0].bytes).toBeGreaterThan(100);
    const path = `/api/recordings/${recordedId}/clips/${recording.items[0].id}`;
    const clip = await teacher.page.request.get(base + path);
    expect(clip.status()).toBe(200);
    expect(clip.headers()["content-type"]).toMatch(/video\/(webm|mp4)/);
    expect((await student.page.request.get(base + path)).status()).toBe(403);
    await teacher.page.goto(
      `${base}/workspace/exams/${recorded.id}/submissions`,
      { waitUntil: "domcontentloaded" },
    );
    await teacher.page
      .getByRole("button", { name: "Review again", exact: false })
      .first()
      .click()
      .catch(async () => {
        await teacher.page.locator("tbody button").first().click();
      });
    await teacher.page
      .getByRole("button", { name: "View saved recording", exact: true })
      .click();
    await teacher.page.waitForFunction(() => {
      const video = document.querySelector(".recording-player");
      return video?.readyState >= 1;
    });
    await teacher.page.locator(".recording-player").evaluate(async (video) => {
      video.muted = true;
      await video.play();
    });
    await teacher.page.waitForFunction(() => {
      const video = document.querySelector(".recording-player");
      return video?.currentTime > 0.3 && video.readyState >= 2;
    });
    await teacher.page
      .locator(".recording-player")
      .evaluate((video) => video.pause());
    await teacher.page.screenshot({
      path: "artifacts/teacher-recording-review.png",
      fullPage: true,
      animations: "disabled",
    });
    await request(
      student.page,
      `/api/attempts/${recordedId}/feedback`,
      "POST",
      { rating: 5, ease: 5, comment: "Recording test" },
    );
    // Stale active state must never extend the absolute upload grace window.
    await database.collection("attempts").updateOne(
      { id: recordedId },
      {
        $set: {
          status: "active",
          deadline: new Date(Date.now() - 11 * 60000).toISOString(),
        },
        $unset: { submittedAt: "" },
      },
    );
    expect(
      (
        await student.page.request.post(
          `${base}/api/recordings/${recordedId}/complete`,
          {
            data: { clientId: previewClient, expectedClips: recording.total },
          },
        )
      ).status(),
    ).toBe(409);
    await database.collection("attempts").updateOne(
      { id: recordedId },
      {
        $set: { status: "submitted", submittedAt: new Date().toISOString() },
      },
    );
    console.log(
      JSON.stringify({
        stage:
          "simulated camera+microphone recording saved to private Blob, complete receipts, teacher playback, student download denial and absolute upload deadline; no real payment",
        passed: true,
      }),
    );
  }
  const code =
    "function total(values) { let result = 0; for (let i = 0; i < values.length; i++) { result = result + values[i]; } return result; }";
  const codeQuestion = {
    id: crypto.randomUUID(),
    type: "code",
    prompt: "Write a total function",
    options: [],
    points: 5,
    language: "JavaScript",
  };
  const codeExam = await request(teacher.page, "/api/exams", "POST", {
    ...template,
    title: `${run} code review`,
    questions: [codeQuestion],
    monitoring: {
      ...policy,
      camera: false,
      faceDetection: false,
      phoneDetection: false,
      answerReview: true,
    },
  });
  const sourceAttempt = (
    await request(teacher.page, `/api/attempts/${previewId}`)
  ).attempt;
  const rows = [testUsers[1], `${run}-code-peer`].map((studentId, i) => ({
    ...sourceAttempt,
    id: crypto.randomUUID(),
    examId: codeExam.id,
    studentId,
    studentName: i ? "Code comparison peer" : "Code comparison student",
    media: undefined,
    answers: {
      [codeQuestion.id]: i
        ? code.replaceAll("values", "items").replaceAll("result", "answer")
        : code,
    },
    status: "submitted",
    graded: false,
    marks: {},
    score: undefined,
  }));
  await database.collection("attempts").insertMany(rows);
  const review = await request(
    teacher.page,
    `/api/reviews/${rows[0].id}/${codeQuestion.id}`,
    "POST",
    { confirmExternal: true },
  );
  expect(review.kind).toBe("code-similarity");
  expect(review.matches[0].similarity).toBe(100);
  expect(review.score).toBeUndefined();
  expect(
    (
      await student.page.request.post(
        `${base}/api/reviews/${rows[0].id}/${codeQuestion.id}`,
        { data: { confirmExternal: true } },
      )
    ).status(),
  ).toBe(403);
  expect(
    (
      await teacher.page.request.post(`${base}/api/billing/checkout`, {
        data: {},
      })
    ).status(),
  ).toBe(503);
  console.log(
    JSON.stringify({
      stage:
        "code-similarity review without AI attribution, teacher-only access and empty Stripe configuration fail closed",
      passed: true,
    }),
  );
}
