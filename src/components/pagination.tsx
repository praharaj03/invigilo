"use client";
import { useCallback, useState } from "react";
import type { Page } from "@/lib/types";
export function usePagination() {
  const [history, setHistory] = useState<(string | null)[]>([null]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const acceptPage = useCallback((page: Page<unknown>) => {
    setNextCursor(page.nextCursor);
    setTotal(page.total);
  }, []);
  const reset = useCallback(() => {
    setHistory([null]);
    setNextCursor(null);
  }, []);
  return {
    cursor: history.at(-1),
    page: history.length,
    total,
    acceptPage,
    reset,
    hasNext: nextCursor !== null,
    next: () => {
      if (nextCursor) setHistory((prev) => [...prev, nextCursor]);
    },
    previous: () =>
      setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev)),
  };
}
export function Pagination({
  page,
  total,
  hasNext,
  next,
  previous,
  loading,
}: {
  page: number;
  total: number;
  hasNext: boolean;
  next: () => void;
  previous: () => void;
  loading: boolean;
}) {
  if (!total) return null;
  return (
    <nav className="pagination" aria-label="Results pages">
      <span className="muted">
        Page {page} · {total} results
      </span>
      <div className="button-row">
        <button
          className="button secondary small"
          disabled={loading || page === 1}
          onClick={previous}
        >
          Previous page
        </button>
        <button
          className="button secondary small"
          disabled={loading || !hasNext}
          onClick={next}
        >
          Next page
        </button>
      </div>
    </nav>
  );
}
