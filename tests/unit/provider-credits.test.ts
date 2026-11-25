import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
import { MongoClient, type Db, type Document } from "mongodb";
import { NextRequest } from "next/server";
import { ApiError } from "../../src/lib/api-error";
import {
  paidCreditReserve,
  textCreditUpperBound,
} from "../../src/lib/credit-budget";
import { DATABASE_INDEXES } from "../../src/lib/database-indexes";

const mocks = vi.hoisted(() => ({
  db: vi.fn(),
  profile: vi.fn(),
  attempt: vi.fn(),
  exam: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/auth", () => ({ profile: mocks.profile, ApiError }));
vi.mock("@/server/exam-repository", () => ({
  getAttempt: mocks.attempt,
  getExam: mocks.exam,
}));
import { withCreditReserve } from "../../src/server/provider-credits";
import { reviewWrittenAnswer } from "../../src/server/copyleaks";
import { handleReviews } from "../../src/server/api/reviews";

// Same tests can exercise real atomic MongoDB predicates in an isolated database.
// Normal unit runs use this small deterministic collection double.
class MemoryCollection {
  rows: Document[] = [];
  matches(row: Document, filter: Document) {
    return Object.entries(filter).every(([key, value]) =>
      value && typeof value === "object" && "$lt" in value
        ? row[key] < value.$lt
        : value && typeof value === "object" && "$ne" in value
          ? row[key] !== value.$ne
          : row[key] === value,
    );
  }
  async findOne(filter: Document) {
    return structuredClone(
      this.rows.find((row) => this.matches(row, filter)) ?? null,
    );
  }
  apply(row: Document, update: Document) {
    Object.assign(row, update.$set);
    for (const key of Object.keys(update.$unset || {})) delete row[key];
    for (const [key, value] of Object.entries(update.$inc || {}))
      row[key] = (row[key] || 0) + Number(value);
  }
  async updateOne(filter: Document, update: Document, options?: Document) {
    let row = this.rows.find((entry) => this.matches(entry, filter));
    if (!row && options?.upsert) {
      const created: Document = { ...filter, ...update.$setOnInsert };
      this.rows.push(created);
      row = created;
    }
    if (!row) return { matchedCount: 0 };
    this.apply(row, update);
    return { matchedCount: 1 };
  }
  async findOneAndUpdate(filter: Document, update: Document) {
    const row = this.rows.find((entry) => this.matches(entry, filter));
    if (!row) return null;
    this.apply(row, update);
    return structuredClone(row);
  }
  async insertOne(value: Document) {
    this.rows.push(structuredClone(value));
  }
  find(filter: Document) {
    const cursor = {
      sort: () => cursor,
      limit: () => cursor,
      toArray: async () =>
        structuredClone(this.rows.filter((row) => this.matches(row, filter))),
    };
    return cursor;
  }
  async deleteOne(filter: Document) {
    const index = this.rows.findIndex((row) => this.matches(row, filter));
    if (index !== -1) this.rows.splice(index, 1);
  }
}

const live = process.env.TEST_LIVE_CREDITS === "true";
let database: Pick<Db, "collection">;
let client: MongoClient | undefined;
let isolated: Db | undefined;
beforeAll(async () => {
  if (!live) return;
  client = new MongoClient(process.env.MONGODB_URI!, {
    serverSelectionTimeoutMS: 8000,
  });
  await client.connect();
  isolated = client.db(
    `invigilo_credit_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
  );
  for (const name of [
    "providerCreditWallets",
    "answerReviews",
    "answerReviewUsage",
  ])
    await isolated.collection(name).createIndexes(DATABASE_INDEXES[name]);
  console.log(
    "Credit verification uses isolated MongoDB and simulated provider HTTP only.",
  );
}, 30000);
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("PAID_API_CREDIT_RESERVE", "1");
  vi.stubEnv("COPYLEAKS_EMAIL", "reserved-credit-fixture@example.invalid");
  vi.stubEnv("COPYLEAKS_API_KEY", "not-a-provider-key");
  if (isolated) {
    database = isolated;
    for (const name of [
      "providerCreditWallets",
      "answerReviews",
      "answerReviewUsage",
    ])
      await isolated.collection(name).deleteMany({});
  } else {
    const collections = new Map<string, MemoryCollection>();
    database = {
      collection: (name: string) => {
        if (!collections.has(name))
          collections.set(name, new MemoryCollection());
        return collections.get(name);
      },
    } as unknown as Pick<Db, "collection">;
  }
  mocks.db.mockResolvedValue(database);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => {
  try {
    if (
      isolated &&
      /^invigilo_credit_[a-f0-9]{16}$/.test(isolated.databaseName)
    ) {
      await isolated.dropDatabase();
      console.log("Isolated credit verification database removed.");
    }
  } finally {
    await client?.close();
  }
}, 30000);
function operation(balance = 5, maximumCredits = 1) {
  return {
    accountEmail: "reserved-credit-fixture@example.invalid",
    maximumCredits,
    balance: vi.fn(async () => balance),
    beforeCharge: vi.fn(async () => {}),
    execute: vi.fn(async () => ({
      value: "review",
      chargedCredits: maximumCredits,
    })),
  };
}
async function wallet() {
  return database.collection("providerCreditWallets").findOne({});
}

describe("paid credit reserve", () => {
  it("requires at least one credit and conservatively bounds multilingual text cost", () => {
    expect(paidCreditReserve("")).toBe(1);
    for (const value of ["0", "-1", "1.5", "NaN", "1000001"])
      expect(() => paidCreditReserve(value)).toThrow();
    expect(textCreditUpperBound("a ".repeat(250))).toBe(1);
    expect(textCreditUpperBound("a ".repeat(251))).toBe(2);
    expect(textCreditUpperBound("字".repeat(501))).toBe(3);
    expect(textCreditUpperBound("😀".repeat(251))).toBe(3);
  });
  it("blocks a scan at the reserve without consuming the daily allowance", async () => {
    const options = operation(1);
    await expect(withCreditReserve(options)).rejects.toMatchObject({
      status: 402,
    });
    expect(options.execute).not.toHaveBeenCalled();
    expect(options.beforeCharge).not.toHaveBeenCalled();
    expect(await wallet()).toMatchObject({ state: "idle", ceiling: 1 });
  });
  it("accounts for multi-credit scans and permits exactly one remaining credit", async () => {
    const options = operation(3, 2);
    await expect(withCreditReserve(options)).resolves.toBe("review");
    expect(await wallet()).toMatchObject({ ceiling: 1, state: "idle" });
    await expect(withCreditReserve(operation(3))).rejects.toMatchObject({
      status: 402,
    });
  });
  it("rejects a large answer that would cross the floor", async () => {
    const options = operation(3, 3);
    await expect(withCreditReserve(options)).rejects.toMatchObject({
      status: 402,
    });
    expect(options.execute).not.toHaveBeenCalled();
  });
  it("never restores spent credits from stale or topped-up provider snapshots", async () => {
    for (let i = 0; i < 4; i++) await withCreditReserve(operation(5));
    const options = operation(100);
    await expect(withCreditReserve(options)).rejects.toMatchObject({
      status: 402,
    });
    expect(options.execute).not.toHaveBeenCalled();
    expect(await wallet()).toMatchObject({ ceiling: 1 });
  });
  it("settles only the actual charge and releases an unused upper-bound reservation", async () => {
    const options = operation(5, 3);
    options.execute.mockResolvedValue({ value: "review", chargedCredits: 1 });
    await withCreditReserve(options);
    expect(await wallet()).toMatchObject({ ceiling: 4, state: "idle" });
  });
  it("serializes the same wallet across simultaneous requests and different key casing", async () => {
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let entered!: () => void;
    const active = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const first = operation(2);
    first.execute.mockImplementation(async () => {
      entered();
      await waiting;
      return { value: "review", chargedCredits: 1 };
    });
    const pending = withCreditReserve(first);
    await active;
    const second = operation(2);
    second.accountEmail = "  RESERVED-CREDIT-FIXTURE@example.invalid ";
    try {
      await expect(withCreditReserve(second)).rejects.toMatchObject({
        status: 503,
      });
      expect(second.execute).not.toHaveBeenCalled();
    } finally {
      finish();
      await pending;
    }
    expect(await wallet()).toMatchObject({ state: "idle", ceiling: 1 });
  });
  it("fails closed on unknown balances but releases the preflight lock", async () => {
    for (const balance of [NaN, -1, 1.5]) {
      const options = operation(balance);
      await expect(withCreditReserve(options)).rejects.toMatchObject({
        status: 503,
      });
      expect(options.execute).not.toHaveBeenCalled();
    }
    const options = operation();
    options.balance.mockRejectedValue(new Error("balance unavailable"));
    await expect(withCreditReserve(options)).rejects.toMatchObject({
      status: 503,
    });
    expect(options.execute).not.toHaveBeenCalled();
    await expect(withCreditReserve(operation())).resolves.toBe("review");
  });
  it("releases a quota-denied request without charging the wallet", async () => {
    const options = operation();
    options.beforeCharge.mockRejectedValue(new ApiError(429, "daily quota"));
    await expect(withCreditReserve(options)).rejects.toMatchObject({
      status: 429,
    });
    expect(options.execute).not.toHaveBeenCalled();
    expect(await wallet()).toMatchObject({ state: "idle", ceiling: 5 });
  });
  it("holds an ambiguous paid request and never retries it automatically", async () => {
    const options = operation(5, 2);
    options.execute.mockRejectedValue(new Error("network timeout"));
    await expect(withCreditReserve(options)).rejects.toMatchObject({
      status: 503,
    });
    expect(await wallet()).toMatchObject({
      state: "uncertain",
      ceiling: 3,
      reservedCredits: 2,
    });
    const retry = operation();
    await expect(withCreditReserve(retry)).rejects.toMatchObject({
      status: 503,
    });
    expect(retry.balance).not.toHaveBeenCalled();
    expect(retry.execute).not.toHaveBeenCalled();
  });
  it("holds a provider charge that exceeds its reservation", async () => {
    const options = operation();
    options.execute.mockResolvedValue({ value: "review", chargedCredits: 2 });
    await expect(withCreditReserve(options)).rejects.toMatchObject({
      status: 503,
    });
    expect(await wallet()).toMatchObject({ state: "uncertain" });
  });
});

function fakeProvider(credits: number, charge?: number) {
  const fetcher = vi.fn(async (url: string | URL | Request) => {
    if (String(url) === "https://id.copyleaks.com/v3/account/login/api")
      return Response.json({ access_token: "simulated-token-not-a-secret" });
    if (String(url) === "https://api.copyleaks.com/v2/writer-detector/credits")
      return Response.json({ credits });
    if (
      /^https:\/\/api\.copyleaks\.com\/v2\/writer-detector\/[a-f0-9-]+\/check$/.test(
        String(url),
      )
    )
      return Response.json({
        summary: { ai: 0.63 },
        modelVersion: "mock",
        scannedDocument: { actualCredits: charge },
      });
    throw new Error(
      "Unexpected HTTP request; real provider access forbidden in tests.",
    );
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
const answer = "A submitted explanation. ".repeat(15);
function reviewRequest() {
  return new NextRequest("http://localhost/api/reviews/attempt/question", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmExternal: true }),
  });
}
function teacherFixtures() {
  mocks.profile.mockResolvedValue({ id: "teacher", role: "teacher" });
  mocks.attempt.mockResolvedValue({
    id: "attempt",
    examId: "exam",
    status: "submitted",
    answers: { question: answer },
  });
  mocks.exam.mockResolvedValue({
    id: "exam",
    monitoring: { answerReview: true },
    questions: [{ id: "question", type: "long" }],
  });
}
describe("Copyleaks review contract with simulated HTTP", () => {
  it("checks credits and blocks real endpoint submission at the reserve", async () => {
    const fetcher = fakeProvider(1, 1);
    await expect(reviewWrittenAnswer(answer)).rejects.toMatchObject({
      status: 402,
    });
    expect(
      fetcher.mock.calls.some(([url]) => String(url).endsWith("/check")),
    ).toBe(false);
  });
  it("requires actual charge metadata before settling the wallet", async () => {
    fakeProvider(5);
    await expect(reviewWrittenAnswer(answer)).rejects.toMatchObject({
      status: 503,
    });
    expect(await wallet()).toMatchObject({ state: "uncertain" });
  });
  it("preserves the result contract, caching and daily allowance when the floor blocks new answers", async () => {
    teacherFixtures();
    const fetcher = fakeProvider(3, 2);
    const first = await handleReviews(reviewRequest(), [
      "reviews",
      "attempt",
      "question",
    ]);
    expect(await first!.json()).toMatchObject({
      kind: "text-ai",
      score: 63,
      modelVersion: "mock",
    });
    expect(await wallet()).toMatchObject({ ceiling: 1 });
    const beforeCache = fetcher.mock.calls.length;
    const cached = await handleReviews(reviewRequest(), [
      "reviews",
      "attempt",
      "question",
    ]);
    expect(await cached!.json()).toMatchObject({ kind: "text-ai", score: 63 });
    expect(fetcher.mock.calls.length).toBe(beforeCache);
    mocks.attempt.mockResolvedValue({
      id: "attempt-2",
      examId: "exam",
      status: "submitted",
      answers: { question: answer },
    });
    await expect(
      handleReviews(reviewRequest(), ["reviews", "attempt-2", "question"]),
    ).rejects.toMatchObject({ status: 402 });
    expect(
      await database
        .collection("answerReviewUsage")
        .findOne({ teacherId: "teacher" }),
    ).toMatchObject({ count: 1 });
    expect(
      await database
        .collection("answerReviews")
        .findOne({ attemptId: "attempt-2" }),
    ).toBeNull();
    expect(mocks.exam).toHaveBeenCalledWith("exam", "teacher");
  });
  it("denies students before inspecting credits or submitting provider requests", async () => {
    const fetcher = fakeProvider(5, 1);
    mocks.profile.mockRejectedValue(
      new ApiError(403, "Teacher access required"),
    );
    await expect(
      handleReviews(reviewRequest(), ["reviews", "attempt", "question"]),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("keeps local code comparison available at the credit floor", async () => {
    await withCreditReserve(operation(2));
    teacherFixtures();
    const code =
      "function total(values) { let result = 0; for (let i = 0; i < values.length; i++) { result = result + values[i]; } return result; }";
    mocks.attempt.mockResolvedValue({
      id: "attempt",
      examId: "exam",
      status: "submitted",
      answers: { question: code },
    });
    mocks.exam.mockResolvedValue({
      id: "exam",
      monitoring: { answerReview: true },
      questions: [{ id: "question", type: "code" }],
    });
    await database.collection("attempts").insertOne({
      id: "peer",
      examId: "exam",
      status: "submitted",
      studentName: "Reserved fixture",
      answers: { question: code },
    });
    const fetcher = fakeProvider(1);
    const result = await handleReviews(reviewRequest(), [
      "reviews",
      "attempt",
      "question",
    ]);
    expect(await result!.json()).toMatchObject({
      kind: "code-similarity",
      compared: 1,
      matches: [{ attemptId: "peer", similarity: 100 }],
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(await wallet()).toMatchObject({ ceiling: 1 });
  });
  it("enforces teacher ownership before accessing the provider", async () => {
    teacherFixtures();
    mocks.exam.mockRejectedValue(new ApiError(404, "Exam not found"));
    const fetcher = fakeProvider(5, 1);
    await expect(
      handleReviews(reviewRequest(), ["reviews", "attempt", "question"]),
    ).rejects.toMatchObject({ status: 404 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
