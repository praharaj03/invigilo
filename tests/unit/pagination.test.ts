import { describe, expect, it } from "vitest";
import { readPage, pageArray, literalSearch } from "../../src/lib/pagination";
import { csvCell } from "../../src/lib/csv";
describe("cursor pagination", () => {
  it("uses the ID to avoid duplicate or skipped records with equal timestamps", () => {
    const at = "2026-11-20T00:00:00.000Z";
    const records = ["a", "c", "b"].map((id) => ({ id, at }));
    const first = pageArray(
      records,
      readPage(new URLSearchParams("limit=2")),
      (row) => row.at,
    );
    expect(first.items.map((row) => row.id)).toEqual(["c", "b"]);
    expect(first.total).toBe(3);
    const second = pageArray(
      records,
      readPage(new URLSearchParams({ limit: "2", cursor: first.nextCursor! })),
      (row) => row.at,
    );
    expect(second.items.map((row) => row.id)).toEqual(["a"]);
    expect(second.nextCursor).toBeNull();
  });
  it.each(["0", "101", "1.5", "NaN", "-1", ""])(
    "rejects an invalid limit %s",
    (limit) => {
      expect(() => readPage(new URLSearchParams({ limit }))).toThrow(
        "limit must",
      );
    },
  );
  it("rejects malformed cursors and invalid dates", () => {
    for (const cursor of [
      "bad-json",
      btoa(JSON.stringify({ at: "yesterday", id: "a" })),
      "x".repeat(513),
    ])
      expect(() => readPage(new URLSearchParams({ cursor }))).toThrow(
        "Invalid page cursor",
      );
  });
  it("escapes search input instead of treating it as a regular expression", () => {
    const search = literalSearch("a+b.[x]");
    expect(new RegExp(search.$regex, search.$options).test("a+b.[x]")).toBe(
      true,
    );
    expect(new RegExp(search.$regex, search.$options).test("aaabZx")).toBe(
      false,
    );
  });
});
describe("CSV export", () => {
  it("escapes formulas and embedded quotes", () => {
    expect(csvCell('=HYPERLINK("bad")')).toBe('"\'=HYPERLINK(""bad"")"');
    expect(csvCell("Two, values")).toBe('"Two, values"');
  });
});
