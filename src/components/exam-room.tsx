"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Cloud,
  FileUp,
  LockKeyhole,
  Maximize2,
  Send,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { api, clientId, uploadFile } from "@/lib/client";
import { DEMO } from "@/lib/config";
import {
  QUESTION_TYPES,
  type Answers,
  type Attempt,
  type Exam,
  type Question,
} from "@/lib/types";
import { useApp } from "./providers";
import { Badge, Logo, Modal, Spinner } from "./ui";
import { CameraMonitor } from "./camera-monitor";
function shuffled<T>(values: T[], seed: string) {
  const list = [...values];
  let n = [...seed].reduce((v, c) => v + c.charCodeAt(0), 0);
  for (let i = list.length - 1; i > 0; i--) {
    n = (n * 1664525 + 1013904223) >>> 0;
    const j = n % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
export function ExamRoom({ id }: { id: string }) {
  const { toast, user, loading: authLoading } = useApp();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [index, setIndex] = useState(0);
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const flaggedRef = useRef<Set<string>>(new Set());
  const [mediaReady, setMediaReady] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState("All answers saved");
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [needsFullscreen, setNeedsFullscreen] = useState(false);
  const [offlineEnded, setOfflineEnded] = useState(false);
  const [online, setOnline] = useState(true);
  const active = useRef(false);
  const answerRef = useRef<Answers>({});
  const revision = useRef(0);
  const attemptRef = useRef<Attempt | null>(null);
  const lastFocusEvent = useRef(0);
  const uploading = useRef(false);
  const router = useRouter();
  const handleAttempt = useCallback(
    (a: Attempt) => {
      setAttempt(a);
      attemptRef.current = a;
      if (a.status !== "active") {
        active.current = false;
        if (document.fullscreenElement)
          void document.exitFullscreen().catch(() => {});
        router.replace(`/feedback/${id}`);
      }
    },
    [id, router],
  );
  const recordEvent = useCallback(
    async (type: string) => {
      if (!active.current && type !== "offline") return;
      try {
        const result = await api<{ attempt: Attempt }>(
          `/api/attempts/${id}/events`,
          "POST",
          { clientId: clientId(), type },
        );
        handleAttempt(result.attempt);
        if (result.attempt.status === "active")
          toast(
            `Focus reminder: ${result.attempt.violations.length} of ${exam?.security.maxViolations || 3} security flags.`,
            true,
          );
      } catch {
        setSaveState("Connection interrupted");
      }
    },
    [id, handleAttempt, toast, exam?.security.maxViolations],
  );
  const sync = useCallback(
    async (submit = false) => {
      if (!active.current) return;
      const seq = ++revision.current;
      setSaveState("Saving your answers…");
      try {
        const result = await api<{ attempt: Attempt }>(
          `/api/attempts/${id}${submit ? "/submit" : ""}`,
          submit ? "POST" : "PATCH",
          {
            answers: answerRef.current,
            clientId: clientId(),
            revision: seq,
            reviewIds: [...flaggedRef.current],
          },
        );
        handleAttempt(result.attempt);
        setSaveState("All answers saved");
      } catch (e) {
        setSaveState("Couldn’t save · retrying");
        if (submit) throw e;
      }
    },
    [id, handleAttempt],
  );
  useEffect(() => {
    if (!user) return;
    let mounted = true;
    api<{ exam: Exam; attempt: Attempt }>(`/api/attempts/${id}`)
      .then(async (result) => {
        if (!mounted) return;
        if (
          result.attempt.clientId !== clientId() &&
          result.attempt.status === "active"
        ) {
          setError(
            "This exam is active in a different browser session. Return to the original tab.",
          );
          return;
        }
        if (
          localStorage.getItem(`invigilo-offline-${id}`) &&
          result.attempt.status === "active"
        ) {
          await api(`/api/attempts/${id}/events`, "POST", {
            clientId: clientId(),
            type: "offline",
          });
          router.replace(`/feedback/${id}`);
          return;
        }
        setExam(result.exam);
        setAnswers(result.attempt.answers);
        flaggedRef.current = new Set(result.attempt.reviewIds || []);
        setFlagged(flaggedRef.current);
        answerRef.current = result.attempt.answers;
        revision.current = result.attempt.revision;
        active.current = result.attempt.status === "active";
        setNeedsFullscreen(
          result.exam.security.fullscreen && !document.fullscreenElement,
        );
        handleAttempt(result.attempt);
      })
      .catch((e) => mounted && setError(e.message));
    return () => {
      mounted = false;
    };
  }, [id, user, router, handleAttempt]);
  useEffect(() => {
    if (!attempt || !exam || !active.current) return;
    function tick() {
      const remaining = Math.max(
        0,
        Math.ceil((Date.parse(attempt!.deadline) - Date.now()) / 1000),
      );
      setSeconds(remaining);
      if (!remaining && active.current) void sync(true).catch(() => {});
    }
    tick();
    const timer = setInterval(tick, 1000);
    const heartbeat = setInterval(() => {
      void sync();
    }, 8000);
    return () => {
      clearInterval(timer);
      clearInterval(heartbeat);
    };
  }, [attempt?.deadline, exam, sync]);
  useEffect(() => {
    if (!exam || !attempt) return;
    function focusFlag(type: string) {
      if (
        !active.current ||
        uploading.current ||
        Date.now() - lastFocusEvent.current < 1800
      )
        return;
      lastFocusEvent.current = Date.now();
      void recordEvent(type);
    }
    const visibility = () => {
      if (document.hidden && exam!.security.strictFocus)
        focusFlag("visibility");
    };
    const blur = () => {
      if (exam!.security.strictFocus) focusFlag("focus");
    };
    const fullscreen = () => {
      if (
        !document.fullscreenElement &&
        active.current &&
        exam!.security.fullscreen
      ) {
        setNeedsFullscreen(true);
        void recordEvent("fullscreen");
      }
    };
    const keydown = (e: KeyboardEvent) => {
      if (!active.current) return;
      const key = e.key.toLowerCase();
      if (
        key === "f12" ||
        ((e.ctrlKey || e.metaKey) &&
          ((e.shiftKey && ["i", "j", "c"].includes(key)) ||
            ["u", "s", "p"].includes(key)))
      ) {
        e.preventDefault();
        focusFlag("shortcut");
      }
    };
    const clipboard = (e: Event) => {
      if (active.current && exam!.security.blockClipboard) {
        e.preventDefault();
        focusFlag("clipboard");
      }
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (active.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const pagehide = () => {
      if (active.current && !DEMO)
        navigator.sendBeacon(
          `/api/attempts/${id}/events`,
          new Blob(
            [JSON.stringify({ clientId: clientId(), type: "page_exit" })],
            { type: "application/json" },
          ),
        );
    };
    const offline = () => {
      if (!active.current) return;
      localStorage.setItem(`invigilo-offline-${id}`, "true");
      setOfflineEnded(true);
      setOnline(false);
      void recordEvent("offline");
      active.current = false;
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
    };
    const reconnect = () => {
      setOnline(true);
      if (localStorage.getItem(`invigilo-offline-${id}`))
        void api(`/api/attempts/${id}/events`, "POST", {
          clientId: clientId(),
          type: "offline",
        })
          .then(() => router.replace(`/feedback/${id}`))
          .catch(() => {});
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", blur);
    document.addEventListener("fullscreenchange", fullscreen);
    document.addEventListener("keydown", keydown);
    for (const event of ["copy", "cut", "paste", "contextmenu"])
      document.addEventListener(event, clipboard);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("pagehide", pagehide);
    window.addEventListener("offline", offline);
    window.addEventListener("online", reconnect);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", blur);
      document.removeEventListener("fullscreenchange", fullscreen);
      document.removeEventListener("keydown", keydown);
      for (const event of ["copy", "cut", "paste", "contextmenu"])
        document.removeEventListener(event, clipboard);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("pagehide", pagehide);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", reconnect);
    };
  }, [exam, attempt?.id, id, recordEvent, router]);
  useEffect(() => {
    if (!attempt || !active.current) return;
    const timer = setTimeout(() => {
      void sync();
    }, 1200);
    return () => clearTimeout(timer);
  }, [answers, flagged, attempt?.id, sync]);
  const answer = (qid: string, value: string | string[]) => {
    const updated = { ...answerRef.current, [qid]: value };
    answerRef.current = updated;
    setAnswers(updated);
    setSaveState("Unsaved changes");
  };
  async function submit() {
    setSubmitting(true);
    try {
      await sync(true);
    } catch (e) {
      toast((e as Error).message, true);
      setSubmitting(false);
    }
  }
  if (authLoading) return <Spinner />;
  if (!user)
    return (
      <main className="auth-page">
        <Logo />
        <div className="panel">
          <h1>Sign in to your exam.</h1>
          <Link
            className="button primary"
            href={`/sign-in?redirect_url=${encodeURIComponent(`/exam/${id}`)}`}
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  if (error)
    return (
      <main className="auth-page">
        <Logo />
        <div className="panel">
          <h2>We couldn’t open this exam.</h2>
          <p>{error}</p>
          <Link href="/workspace" className="button primary">
            Back to workspace
          </Link>
        </div>
      </main>
    );
  if (!exam || !attempt) return <Spinner />;
  if (offlineEnded)
    return (
      <main className="auth-page">
        <Logo />
        <div className="panel offline-ended">
          <span className="feature-icon orange">
            <WifiOff />
          </span>
          <h1>Your exam has ended.</h1>
          <p>
            The internet connection was lost. Your previously saved answers are
            kept. Reconnect to complete your site feedback.
          </p>
          <p className="muted">
            {online
              ? "Connection restored. Finalizing your attempt…"
              : "Waiting for your internet connection…"}
          </p>
          {online && (
            <button
              className="button primary"
              onClick={() => {
                void recordEvent("offline");
              }}
            >
              Continue
            </button>
          )}
        </div>
      </main>
    );
  const questions = exam.security.shuffle
    ? shuffled(exam.questions, attempt.id)
    : exam.questions;
  const q = questions[index];
  const answered = questions.filter((question) => {
    const a = answers[question.id];
    return Array.isArray(a) ? a.length > 0 : !!a?.trim();
  }).length;
  return (
    <div className="exam-room">
      <header className="exam-room-header">
        <Logo />
        <div className="exam-room-title">
          <b>{exam.title}</b>
          <span>
            {exam.subject} · {attempt.studentName}
          </span>
        </div>
        <div className={`exam-timer ${seconds < 300 ? "low" : ""}`}>
          <Clock3 size={20} />
          <div>
            <small>TIME LEFT</small>
            <b>
              {Math.floor(seconds / 60)
                .toString()
                .padStart(2, "0")}
              :{(seconds % 60).toString().padStart(2, "0")}
            </b>
          </div>
        </div>
      </header>
      <div className="exam-status-bar">
        <span>
          <ShieldCheck size={16} />
          Focused exam in progress
        </span>
        <span>
          <Cloud size={16} />
          {saveState}
        </span>
        <span>
          {attempt.violations.length} / {exam.security.maxViolations} flags
        </span>
      </div>
      <main className="exam-room-layout">
        <section className="answer-panel panel">
          <div className="list-heading">
            <span className="kicker">
              QUESTION {index + 1} OF {questions.length}
            </span>
            <div className="button-row">
              <Badge tone="purple">
                {q.points} {q.points === 1 ? "mark" : "marks"}
              </Badge>
              <button
                className={`button secondary small review-toggle ${flagged.has(q.id) ? "flagged" : ""}`}
                aria-label={
                  flagged.has(q.id) ? "Unmark review" : "Mark for review"
                }
                aria-pressed={flagged.has(q.id)}
                onClick={() =>
                  setFlagged(() => {
                    const s = new Set(flaggedRef.current);
                    if (s.has(q.id)) s.delete(q.id);
                    else s.add(q.id);
                    flaggedRef.current = s;
                    return s;
                  })
                }
              >
                <Bookmark size={19} />
                {flagged.has(q.id) ? "Unmark review" : "Mark for review"}
              </button>
            </div>
          </div>
          <span className="question-type-label">
            {QUESTION_TYPES[q.type]}
            {q.type === "multiple" ? " · Select all that apply" : ""}
          </span>
          <Badge
            tone={
              flagged.has(q.id)
                ? "orange"
                : (
                      Array.isArray(answers[q.id])
                        ? answers[q.id].length
                        : String(answers[q.id] || "").trim().length
                    )
                  ? "green"
                  : "neutral"
            }
          >
            {flagged.has(q.id)
              ? "Marked for review"
              : (
                    Array.isArray(answers[q.id])
                      ? answers[q.id].length
                      : String(answers[q.id] || "").trim().length
                  )
                ? "Marked"
                : "Unmarked"}
          </Badge>
          <h1 className="exam-question">{q.prompt}</h1>
          {q.image && (
            <img
              className="question-image"
              src={q.image}
              alt="Question illustration"
            />
          )}
          <fieldset
            className="answer-fieldset"
            disabled={submitting || (!!exam.monitoring?.camera && !mediaReady)}
          >
            <legend className="sr-only">Your answer</legend>
            <QuestionInput
              q={q}
              value={answers[q.id]}
              onChange={(value) => answer(q.id, value)}
              onUpload={async (file) => {
                uploading.current = true;
                try {
                  const url = await uploadFile(file, id, q.id);
                  answer(q.id, url);
                  toast("Response attached.");
                } catch (e) {
                  toast((e as Error).message, true);
                } finally {
                  setTimeout(() => {
                    uploading.current = false;
                  }, 2000);
                }
              }}
              onFileDialog={() => {
                uploading.current = true;
                setTimeout(() => {
                  uploading.current = false;
                }, 60000);
              }}
            />
          </fieldset>
          <div className="answer-navigation">
            <button
              className="button secondary"
              disabled={index === 0 || submitting}
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeft size={16} />
              Previous
            </button>
            <button
              className="text-link"
              disabled={submitting}
              onClick={() => answer(q.id, q.type === "multiple" ? [] : "")}
            >
              Clear answer
            </button>
            {index < questions.length - 1 ? (
              <button
                className="button primary"
                onClick={() => setIndex(index + 1)}
              >
                Next question
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                className="button primary"
                onClick={() => setConfirm(true)}
              >
                <CheckCheck size={18} />
                Review & submit
              </button>
            )}
          </div>
        </section>
        <aside className="exam-navigation">
          {exam.monitoring?.camera && attempt.status === "active" && (
            <CameraMonitor
              attempt={attempt}
              policy={exam.monitoring}
              onReady={setMediaReady}
            />
          )}
          <div className="panel">
            <div className="list-heading">
              <h3>Your progress</h3>
              <span className="muted">
                {answered}/{questions.length}
              </span>
            </div>
            <div className="progress-track">
              <span
                style={{ width: `${(answered / questions.length) * 100}%` }}
              />
            </div>
            <div className="question-map">
              {questions.map((question, i) => (
                <button
                  aria-label={`Go to question ${i + 1}`}
                  aria-current={index === i ? "step" : undefined}
                  className={`${answers[question.id]?.length ? "answered" : ""} ${i === index ? "current" : ""} ${flagged.has(question.id) ? "flagged" : ""}`}
                  key={question.id}
                  onClick={() => setIndex(i)}
                >
                  {i + 1}
                  {flagged.has(question.id) && <Bookmark size={9} />}
                </button>
              ))}
            </div>
            <div className="map-legend">
              <span>
                <i className="answered" />
                Marked
              </span>
              <span>
                <i />
                Unmarked
              </span>
              <span>
                <Bookmark size={12} />
                Marked for review
              </span>
            </div>
            <button
              className="button primary full"
              onClick={() => setConfirm(true)}
            >
              <Send size={17} />
              Submit exam
            </button>
          </div>
          <p className="field-help">
            Marked means answered. Review markers can be removed and do not
            affect marks.
          </p>
          <div className="exam-reminder">
            <ShieldCheck size={21} />
            <h4>A little focus goes a long way.</h4>
            <p>
              Stay on this page, keep your connection stable, and take it one
              question at a time.
            </p>
          </div>
        </aside>
      </main>
      <footer className="exam-footer">
        <LockKeyhole size={14} />
        Your answers are private and save automatically.
      </footer>
      {confirm && (
        <Modal
          title="Ready to hand it in?"
          close={() => !submitting && setConfirm(false)}
        >
          <p className="muted">
            You’ve answered{" "}
            <b>
              {answered} of {questions.length}
            </b>{" "}
            questions.
            {flagged.size > 0 && ` ${flagged.size} flagged for review.`}
          </p>
          {answered < questions.length && (
            <div className="callout warning">
              <AlertTriangle size={19} />
              <span>
                {questions.length - answered} questions are unanswered. You can
                still return to finish them.
              </span>
            </div>
          )}
          <p>
            After submitting, you’ll complete a short feedback form about your
            experience.
          </p>
          <div className="button-row modal-actions">
            <button
              className="button secondary"
              disabled={submitting}
              onClick={() => setConfirm(false)}
            >
              Keep working
            </button>
            <button
              className="button primary"
              disabled={submitting}
              onClick={submit}
            >
              {submitting ? "Submitting…" : "Submit my exam"}
            </button>
          </div>
        </Modal>
      )}
      {needsFullscreen && !offlineEnded && (
        <Modal title="Let’s bring the focus back." close={() => {}}>
          <span className="feature-icon purple">
            <Maximize2 />
          </span>
          <p>
            This exam requires fullscreen. Your timer continues while you
            return.
          </p>
          <button
            className="button primary full"
            onClick={async () => {
              try {
                await document.documentElement.requestFullscreen();
                setNeedsFullscreen(false);
              } catch {
                toast("Fullscreen could not be started in this browser.", true);
              }
            }}
          >
            Return to fullscreen
          </button>
        </Modal>
      )}
    </div>
  );
}
function QuestionInput({
  q,
  value,
  onChange,
  onUpload,
  onFileDialog,
}: {
  q: Question;
  value?: string | string[];
  onChange: (v: string | string[]) => void;
  onUpload: (f: File) => Promise<void>;
  onFileDialog: () => void;
}) {
  if (["single", "multiple", "true_false"].includes(q.type))
    return (
      <div className="answer-options">
        {q.options.map((option, i) => {
          const selected = Array.isArray(value)
            ? value.includes(option)
            : value === option;
          return (
            <label
              className={`answer-option ${selected ? "selected" : ""}`}
              key={option}
            >
              <input
                type={q.type === "multiple" ? "checkbox" : "radio"}
                name={q.id}
                checked={selected}
                onChange={() =>
                  onChange(
                    q.type === "multiple"
                      ? selected
                        ? (Array.isArray(value) ? value : []).filter(
                            (a) => a !== option,
                          )
                        : [...(Array.isArray(value) ? value : []), option]
                      : option,
                  )
                }
              />
              <span className="option-letter">
                {String.fromCharCode(65 + i)}
              </span>
              <span>{option}</span>
              {selected && <Check size={18} />}
            </label>
          );
        })}
      </div>
    );
  if (q.type === "file")
    return (
      <div className="file-answer">
        <FileUp size={30} />
        <h3>Add your response.</h3>
        <p>
          JPG, PNG, WebP, PDF, or TXT · up to {DEMO ? "600 KB in demo" : "3 MB"}
        </p>
        <label className="button secondary upload-label">
          Choose file
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf,text/plain"
            onClick={onFileDialog}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onUpload(file);
            }}
          />
        </label>
        {value && (
          <span className="muted">
            <CheckCheck size={17} /> Response attached
          </span>
        )}
      </div>
    );
  if (q.type === "ordering") {
    const order: string[] =
      typeof value === "string" && value
        ? value.split("\n")
        : [...q.options].reverse();
    return (
      <div>
        <p className="field-help">
          Use the controls to put the items in the right order, then confirm
          your order.
        </p>
        {order.map((item, i) => (
          <div className="ordering-item" key={item}>
            <span>{i + 1}</span>
            <b>{item}</b>
            <button
              className="button secondary small"
              disabled={i === 0}
              onClick={() => {
                const list = [...order];
                [list[i], list[i - 1]] = [list[i - 1], list[i]];
                onChange(list.join("\n"));
              }}
            >
              Move up
            </button>
            <button
              className="button secondary small"
              disabled={i === order.length - 1}
              onClick={() => {
                const list = [...order];
                [list[i], list[i + 1]] = [list[i + 1], list[i]];
                onChange(list.join("\n"));
              }}
            >
              Move down
            </button>
          </div>
        ))}
        <button
          className="button secondary small"
          onClick={() => onChange(order.join("\n"))}
        >
          Confirm order
        </button>
      </div>
    );
  }
  if (q.type === "matching") {
    const pairs = q.options.map((s) => s.split(/\s*→\s*/));
    let selected: Record<string, string> = {};
    try {
      selected = value ? JSON.parse(String(value)) : {};
    } catch {
      /* empty */
    }
    const choices = q.matchChoices || pairs.map((p) => p[1] || p[0]).reverse();
    return (
      <div className="matching-answers">
        {pairs.map(([term], i) => (
          <label className="matching-row" key={i}>
            <b>{term}</b>
            <select
              aria-label={`Match for ${term}`}
              value={selected[term] || ""}
              onChange={(e) =>
                onChange(
                  JSON.stringify({ ...selected, [term]: e.target.value }),
                )
              }
            >
              <option value="">Choose a match</option>
              {choices.map((choice, n) => (
                <option key={n}>{choice}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
    );
  }
  return (
    <label className="field">
      <span>Your answer</span>
      {q.type === "long" || q.type === "code" ? (
        <textarea
          className={q.type === "code" ? "code-answer" : undefined}
          spellCheck={q.type === "code" ? false : undefined}
          rows={9}
          placeholder="Take your time. Put your thinking into words…"
          maxLength={20000}
          value={String(value || "")}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          type={q.type === "numeric" ? "number" : "text"}
          step={q.type === "numeric" ? "any" : undefined}
          placeholder={
            q.type === "numeric"
              ? "Enter a numerical answer"
              : "Write your answer here…"
          }
          maxLength={20000}
          value={String(value || "")}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
