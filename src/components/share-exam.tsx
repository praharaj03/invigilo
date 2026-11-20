"use client";
import { Clock3, Copy } from "lucide-react";
import { dateLabel } from "@/lib/client";
import type { Exam } from "@/lib/types";
import { useApp } from "./providers";
import { Modal } from "./ui";

export function ShareExam({
  exam,
  close,
}: {
  exam: Pick<Exam, "code" | "status" | "startsAt" | "endsAt">;
  close: () => void;
}) {
  const { toast } = useApp();
  const link =
    typeof window !== "undefined" ? `${location.origin}/join/${exam.code}` : "";
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast("Copied to clipboard.");
    } catch {
      toast("Select and copy the link manually.", true);
    }
  }
  return (
    <Modal title="A simple way in." close={close}>
      <p className="muted">
        Share this exam with your students. They’ll sign in before joining.
      </p>
      {exam.status === "draft" && (
        <div className="callout warning">
          This exam is a draft. Publish it before students can use this code.
        </div>
      )}
      <div className="share-code">
        <span>EXAM CODE</span>
        <strong>{exam.code}</strong>
        <button
          className="button secondary small"
          onClick={() => copy(exam.code)}
        >
          <Copy size={15} />
          Copy code
        </button>
      </div>
      <label className="field">
        <span>Exam link</span>
        <div className="input-action">
          <input value={link} readOnly aria-label="Exam share link" />
          <button
            className="icon-button"
            aria-label="Copy exam link"
            onClick={() => copy(link)}
          >
            <Copy size={18} />
          </button>
        </div>
      </label>
      <div className="mini-info">
        <Clock3 size={17} />
        {dateLabel(exam.startsAt)} — {dateLabel(exam.endsAt)}
      </div>
      <button className="button primary full" onClick={close}>
        All set
      </button>
    </Modal>
  );
}
