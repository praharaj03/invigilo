import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  connect: vi.fn(),
  close: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("mongodb", () => ({
  MongoClient: class {
    async connect() {
      await mocks.connect();
      return this;
    }
    async close() {
      await mocks.close();
    }
    db() {
      return {
        collection: (name: string) => ({
          createIndexes: (indexes: unknown) => mocks.create(name, indexes),
        }),
      };
    }
  },
}));
import { db } from "../../src/lib/db";
const cache = globalThis as typeof globalThis & {
  mongo?: unknown;
  indexes?: unknown;
};
beforeEach(() => {
  delete cache.mongo;
  delete cache.indexes;
  vi.clearAllMocks();
  vi.stubEnv("MONGODB_URI", "mongodb://unit-only");
  vi.stubEnv("MONGODB_AUTO_INDEXES", "true");
});
afterEach(() => {
  delete cache.mongo;
  delete cache.indexes;
  vi.unstubAllEnvs();
});
describe("database startup under a small connection pool", () => {
  it("shares one client and runs only one index operation at a time", async () => {
    let active = 0;
    let peak = 0;
    mocks.create.mockImplementation(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
    });
    await Promise.all([db(), db(), db()]);
    expect(mocks.connect).toHaveBeenCalledOnce();
    expect(peak).toBe(1);
    expect(mocks.create.mock.calls.length).toBeGreaterThan(1);
  });
  it("allows index setup to recover after a transient failure", async () => {
    mocks.create
      .mockRejectedValueOnce(new Error("transient index failure"))
      .mockResolvedValue(undefined);
    await expect(db()).rejects.toThrow("transient index failure");
    await expect(db()).resolves.toBeDefined();
    expect(mocks.connect).toHaveBeenCalledOnce();
  });
});
