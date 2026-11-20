export const RECORDING_CLIP_MS = 15_000;
export const MAX_CLIP_BYTES = 3_000_000;
export const CAMERA_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 640 },
  height: { ideal: 360 },
  frameRate: { ideal: 15, max: 20 },
  facingMode: "user",
};
export function recordingMime() {
  if (typeof MediaRecorder === "undefined") return null;
  return (
    [
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp8",
      "video/mp4",
      "video/webm",
    ].find((type) => MediaRecorder.isTypeSupported(type)) || null
  );
}
export interface RecordingClip {
  id: string;
  attemptId: string;
  sequence: number;
  durationMs: number;
  bytes: number;
  mimeType: string;
  createdAt: string;
}
