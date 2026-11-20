"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Clock3,
  GraduationCap,
  Layers3,
  Link2,
  ListFilter,
  LockKeyhole,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api, dateLabel } from "@/lib/client";
import {
  type ExamSummary,
  type StudentResult,
  type Page,
  examState,
} from "@/lib/types";
import { Pagination, usePagination } from "./pagination";
import { useApp } from "./providers";
import { Badge, Empty, Spinner } from "./ui";
import { Shell } from "./shell";
import { ShareExam } from "./share-exam";
function tone(state: string) {
  return (
    {
      Live: "green",
      Scheduled: "purple",
      Completed: "neutral",
      Draft: "orange",
    } as Record<string, string>
  )[state];
}
function JoinBox() {
  const [code, setCode] = useState("");
  const router = useRouter();
  return (
    <div className="join-card">
      <span className="feature-icon purple">
        <GraduationCap size={27} />
      </span>
      <h2>Your next challenge starts here.</h2>
      <p>Enter the code your teacher shared with you.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/join/${code.trim().toUpperCase()}`);
        }}
      >
        <label className="field">
          <span>Exam code</span>
          <input
            placeholder="e.g. A8B2C4D6E0"
            autoComplete="off"
            value={code}
            minLength={6}
            maxLength={12}
            pattern="[A-Za-z0-9]+"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            required
          />
        </label>
        <button className="button primary full">Find my exam</button>
      </form>
      <small>
        <LockKeyhole size={14} /> Your sign-in keeps your answers connected to
        you.
      </small>
    </div>
  );
}
export function Dashboard() {
  const params = useSearchParams();
  const tab = params.get("tab") || "overview";
  const { user } = useApp();
  const userId = user?.id;
  const role = user?.role;
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [attempts, setAttempts] = useState<StudentResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All exams");
  const pagination = usePagination();
  const { cursor, acceptPage } = pagination;
  const sequence = useRef(0);
  const [share, setShare] = useState<ExamSummary | null>(null);
  const load = useCallback(async () => {
    if (!userId) return;
    const request = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "24" });
      if (cursor) params.set("cursor", cursor);
      if (role === "teacher") {
        params.set("q", query);
        params.set("status", filter);
        const page = await api<Page<ExamSummary>>(
          `/api/exams/summary?${params}`,
        );
        if (request !== sequence.current) return;
        setExams(page.items);
        acceptPage(page);
      } else {
        const page = await api<Page<StudentResult>>(`/api/attempts?${params}`);
        if (request !== sequence.current) return;
        setAttempts(page.items);
        acceptPage(page);
      }
    } catch (e) {
      if (request === sequence.current) setError((e as Error).message);
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [userId, role, cursor, query, filter, acceptPage]);
  useEffect(() => {
    void load();
  }, [load]);
  const totals = exams.reduce(
    (counts, exam) => ({
      submitted: counts.submitted + exam.submittedCount,
      ungraded: counts.ungraded + exam.ungradedCount,
    }),
    { submitted: 0, ungraded: 0 },
  );
  const filtered = exams;
  return (
    <Shell active={tab}>
      <div className="page-heading">
        <div>
          <span className="kicker">
            {tab === "overview"
              ? "A LITTLE PROGRESS, EVERY DAY"
              : "YOUR CLASSROOM, CONNECTED"}
          </span>
          <h1>
            {tab === "overview"
              ? `Good to see you, ${user?.name.split(" ")[0] || "there"}.`
              : tab === "results"
                ? user?.role === "teacher"
                  ? "Every response tells a story."
                  : "See how far you’ve come."
                : tab === "join"
                  ? "Ready when you are."
                  : "Your exams, all together."}
            <span className="heading-spark">
              {tab === "overview" ? "✦" : ""}
            </span>
          </h1>
          <p>
            {user?.role === "teacher"
              ? "A little less admin. A little more room for great teaching."
              : "A focused space to do your best work."}
          </p>
        </div>
        {user?.role === "teacher" && (
          <Link className="button primary" href="/workspace/new">
            <Plus size={18} />
            Create exam
          </Link>
        )}
      </div>
      {error ? (
        <div className="panel error-panel">
          <h3>We couldn’t load your workspace.</h3>
          <p>{error}</p>
          <button className="button secondary" onClick={load}>
            Try again
          </button>
        </div>
      ) : loading ? (
        <Spinner />
      ) : user?.role === "teacher" ? (
        <>
          {tab === "overview" && (
            <>
              <div className="stats-grid">
                <Stat
                  icon={<ClipboardList />}
                  label="Total exams"
                  value={pagination.total}
                  note="Matching your current filters"
                  color="purple"
                />
                <Stat
                  icon={<GraduationCap />}
                  label="Student submissions"
                  value={totals.submitted}
                  note="For exams on this page"
                  color="teal"
                />
                <Stat
                  icon={<CheckCheck />}
                  label="Ready for review"
                  value={totals.ungraded}
                  note="For exams on this page"
                  color="orange"
                />
              </div>
              <div className="welcome-banner">
                <span className="welcome-icon">
                  <Sparkles size={30} />
                </span>
                <div>
                  <h3>Your next great exam starts with a question.</h3>
                  <p>
                    Mix question types, set your rules, and let us take care of
                    the details.
                  </p>
                </div>
                <Link className="button secondary small" href="/help#builder">
                  Explore the tools <BookOpen size={16} />
                </Link>
              </div>
            </>
          )}
          <section>
            <div className="list-heading">
              <h2>
                {tab === "results"
                  ? "Submissions & results"
                  : tab === "overview"
                    ? "Your exams"
                    : "All exams"}
                <span className="count-pill">{pagination.total}</span>
              </h2>
              {tab === "overview" && (
                <Link href="/workspace?tab=exams" className="text-link">
                  View all exams
                  <ChevronRight size={16} />
                </Link>
              )}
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
                  aria-label="Search exams"
                  maxLength={100}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search exams by name, subject, or code…"
                />
              </div>
              <div className="filter-select">
                <ListFilter size={17} />
                <select
                  aria-label="Filter by exam status"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    pagination.reset();
                  }}
                >
                  {["All exams", "Live", "Scheduled", "Draft", "Completed"].map(
                    (s) => (
                      <option key={s}>{s}</option>
                    ),
                  )}
                </select>
              </div>
              <button className="button secondary small" type="submit">
                Search
              </button>
            </form>
            {filtered.length ? (
              <div className="exam-grid">
                {filtered.map((exam, i) => {
                  const state = examState(exam);
                  return (
                    <article className="exam-card" key={exam.id}>
                      <div className="exam-card-top">
                        <span
                          className={`subject-icon ${["purple", "teal", "orange"][i % 3]}`}
                        >
                          {i % 3 === 0 ? (
                            <Layers3 />
                          ) : i % 3 === 1 ? (
                            <BookOpen />
                          ) : (
                            <ClipboardList />
                          )}
                        </span>
                        <Badge tone={tone(state)}>
                          {state === "Live" && <span className="status-dot" />}
                          {state}
                        </Badge>
                      </div>
                      <span className="exam-subject">{exam.subject}</span>
                      <h3>
                        <Link
                          href={
                            tab === "results"
                              ? `/workspace/exams/${exam.id}/submissions`
                              : `/workspace/exams/${exam.id}`
                          }
                        >
                          {exam.title}
                        </Link>
                      </h3>
                      <div className="exam-card-meta">
                        <span>
                          <ClipboardList size={15} />
                          {exam.questionCount} questions
                        </span>
                        <span>
                          <Clock3 size={15} />
                          {exam.duration} min
                        </span>
                        <span>{exam.totalPoints} pts</span>
                      </div>
                      <div className="exam-card-schedule">
                        <Clock3 size={15} />
                        <span>
                          {state === "Draft"
                            ? "Your next idea, taking shape"
                            : dateLabel(exam.startsAt)}
                        </span>
                      </div>
                      <div className="exam-card-bottom">
                        <span className="muted">
                          <GraduationCap size={16} />
                          {exam.submittedCount} submitted
                        </span>
                        <div>
                          {tab === "results" ? (
                            <Link
                              className="text-link"
                              href={`/workspace/exams/${exam.id}/submissions`}
                            >
                              Review
                              <ChevronRight size={15} />
                            </Link>
                          ) : (
                            <>
                              <button
                                className="icon-button"
                                onClick={() => setShare(exam)}
                                aria-label={`Share ${exam.title}`}
                              >
                                <Share2 size={17} />
                              </button>
                              <Link
                                className="icon-button"
                                href={`/workspace/exams/${exam.id}`}
                                aria-label={`Open ${exam.title}`}
                              >
                                <ChevronRight size={19} />
                              </Link>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <Empty
                icon={<ClipboardList />}
                title="Room for a new idea."
                text={
                  search || filter !== "All exams"
                    ? "Try a different search or filter."
                    : "Create your first exam and make it your own."
                }
                action={
                  <Link className="button primary" href="/workspace/new">
                    <Plus size={17} />
                    Create exam
                  </Link>
                }
              />
            )}
            <Pagination {...pagination} loading={loading} />
          </section>
          <div className="workspace-tip">
            <ShieldCheck size={20} />
            <div>
              <b>A fairer exam starts with clear expectations.</b>
              <span>
                Share your exam rules with students before they begin.
              </span>
            </div>
            <Link href="/help#security">
              Learn about proctoring
              <ChevronRight size={16} />
            </Link>
          </div>
        </>
      ) : (
        <>
          {tab !== "results" && <JoinBox />}
          {tab !== "join" && (
            <section className="student-results">
              <div className="list-heading">
                <h2>
                  {tab === "overview" ? "Your recent exams" : "My results"}
                </h2>
                <button className="text-link" onClick={load}>
                  Refresh
                </button>
              </div>
              {attempts.length ? (
                <div className="panel table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Exam</th>
                        <th>Status</th>
                        <th>Score</th>
                        <th>Remarks</th>
                        <th>Next step</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attempts.map((a) => (
                        <tr key={a.id}>
                          <td>
                            <b>{a.examTitle}</b>
                            <small>{dateLabel(a.startedAt)}</small>
                          </td>
                          <td>
                            <Badge
                              tone={
                                a.status === "terminated"
                                  ? "orange"
                                  : a.status === "active"
                                    ? "green"
                                    : "purple"
                              }
                            >
                              {a.status === "terminated"
                                ? "Ended by policy"
                                : a.status === "active"
                                  ? "In progress"
                                  : a.graded
                                    ? "Graded"
                                    : "Under review"}
                            </Badge>
                          </td>
                          <td>
                            {a.resultsPublished && a.graded ? (
                              <b>
                                {a.score} / {a.totalPoints}
                              </b>
                            ) : (
                              <span className="muted">
                                <LockKeyhole size={14} />
                                Awaiting release
                              </span>
                            )}
                          </td>
                          <td>
                            {a.resultsPublished && a.remarks ? a.remarks : "—"}
                          </td>
                          <td>
                            {a.status === "active" ? (
                              <Link
                                className="text-link"
                                href={`/exam/${a.id}`}
                              >
                                Resume exam
                              </Link>
                            ) : !a.feedback ? (
                              <Link
                                className="text-link"
                                href={`/feedback/${a.id}`}
                              >
                                Leave feedback
                              </Link>
                            ) : (
                              <span className="muted">
                                <Check size={14} /> All done
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty
                  icon={<GraduationCap />}
                  title="Your progress belongs here."
                  text="After you take an exam, you’ll find its status and released results here."
                />
              )}
              <Pagination {...pagination} loading={loading} />
            </section>
          )}
        </>
      )}
      {share && <ShareExam exam={share} close={() => setShare(null)} />}
    </Shell>
  );
}
function Stat({
  icon,
  label,
  value,
  note,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  note: string;
  color: string;
}) {
  return (
    <div className="stat-card">
      <div>
        <span className={`stat-icon ${color}`}>{icon}</span>
        <span className="stat-label">{label}</span>
      </div>
      <strong>{value.toString().padStart(2, "0")}</strong>
      <span className="stat-note">{note}</span>
    </div>
  );
}
