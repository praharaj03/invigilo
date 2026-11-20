"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ClipboardList,
  Clock3,
  Globe2,
  LockKeyhole,
  Maximize2,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import { api, clientId, dateLabel } from "@/lib/client";
import type { Attempt, Exam } from "@/lib/types";
import { useApp } from "./providers";
import { Shell } from "./shell";
import { Badge, Spinner } from "./ui";
import { DeviceChecks } from "./device-checks";
type Overview = Omit<Exam, "questions"> & {
  questionCount: number;
  totalPoints: number;
};
export function JoinExam({ code }: { code: string }) {
  const { user, toast } = useApp();
  const [exam, setExam] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [starting, setStarting] = useState(false);
  const [online, setOnline] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const router = useRouter();
  useEffect(() => {
    setOnline(navigator.onLine);
    setFullscreen(
      !!document.documentElement.requestFullscreen &&
        document.fullscreenEnabled,
    );
    const on = () => setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    api<Overview>(`/api/join/${code}`)
      .then(setExam)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [code, user]);
  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!exam || !online) return;
    setStarting(true);
    try {
      if (exam.security.fullscreen && !document.fullscreenElement)
        await document.documentElement.requestFullscreen();
      const result = await api<{ attempt: Attempt }>(
        `/api/join/${code}/start`,
        "POST",
        {
          clientId: clientId(),
          details,
          consent,
          mediaConsent: exam.monitoring?.camera ? consent : undefined,
        },
      );
      router.push(
        result.attempt.status === "active"
          ? `/exam/${result.attempt.id}`
          : `/feedback/${result.attempt.id}`,
      );
    } catch (err) {
      if (document.fullscreenElement)
        await document.exitFullscreen().catch(() => {});
      toast((err as Error).message, true);
    } finally {
      setStarting(false);
    }
  }
  const scheduled = exam && Date.now() < Date.parse(exam.startsAt);
  const closed = exam && Date.now() >= Date.parse(exam.endsAt);
  return (
    <Shell active="join">
      <Link className="back-link" href="/workspace?tab=join">
        <ChevronLeft size={16} />
        Back to workspace
      </Link>
      {loading ? (
        <Spinner />
      ) : error ? (
        <div className="panel error-panel">
          <h1>Let’s find your exam.</h1>
          <p>{error}</p>
          <Link className="button primary" href="/workspace?tab=join">
            Try another code
          </Link>
        </div>
      ) : (
        exam && (
          <>
            <div className="page-heading">
              <div>
                <span className="kicker">TAKE A BREATH. YOU’VE GOT THIS.</span>
                <h1>{exam.title}</h1>
                <p>
                  {exam.subject} · Created by {exam.teacherName}
                </p>
              </div>
              <Badge tone="purple">{code}</Badge>
            </div>
            <div className="join-layout">
              <div className="panel join-details">
                <h2>Before you begin.</h2>
                <p className="exam-description">{exam.description}</p>
                <div className="review-stats">
                  <span>
                    <ClipboardList size={20} />
                    <b>{exam.questionCount}</b>Questions
                  </span>
                  <span>
                    <Clock3 size={20} />
                    <b>{exam.duration} min</b>Time limit
                  </span>
                  <span>
                    <Check size={20} />
                    <b>{exam.totalPoints}</b>Total marks
                  </span>
                </div>
                <div className="review-detail">
                  <b>Exam window</b>
                  <span>
                    {dateLabel(exam.startsAt)} — {dateLabel(exam.endsAt)}
                  </span>
                </div>
                {scheduled && (
                  <div className="callout warning">
                    Your exam opens {dateLabel(exam.startsAt)}. Return then to
                    begin.
                  </div>
                )}
                {closed && (
                  <div className="callout warning">
                    This exam’s entry window has closed.
                  </div>
                )}
                <h3>A few rules for a fair exam.</h3>
                <ul className="rules-list">
                  <li>
                    Keep a stable internet connection. Going offline ends your
                    exam.
                  </li>
                  {exam.security.strictFocus && (
                    <li>
                      Stay on this page. Switching tabs or apps creates a
                      security flag.
                    </li>
                  )}
                  {exam.security.fullscreen && (
                    <li>
                      Keep your browser in fullscreen throughout the exam.
                    </li>
                  )}
                  {exam.security.blockClipboard && (
                    <li>
                      Copy, paste, and right-click are restricted during the
                      exam.
                    </li>
                  )}
                  <li>
                    Developer tool shortcuts are restricted. The exam ends after{" "}
                    {exam.security.maxViolations} security{" "}
                    {exam.security.maxViolations === 1
                      ? "violation"
                      : "violations"}
                    .
                  </li>
                  <li>
                    Closing or reloading the exam page ends the attempt. You get
                    one attempt.
                  </li>
                  <li>
                    Your answers save automatically. When time runs out, saved
                    answers are submitted.
                  </li>
                  <li>Complete a short site feedback form after your exam.</li>
                </ul>
                <p className="field-help">
                  Browser controls help protect focus but cannot detect every
                  form of cheating.{" "}
                  <Link href="/help#security">See how proctoring works.</Link>
                </p>
              </div>
              <form className="panel readiness-card" onSubmit={start}>
                <span className="feature-icon teal">
                  <ShieldCheck size={27} />
                </span>
                <h2>A quick readiness check.</h2>
                <div className="readiness-check">
                  <Wifi size={18} />
                  <span>Internet connection</span>
                  <Badge tone={online ? "green" : "orange"}>
                    {online ? "Connected" : "Offline"}
                  </Badge>
                </div>
                <div className="readiness-check">
                  <Globe2 size={18} />
                  <span>Signed in</span>
                  <Check size={18} />
                </div>
                {exam.security.fullscreen && (
                  <div className="readiness-check">
                    <Maximize2 size={18} />
                    <span>Fullscreen support</span>
                    <Badge tone={fullscreen ? "green" : "orange"}>
                      {fullscreen ? "Ready" : "Unavailable"}
                    </Badge>
                  </div>
                )}
                <div className="signed-in-as">
                  <b>{user?.name}</b>
                  <span>{user?.email}</span>
                </div>
                {exam.fields.map((f) => (
                  <label className="field" key={f.id}>
                    <span>
                      {f.label} {f.required && <em>*</em>}
                    </span>
                    <input
                      value={details[f.id] || ""}
                      maxLength={300}
                      required={f.required}
                      onChange={(e) =>
                        setDetails((d) => ({ ...d, [f.id]: e.target.value }))
                      }
                    />
                  </label>
                ))}
                {exam.monitoring?.camera && (
                  <>
                    <div className="callout">
                      <span>
                        {exam.monitoring.recording
                          ? `This exam saves your camera${exam.monitoring.recordAudio ? " and microphone" : ""} privately for the teacher. Recording starts with the exam.`
                          : "This exam shows a local camera preview. Video is not recorded or uploaded. Visual review signals may be sent to the teacher."}
                      </span>
                    </div>
                    <DeviceChecks
                      recordingRequired={exam.monitoring.recording}
                      audioRequired={
                        exam.monitoring.recording && exam.monitoring.recordAudio
                      }
                      onReady={setMediaReady}
                    />
                  </>
                )}
                <label className="checkbox-label consent">
                  {exam.monitoring?.answerReview && (
                    <span className="field-help">
                      Written answers may be sent to Copyleaks for
                      teacher-requested AI review. Code similarity is compared
                      within this exam. Such signals do not prove misconduct.
                    </span>
                  )}
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    required
                  />
                  <span>
                    I’ve read the rules and agree to focus monitoring for this
                    exam.
                    {exam.monitoring?.camera &&
                      " I also consent to the camera policy shown above."}
                  </span>
                </label>
                <button
                  className="button primary full large"
                  disabled={
                    !consent ||
                    !online ||
                    !!scheduled ||
                    !!closed ||
                    starting ||
                    (!!exam.monitoring?.camera && !mediaReady) ||
                    (exam.security.fullscreen && !fullscreen)
                  }
                >
                  {starting ? "Preparing your exam…" : "Begin exam"}
                </button>
                <small className="readiness-note">
                  <LockKeyhole size={13} /> The timer starts as soon as you
                  begin.
                </small>
                {exam.security.fullscreen && !fullscreen && (
                  <div className="callout warning">
                    This browser does not support required fullscreen. Use a
                    supported desktop or Android browser, or ask your teacher to
                    change this requirement.
                  </div>
                )}
              </form>
            </div>
          </>
        )
      )}
    </Shell>
  );
}
