"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Check,
  Heart,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { api } from "@/lib/client";
import type { Attempt, Exam } from "@/lib/types";
import { useApp } from "./providers";
import { Logo, Spinner } from "./ui";
export function Feedback({ id }: { id: string }) {
  const { user, loading, toast } = useApp();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [rating, setRating] = useState(0);
  const [ease, setEase] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!user) return;
    api<{ attempt: Attempt; exam: Exam }>(`/api/attempts/${id}`)
      .then((result) => {
        setAttempt(result.attempt);
        setExam(result.exam);
      })
      .catch((e) => setError(e.message));
  }, [id, user]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating || !ease) {
      toast("Choose a rating for both questions.", true);
      return;
    }
    setSaving(true);
    try {
      setAttempt(
        await api<Attempt>(`/api/attempts/${id}/feedback`, "POST", {
          rating,
          ease,
          comment,
        }),
      );
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  if (loading) return <Spinner />;
  return (
    <div className="feedback-page">
      <header>
        <Logo />
        <span>
          <ShieldCheck size={16} /> A better space for assessment
        </span>
      </header>
      <main>
        {!user ? (
          <div className="panel">
            <h1>Sign in to finish up.</h1>
            <Link
              className="button primary"
              href={`/sign-in?redirect_url=${encodeURIComponent(`/feedback/${id}`)}`}
            >
              Sign in
            </Link>
          </div>
        ) : error ? (
          <div className="panel">
            <h1>Let’s reconnect.</h1>
            <p>{error}</p>
            <button
              className="button primary"
              onClick={() => location.reload()}
            >
              Try again
            </button>
          </div>
        ) : !attempt || !exam ? (
          <Spinner />
        ) : attempt.status === "active" ? (
          <div className="panel">
            <h2>Your exam is still in progress.</h2>
            <Link className="button primary" href={`/exam/${id}`}>
              Return to exam
            </Link>
          </div>
        ) : attempt.feedback ? (
          <div className="feedback-success">
            <span className="success-medallion">
              <Check size={42} />
            </span>
            <span className="kicker">ALL DONE. AND WELL DONE.</span>
            <h1>Every effort moves you forward.</h1>
            <p>
              Your answers and feedback have been saved.
              <br />
              Your teacher will review your work and release the results.
            </p>
            <Link
              className="button primary large"
              href="/workspace?tab=results"
            >
              Back to my workspace
            </Link>
            <span className="feedback-thanks">
              <Heart size={15} /> Thanks for helping us make Invigilo better.
            </span>
          </div>
        ) : (
          <>
            <div className="feedback-heading">
              <span className="feature-icon purple">
                <MessageSquare size={26} />
              </span>
              <span className="kicker">ONE LAST THING BEFORE YOU GO</span>
              <h1>
                Your voice makes
                <br />
                this space better.
              </h1>
              <p>
                {attempt.status === "terminated"
                  ? "Your exam has ended. Your saved answers are with your teacher."
                  : "Your exam is submitted. Take a moment to tell us how it felt."}
              </p>
              {attempt.status === "terminated" && (
                <div className="callout warning">{attempt.reason}</div>
              )}
              <span className="feedback-exam">{exam.title}</span>
            </div>
            <form className="panel feedback-form" onSubmit={submit}>
              <h2>How was your Invigilo experience?</h2>
              <p className="muted">
                This feedback is about the website. It won’t affect your marks.
              </p>
              <fieldset className="rating-fieldset">
                <legend>
                  How would you rate your overall experience? <em>*</em>
                </legend>
                <div className="star-rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      aria-label={`${n} star${n === 1 ? "" : "s"}`}
                      aria-pressed={rating === n}
                      type="button"
                      onClick={() => setRating(n)}
                      className={rating >= n ? "selected" : ""}
                    >
                      <Star
                        size={32}
                        fill={rating >= n ? "currentColor" : "none"}
                      />
                    </button>
                  ))}
                </div>
                <div className="rating-ends">
                  <span>Could be better</span>
                  <span>Loved it</span>
                </div>
              </fieldset>
              <fieldset className="rating-fieldset">
                <legend>
                  How easy was the website to use? <em>*</em>
                </legend>
                <div className="ease-rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label className={ease === n ? "selected" : ""} key={n}>
                      <input
                        type="radio"
                        name="ease"
                        value={n}
                        checked={ease === n}
                        onChange={() => setEase(n)}
                        required
                      />
                      <span>{n}</span>
                    </label>
                  ))}
                </div>
                <div className="rating-ends">
                  <span>Difficult</span>
                  <span>Very easy</span>
                </div>
              </fieldset>
              <label className="field">
                <span>
                  Anything we could do better? <small>Optional</small>
                </span>
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="A small detail, a big idea, or something that got in your way…"
                />
              </label>
              <button className="button primary full large" disabled={saving}>
                {saving ? "Sending your feedback…" : "Send feedback & finish"}
              </button>
              <small className="feedback-required">
                This short feedback form is required after every exam.
              </small>
            </form>
          </>
        )}
      </main>
      <footer>Made for educators & curious minds.</footer>
    </div>
  );
}
