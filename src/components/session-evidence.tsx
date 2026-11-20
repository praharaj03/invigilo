"use client";
import { useState } from "react";
import { api, dateLabel } from "@/lib/client";
import type { Attempt } from "@/lib/types";
import type { RecordingClip } from "@/lib/media";
export function SessionEvidence({ attempt }: { attempt: Attempt }) {
  const [clips, setClips] = useState<RecordingClip[]>([]);
  const [current, setCurrent] = useState<RecordingClip | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [media, setMedia] = useState(attempt.media);
  if (!attempt.media && !attempt.monitoringEvents?.length) return null;
  async function load(more = false) {
    setBusy(true);
    setError("");
    try {
      const page = await api<{
        items: RecordingClip[];
        nextAfter: number | null;
        total: number;
        media: Attempt["media"];
      }>(
        `/api/recordings/${attempt.id}?limit=24${more && after !== null ? `&after=${after}` : ""}`,
      );
      setClips((prev) => (more ? [...prev, ...page.items] : page.items));
      setAfter(page.nextAfter);
      setTotal(page.total);
      setLoaded(true);
      setMedia(page.media);
      if (!more && page.items[0]) setCurrent(page.items[0]);
      return page.items;
    } catch (err) {
      setError((err as Error).message);
      return [];
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="session-evidence">
      <h3>Camera & session evidence</h3>
      <p>
        {media?.mode === "recording"
          ? `Saved recording · ${media.state === "complete" ? "all declared clips received" : "upload may be incomplete"}`
          : "Camera preview only — no video was recorded or saved"}
      </p>
      <p className="field-help">
        Visual flags are observations for review. They do not establish
        identity, prove cheating or automatically change marks.
      </p>
      {!!attempt.monitoringEvents?.length && (
        <details>
          <summary>
            Visual review signals ({attempt.monitoringEvents.length} recent
            events)
          </summary>
          {attempt.monitoringEvents.map((event, i) => (
            <p key={i}>
              {event.type.replaceAll("_", " ")} · {dateLabel(event.at)}
              {event.confidence !== undefined
                ? ` · model score ${Math.round(event.confidence * 100)}%`
                : ""}
            </p>
          ))}
        </details>
      )}
      {media?.mode === "recording" && (
        <>
          <button
            className="button secondary small"
            disabled={busy}
            onClick={() => load()}
          >
            {busy
              ? "Loading…"
              : loaded
                ? "Refresh recording"
                : "View saved recording"}
          </button>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          {loaded && (
            <p>
              {total} private clips saved
              {media.expectedClips !== undefined
                ? ` of ${media.expectedClips} declared clips`
                : " · final upload receipt not yet available"}
              . Gaps or an absent final receipt require review.
            </p>
          )}
          {current && (
            <video
              className="recording-player"
              key={current.id}
              src={`/api/recordings/${attempt.id}/clips/${current.id}`}
              controls
              playsInline
              onEnded={async () => {
                const index = clips.findIndex((clip) => clip.id === current.id);
                const next = clips[index + 1];
                if (next) setCurrent(next);
                else if (after !== null) {
                  const more = await load(true);
                  if (more[0]) setCurrent(more[0]);
                }
              }}
            />
          )}
          <div className="clip-list">
            {clips.map((clip) => (
              <button
                className={`button ${current?.id === clip.id ? "primary" : "secondary"} small`}
                key={clip.id}
                onClick={() => setCurrent(clip)}
              >
                Clip {clip.sequence + 1} · {Math.round(clip.durationMs / 1000)}s
              </button>
            ))}
          </div>
          {after !== null && (
            <button
              className="text-link"
              disabled={busy}
              onClick={() => load(true)}
            >
              Load more clips
            </button>
          )}
        </>
      )}
    </section>
  );
}
