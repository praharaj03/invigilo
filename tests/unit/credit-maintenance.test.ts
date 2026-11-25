import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  update: vi.fn(),
  close: vi.fn(),
  collection: vi.fn(),
}));
vi.mock("@next/env", () => ({ default: { loadEnvConfig: () => {} } }));
vi.mock("mongodb", () => ({
  MongoClient: class {
    async connect() {}
    db() {
      return { collection: mocks.collection };
    }
    async close() {
      await mocks.close();
    }
  },
}));
let output: ReturnType<typeof vi.spyOn>;
let fetcher: ReturnType<typeof vi.fn>;
let previousExitCode: typeof process.exitCode;
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("COPYLEAKS_EMAIL", "reserved-fixture@example.invalid");
  vi.stubEnv("COPYLEAKS_API_KEY", "fixture-not-a-key");
  vi.stubEnv("MONGODB_URI", "mongodb://not-a-database");
  vi.stubEnv("PAID_API_CREDIT_RESERVE", "1");
  vi.spyOn(process, "argv", "get").mockReturnValue([
    "node",
    "check-credits.mjs",
  ]);
  output = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  previousExitCode = process.exitCode;
  mocks.find.mockResolvedValue({
    id: "fixture",
    state: "uncertain",
    ceiling: 2,
    token: "pending",
    updatedAt: "before",
  });
  mocks.update.mockResolvedValue({ matchedCount: 1 });
  mocks.collection.mockReturnValue({
    findOne: mocks.find,
    updateOne: mocks.update,
  });
  fetcher = vi.fn(async (url: string) => {
    if (url === "https://id.copyleaks.com/v3/account/login/api")
      return Response.json({ access_token: "fixture-token" });
    if (url === "https://api.copyleaks.com/v2/writer-detector/credits")
      return Response.json({ credits: 5 });
    throw new Error("Unexpected provider call");
  });
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  process.exitCode = previousExitCode;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("operator credit maintenance", () => {
  it("reads balances and a pending wallet without mutating or logging credentials", async () => {
    await import("../../scripts/check-credits.mjs");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
      providerCredits: 5,
      reserve: 1,
      walletState: "uncertain",
      reconciled: false,
      paidScansSubmitted: 0,
    });
    expect(JSON.stringify(output.mock.calls)).not.toMatch(
      /fixture-token|fixture-not-a-key|reserved-fixture/,
    );
    expect(mocks.close).toHaveBeenCalledOnce();
  });
  it("rejects reconciliation without the explicit idle confirmation", async () => {
    vi.spyOn(process, "argv", "get").mockReturnValue([
      "node",
      "check-credits.mjs",
      "--reconcile",
    ]);
    await expect(import("../../scripts/check-credits.mjs")).rejects.toThrow(
      "requires both",
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("conditionally reconciles only an explicitly confirmed wallet", async () => {
    vi.spyOn(process, "argv", "get").mockReturnValue([
      "node",
      "check-credits.mjs",
      "--reconcile",
      "--confirm-idle",
    ]);
    await import("../../scripts/check-credits.mjs");
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        state: "uncertain",
        token: "pending",
        updatedAt: "before",
      }),
      expect.objectContaining({
        $set: expect.objectContaining({ state: "idle", ceiling: 5 }),
        $unset: { token: "", reservedCredits: "" },
      }),
    );
    expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
      reconciled: true,
      localCeiling: 5,
    });
  });
  it("refuses to report success if the wallet changed during reconciliation", async () => {
    vi.spyOn(process, "argv", "get").mockReturnValue([
      "node",
      "check-credits.mjs",
      "--reconcile",
      "--confirm-idle",
    ]);
    mocks.update.mockResolvedValue({ matchedCount: 0 });
    await import("../../scripts/check-credits.mjs");
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("Wallet changed"),
    );
    expect(output).not.toHaveBeenCalled();
  });
});
