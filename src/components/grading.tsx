"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  GraduationCap,
  LockKeyhole,
  Search,
  ShieldAlert,
} from "lucide-react";
import { api, dateLabel } from "@/lib/client";
import {
  QUESTION_TYPES,
  totalPoints,
  type Attempt,
  type AttemptSummary,
  type Page,
  type Exam,
} from "@/lib/types";
import { useApp } from "./providers";
import { Shell } from "./shell";
import { Badge, Empty, Modal, Spinner } from "./ui";
import { DEMO } from "@/lib/config";
import { csvHeader, csvAttempt } from "@/lib/csv";
import { attemptSummary } from "@/lib/attempt-summary";
import { Pagination, usePagination } from "./pagination";
import { SessionEvidence } from "./session-evidence";
import { AnswerReviewButton } from "./answer-review";
export function Grading({ id }: { id: string }) {
  const { user, toast } = useApp();
  const [exam, setExam] = useState<Exam | null>(null);
  const [attempts, setAttempts] = useState<AttemptSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const pagination = usePagination();
  const { cursor, acceptPage } = pagination;
  const userId = user?.id;
  const sequence = useRef(0);
  const [selected, setSelected] = useState<Attempt | null>(null);
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    if (!userId) return;
    const request = ++sequence.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: "24", q: query });
      if (cursor) params.set("cursor", cursor);
      const [e, a] = await Promise.all([
        api<Exam>(`/api/exams/${id}`),
        api<Page<AttemptSummary>>(`/api/exams/${id}/submissions?${params}`),
      ]);
      if (request !== sequence.current) return;
      setExam(e);
      setAttempts(a.items);
      acceptPage(a);
      setError("");
    } catch (e) {
      if (request === sequence.current) setError((e as Error).message);
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [id, userId, cursor, query, acceptPage]);
  useEffect(() => {
    void load();
  }, [load]);
  async function select(summary: AttemptSummary) {
    setSaving(true);
    try {
      const { attempt } = await api<{ attempt: Attempt }>(
        `/api/attempts/${summary.id}`,
      );
      setSelected(attempt);
      setMarks(attempt.marks);
      setRemarks(attempt.remarks);
    } catch (error) {
      toast((error as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  async function grade() {
    if (!selected || !exam) return;
    if (
      exam.questions.some(
        (q) =>
          marks[q.id] === undefined ||
          !Number.isFinite(marks[q.id]) ||
          marks[q.id] < 0 ||
          marks[q.id] > q.points,
      )
    ) {
      toast("Enter valid marks for every question.", true);
      return;
    }
    setSaving(true);
    try {
      const a = await api<Attempt>(
        `/api/attempts/${selected.id}/grade`,
        "PATCH",
        { marks, remarks },
      );
      setAttempts((prev) =>
        prev.map((item) => (item.id === a.id ? attemptSummary(a) : item)),
      );
      setSelected(null);
      toast("Marks saved. Your feedback makes a difference.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  async function visibility() {
    if (!exam) return;
    setSaving(true);
    try {
      setExam(
        await api<Exam>(`/api/exams/${id}/visibility`, "PATCH", {
          published: !exam.resultsPublished,
        }),
      );
      toast(
        exam.resultsPublished
          ? "Results are now private."
          : "Graded results are now visible to students.",
      );
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  async function exportCsv() {
    if (!exam) return;
    if (!DEMO) {
      window.location.assign("/api/exams/" + id + "/export");
      return;
    }
    const { demoStore } = await import("@/lib/demo");
    const rows = demoStore().attempts.filter((a) => a.examId === exam.id);
    const url = URL.createObjectURL(
      new Blob([csvHeader(exam), ...rows.map((a) => csvAttempt(exam, a))], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = exam.title.replace(/[^a-z0-9]/gi, "-") + "-results.csv";
    link.click();
    URL.revokeObjectURL(url);
  }
  const filtered = attempts;
  return (
    <Shell active="results">
      {loading ? (
        <Spinner />
      ) : error ? (
        <div className="panel">
          <h2>Couldn’t load submissions.</h2>
          <p>{error}</p>
          <button className="button secondary" onClick={load}>
            Try again
          </button>
        </div>
      ) : (
        exam && (
          <>
            <Link className="back-link" href="/workspace?tab=results">
              <ChevronLeft size={16} />
              All exam results
            </Link>
            <div className="page-heading">
              <div>
                <span className="kicker">EVERY EFFORT, ACCOUNTED FOR</span>
                <h1>{exam.title}</h1>
                <p>
                  {pagination.total} students · {totalPoints(exam)} total marks
                  · {attempts.filter((a) => a.graded).length} reviewed on this
                  page
                </p>
              </div>
              <div className="button-row">
                <button className="button secondary" onClick={exportCsv}>
                  <Download size={17} />
                  Export CSV
                </button>
                <button
                  className={`button ${exam.resultsPublished ? "secondary" : "primary"}`}
                  disabled={saving}
                  onClick={visibility}
                >
                  {exam.resultsPublished ? (
                    <EyeOff size={17} />
                  ) : (
                    <Eye size={17} />
                  )}
                  {exam.resultsPublished ? "Hide results" : "Release results"}
                </button>
              </div>
            </div>
            <div
              className={`callout ${exam.resultsPublished ? "success" : ""}`}
            >
              {exam.resultsPublished ? (
                <Eye size={20} />
              ) : (
                <LockKeyhole size={20} />
              )}
              <span>
                {exam.resultsPublished
                  ? "Reviewed marks and remarks are visible in each student’s profile. Unreviewed work remains under review."
                  : "Results are private. Students can see their exam status; marks and remarks stay hidden until you release them."}
              </span>
            </div>
            <form
              className="list-toolbar"
              onSubmit={(e) => {
                e.preventDefault();
                setQuery(search);
                pagination.reset();
              }}
            >
              <div className="search-input">
                <Search size={18} />
                <input
                  aria-label="Search students"
                  maxLength={100}
                  placeholder="Search by student name or email…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button className="button secondary small" type="submit">
                Search
              </button>
              <button
                className="button secondary small"
                type="button"
                onClick={load}
              >
                Refresh submissions
              </button>
            </form>
            {filtered.length ? (
              <div className="panel table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Status</th>
                      <th>Score</th>
                      <th>Integrity</th>
                      <th>Site feedback</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <b>{a.studentName}</b>
                          <small>{a.studentEmail}</small>
                          {exam.fields.map((f) => (
                            <small key={f.id}>
                              {f.label}: {a.details[f.id] || "—"}
                            </small>
                          ))}
                        </td>
                        <td>
                          <Badge
                            tone={
                              a.status === "terminated"
                                ? "orange"
                                : a.status === "active"
                                  ? "green"
                                  : a.graded
                                    ? "purple"
                                    : "neutral"
                            }
                          >
                            {a.status === "active"
                              ? "In progress"
                              : a.status === "terminated"
                                ? "Ended by policy"
                                : a.graded
                                  ? "Reviewed"
                                  : "Needs review"}
                          </Badge>
                          <small>
                            {a.submittedAt && dateLabel(a.submittedAt)}
                          </small>
                        </td>
                        <td>
                          <b>
                            {a.graded
                              ? `${a.score} / ${totalPoints(exam)}`
                              : "Pending review"}
                          </b>
                        </td>
                        <td>
                          <span className="muted">
                            {a.violations.length ? (
                              <ShieldAlert size={15} />
                            ) : (
                              <CheckCheck size={15} />
                            )}
                            {a.violations.length} flags
                          </span>
                        </td>
                        <td>
                          {a.feedback ? (
                            <span title={a.feedback.comment}>
                              {"★".repeat(a.feedback.rating)}
                              <small>{a.feedback.comment.slice(0, 55)}</small>
                            </span>
                          ) : (
                            <span className="muted">Pending</span>
                          )}
                        </td>
                        <td>
                          <button
                            className="text-link"
                            disabled={saving}
                            onClick={() => select(a)}
                          >
                            {a.status === "active"
                              ? "View"
                              : a.graded
                                ? "Review again"
                                : "Mark answers"}
                            <ChevronRight size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                icon={<GraduationCap />}
                title="A little quiet, for now."
                text="Student submissions will appear here as they come in."
              />
            )}
            <Pagination {...pagination} loading={loading} />
            {selected && (
              <Modal
                title={`${selected.status === "active" ? "View" : "Review"} · ${selected.studentName}`}
                wide
                close={() => setSelected(null)}
              >
                <div className="grading-meta">
                  <span>{selected.studentEmail}</span>
                  <Badge
                    tone={
                      selected.status === "terminated" ? "orange" : "purple"
                    }
                  >
                    {selected.status}
                  </Badge>
                </div>
                {selected.reason && (
                  <div className="callout">{selected.reason}</div>
                )}
                {selected.violations.length > 0 && (
                  <details className="security-log">
                    <summary>
                      <ShieldAlert size={16} />
                      Integrity log · {selected.violations.length} events
                    </summary>
                    {selected.violations.map((v, i) => (
                      <p key={i}>
                        {v.type.replace("_", " ")} — {dateLabel(v.at)}
                      </p>
                    ))}
                  </details>
                )}
                <SessionEvidence attempt={selected} />
                {exam.questions.map((q, i) => {
                  const answer = selected.answers[q.id];
                  return (
                    <div className="grading-question" key={q.id}>
                      <div className="list-heading">
                        <span className="kicker">
                          QUESTION {i + 1} · {QUESTION_TYPES[q.type]}
                        </span>
                        <Badge>{q.points} marks</Badge>
                      </div>
                      <h3>{q.prompt}</h3>
                      {q.image && (
                        <img
                          className="question-image"
                          src={q.image}
                          alt="Question illustration"
                        />
                      )}
                      <div className="student-answer">
                        <span className="field-label">Student’s answer</span>
                        {q.type === "file" && answer ? (
                          <a
                            className="text-link"
                            href={String(answer)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open response attachment
                          </a>
                        ) : (
                          <p>
                            {Array.isArray(answer)
                              ? answer.join(" · ")
                              : answer || <em>No answer given</em>}
                          </p>
                        )}
                      </div>
                      {q.correctAnswers?.length ? (
                        <div className="correct-answer">
                          <CheckCheck size={16} />
                          <span>
                            Answer key: {q.correctAnswers.join(" · ")}
                          </span>
                        </div>
                      ) : null}
                      {q.explanation && (
                        <div className="marking-notes">
                          <b>Marking notes</b>
                          <p>{q.explanation}</p>
                        </div>
                      )}
                      {exam.monitoring?.answerReview &&
                        selected.status !== "active" &&
                        ["long", "short", "fill_blank", "code"].includes(
                          q.type,
                        ) && (
                          <AnswerReviewButton
                            key={`${selected.id}-${q.id}`}
                            attemptId={selected.id}
                            questionId={q.id}
                            code={q.type === "code"}
                          />
                        )}
                      <label className="marks-input">
                        Marks awarded
                        <input
                          aria-label={`Marks for question ${i + 1}`}
                          type="number"
                          min={0}
                          max={q.points}
                          step={0.5}
                          value={marks[q.id] ?? ""}
                          disabled={selected.status === "active"}
                          onChange={(e) =>
                            setMarks((m) => {
                              const next = { ...m };
                              if (e.target.value === "") delete next[q.id];
                              else next[q.id] = Number(e.target.value);
                              return next;
                            })
                          }
                        />
                        <span>/ {q.points}</span>
                        {["single", "multiple"].includes(q.type) &&
                        q.correctAnswers?.length ? (
                          <small>Automatically calculated · editable</small>
                        ) : (
                          <small>Manual review</small>
                        )}
                      </label>
                    </div>
                  );
                })}
                <label className="field">
                  <span>Remarks for this student</span>
                  <textarea
                    value={remarks}
                    maxLength={3000}
                    rows={3}
                    disabled={selected.status === "active"}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="What went well? What could they work on?"
                  />
                </label>
                <div className="grading-footer">
                  <span>
                    Total{" "}
                    <b>
                      {Object.values(marks).reduce((s, n) => s + n, 0)} /{" "}
                      {totalPoints(exam)}
                    </b>
                  </span>
                  <button
                    className="button primary"
                    disabled={saving || selected.status === "active"}
                    onClick={grade}
                  >
                    <FileCheck2 size={17} />
                    {saving ? "Saving…" : "Save marks & remarks"}
                  </button>
                </div>
              </Modal>
            )}
          </>
        )
      )}
    </Shell>
  );
}
