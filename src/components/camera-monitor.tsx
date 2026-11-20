"use client";
import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { api, clientId } from "@/lib/client";
import { CAMERA_CONSTRAINTS } from "@/lib/media";
import { captureRecording } from "@/lib/recorder";
import { startVisualChecks } from "@/lib/vision";
import type { Attempt, MonitoringPolicy, MonitoringSignal } from "@/lib/types";
export function CameraMonitor({
  attempt,
  policy,
  onReady,
}: {
  attempt: Attempt;
  policy: MonitoringPolicy;
  onReady: (ready: boolean) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const previousStop = useRef<Promise<unknown> | null>(null);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState("Starting camera…");
  const [visual, setVisual] = useState("Visual checks loading…");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const mode = attempt.media?.mode || "preview";
  const recordAudio = attempt.media?.recordAudio || false;
  useEffect(() => {
    let mounted = true;
    let stream: MediaStream | undefined;
    let recorder: ReturnType<typeof captureRecording> | undefined;
    let stopVision = () => {};
    const sent: Partial<Record<MonitoringSignal, number>> = {};
    const streak = { no_face: 0, multiple_faces: 0, phone: 0 };
    function signal(type: MonitoringSignal, confidence?: number) {
      if (!mounted || Date.now() - (sent[type] || 0) < 30000) return;
      sent[type] = Date.now();
      void api(`/api/monitoring/${attempt.id}`, "POST", {
        clientId: clientId(),
        type,
        confidence,
      }).catch(() => {});
    }
    async function start() {
      setError("");
      setStatus("Starting camera…");
      setReady(false);
      onReady(false);
      try {
        await previousStop.current?.catch(() => {});
        if (!mounted) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: CAMERA_CONSTRAINTS,
          audio: mode === "recording" && recordAudio,
        });
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play();
        }
        stream.getVideoTracks().forEach((track) =>
          track.addEventListener("ended", () => {
            if (mounted) {
              setError("Camera disconnected. Reconnect it and retry.");
              setReady(false);
              onReady(false);
              signal("camera_lost");
            }
          }),
        );
        if (mode === "recording") {
          const receipt = await api<{ nextSequence: number }>(
            `/api/recordings/${attempt.id}/status`,
          );
          if (!mounted) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          recorder = captureRecording(
            stream,
            attempt.id,
            receipt.nextSequence,
            (message) => {
              if (mounted) setStatus(message);
            },
            (message) => {
              if (mounted) {
                setError(message);
                signal("recording_error");
              }
            },
          );
        } else setStatus("Camera preview — not saved");
        setReady(true);
        onReady(true);
        if (video.current)
          stopVision = startVisualChecks(
            video.current,
            policy.faceDetection,
            policy.phoneDetection,
            (result) => {
              streak.no_face = result.faceCount === 0 ? streak.no_face + 1 : 0;
              streak.multiple_faces =
                (result.faceCount || 0) > 1 ? streak.multiple_faces + 1 : 0;
              streak.phone = result.phoneScore >= 0.65 ? streak.phone + 1 : 0;
              if (streak.no_face >= 2) signal("no_face");
              if (streak.multiple_faces >= 2) signal("multiple_faces");
              if (streak.phone >= 2) signal("phone", result.phoneScore);
            },
            (message) => {
              if (mounted) {
                setVisual(message);
                if (/unavailable|could not/i.test(message))
                  signal("detector_error");
              }
            },
          );
      } catch (err) {
        if (mounted) {
          setError((err as Error).message);
          setStatus("Camera inactive");
          onReady(false);
          signal("camera_lost");
        }
        stream?.getTracks().forEach((track) => track.stop());
      }
    }
    void start();
    return () => {
      mounted = false;
      stopVision();
      if (recorder)
        previousStop.current = recorder
          .stop()
          .catch(() => {})
          .finally(() => stream?.getTracks().forEach((track) => track.stop()));
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [
    attempt.id,
    mode,
    recordAudio,
    policy.faceDetection,
    policy.phoneDetection,
    onReady,
    retry,
  ]);
  return (
    <section
      className="camera-monitor panel"
      aria-label="Exam camera monitoring"
    >
      <div className="camera-monitor-label">
        <Camera size={16} />
        <b>
          {mode === "recording" && ready && !error
            ? "Recording"
            : ready
              ? "Live camera preview"
              : "Camera setup"}
        </b>
        <span
          className={`camera-dot ${mode === "recording" && ready && !error ? "recording" : ""}`}
        />
      </div>
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        aria-label="Live exam camera"
      />
      <p role="status">{status}</p>
      <small>{visual}</small>
      {error && (
        <div className="callout warning" role="alert">
          {error}
        </div>
      )}
      {error && (
        <button
          type="button"
          className="button secondary small"
          onClick={() => setRetry((value) => value + 1)}
        >
          Retry camera
        </button>
      )}
      <p className="field-help">
        {mode === "recording"
          ? `Saved privately for your teacher in short clips${recordAudio ? ", including microphone audio" : ", without microphone audio"}.`
          : "Video stays on your device. Only visual review signals are sent to your teacher."}{" "}
        Visual flags can be wrong and need teacher review.
      </p>
    </section>
  );
}
