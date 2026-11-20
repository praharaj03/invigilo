import { ApiError } from "./api-error";
import type { Page } from "./types";
export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 100;
export interface PageOptions {
  limit: number;
  cursor?: { at: string; id: string };
}
export function readPage(params: URLSearchParams): PageOptions {
  const rawLimit = params.get("limit");
  const limit = rawLimit === null ? DEFAULT_PAGE_SIZE : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE)
    throw new ApiError(
      400,
      `limit must be an integer from 1 to ${MAX_PAGE_SIZE}.`,
    );
  const raw = params.get("cursor");
  if (!raw) return { limit };
  try {
    if (raw.length > 512 || !/^[A-Za-z0-9_-]+$/.test(raw)) throw new Error();
    const cursor = JSON.parse(atob(raw.replace(/-/g, "+").replace(/_/g, "/")));
    if (
      typeof cursor.at !== "string" ||
      typeof cursor.id !== "string" ||
      !cursor.id ||
      cursor.id.length > 128 ||
      new Date(cursor.at).toISOString() !== cursor.at
    )
      throw new Error();
    return { limit, cursor: { at: cursor.at, id: cursor.id } };
  } catch {
    throw new ApiError(400, "Invalid page cursor.");
  }
}
export function pageResult<T extends { id: string }>(
  rows: T[],
  options: PageOptions,
  time: (row: T) => string,
  total: number,
): Page<T> {
  const items = rows.slice(0, options.limit);
  const last = items.at(-1);
  return {
    items,
    total,
    nextCursor:
      rows.length > options.limit && last
        ? btoa(JSON.stringify({ at: time(last), id: last.id }))
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "")
        : null,
  };
}
export function pageArray<T extends { id: string }>(
  rows: T[],
  options: PageOptions,
  time: (row: T) => string,
): Page<T> {
  const sorted = [...rows].sort((a, b) =>
    time(a) === time(b)
      ? a.id < b.id
        ? 1
        : a.id > b.id
          ? -1
          : 0
      : time(a) < time(b)
        ? 1
        : -1,
  );
  const { cursor } = options;
  const after = cursor
    ? sorted.filter(
        (row) =>
          time(row) < cursor.at ||
          (time(row) === cursor.at && row.id < cursor.id),
      )
    : sorted;
  return pageResult(
    after.slice(0, options.limit + 1),
    options,
    time,
    rows.length,
  );
}
export function listSearch(params: URLSearchParams) {
  const query = params.get("q")?.trim() || "";
  if (query.length > 100)
    throw new ApiError(400, "Search must be at most 100 characters.");
  return query;
}
export function literalSearch(query: string) {
  return {
    $regex: query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    $options: "i",
  };
}
