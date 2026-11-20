import { api, clientId } from "./client";
import { RECORDING_CLIP_MS, MAX_CLIP_BYTES, recordingMime } from "./media";
type Clip = { blob: Blob; sequence: number; durationMs: number };
export function captureRecording(
  stream: MediaStream,
  attemptId: string,
  firstSequence: number,
  onStatus: (status: string) => void,
  onError: (message: string) => void,
) {
  const mimeType = recordingMime();
  if (!mimeType)
    throw new Error(
      "This browser cannot record supported video. Run compatibility checks first.",
    );
  let recording = true;
  let recorder: MediaRecorder | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sequence = firstSequence;
  let chain = Promise.resolve();
  let pending = 0;
  let clipStopped: Promise<void> = Promise.resolve();
  let stopPromise: Promise<void> | undefined;
  function enqueue(clip: Clip) {
    pending++;
    chain = chain.then(async () => {
      let saved = false;
      for (let retry = 0; retry < 3; retry++) {
        try {
          const form = new FormData();
          form.set("clientId", clientId());
          form.set("sequence", String(clip.sequence));
          form.set("durationMs", String(Math.round(clip.durationMs)));
          form.set(
            "file",
            clip.blob,
            `clip-${clip.sequence}.${mimeType!.startsWith("video/mp4") ? "mp4" : "webm"}`,
          );
          const result = await fetch(`/api/recordings/${attemptId}`, {
            method: "POST",
            body: form,
            signal: AbortSignal.timeout(15000),
          });
          if (!result.ok)
            throw new Error(
              (await result.json()).error || "Clip upload failed.",
            );
          saved = true;
          onStatus(`Recording · clip ${clip.sequence + 1} saved`);
          break;
        } catch (error) {
          if (retry === 2) onError((error as Error).message);
          else
            await new Promise((resolve) =>
              setTimeout(resolve, (retry + 1) * 1000),
            );
        }
      }
      pending--;
      if (!saved) {
        recording = false;
        onStatus("Recording paused — a clip could not be saved");
        if (recorder?.state === "recording") recorder.stop();
      }
    });
  }
  function startClip() {
    if (!recording) return;
    if (pending >= 3) {
      recording = false;
      onError("Recording paused because uploads cannot keep up.");
      onStatus("Recording paused — slow upload");
      return;
    }
    const chunks: Blob[] = [];
    let resolveStopped: () => void = () => {};
    clipStopped = new Promise<void>((resolve) => {
      resolveStopped = resolve;
    });
    const began = performance.now();
    recorder = new MediaRecorder(stream, {
      mimeType: mimeType!,
      videoBitsPerSecond: 160000,
      audioBitsPerSecond: 24000,
    });
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = () => {
      recording = false;
      onError("The browser stopped recording.");
      onStatus("Recording stopped — browser error");
    };
    recorder.onstop = () => {
      if (timer) clearTimeout(timer);
      const durationMs = performance.now() - began;
      const blob = new Blob(chunks, { type: mimeType! });
      if (blob.size && durationMs >= 50 && blob.size <= MAX_CLIP_BYTES)
        enqueue({ blob, sequence: sequence++, durationMs });
      else if (blob.size > MAX_CLIP_BYTES) {
        recording = false;
        onError("A video clip exceeded the upload limit.");
      }
      resolveStopped();
      if (recording) startClip();
    };
    recorder.start();
    timer = setTimeout(() => {
      if (recorder?.state === "recording") recorder.stop();
    }, RECORDING_CLIP_MS);
  }
  startClip();
  onStatus("Recording · first clip will save shortly");
  return {
    stop() {
      if (stopPromise) return stopPromise;
      recording = false;
      if (timer) clearTimeout(timer);
      stopPromise = (async () => {
        if (recorder?.state === "recording") recorder.stop();
        await clipStopped;
        await chain;
        await api(`/api/recordings/${attemptId}/complete`, "POST", {
          clientId: clientId(),
          expectedClips: sequence,
        });
      })();
      return stopPromise;
    },
  };
}
