"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Mic, Wifi, ShieldCheck } from "lucide-react";
import { CAMERA_CONSTRAINTS, recordingMime } from "@/lib/media";
import { DEMO } from "@/lib/config";
export function DeviceChecks({
  recordingRequired = false,
  audioRequired = false,
  onReady,
}: {
  recordingRequired?: boolean;
  audioRequired?: boolean;
  onReady?: (ready: boolean) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const microphone = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const alive = useRef(true);
  const checking = useRef(false);
  const [camera, setCamera] = useState("Not checked");
  const [mic, setMic] = useState("Not checked");
  const [network, setNetwork] = useState("Not checked");
  const [browser, setBrowser] = useState("Not checked");
  const [level, setLevel] = useState(0);
  const [cameraOk, setCameraOk] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    alive.current = true;
    let mounted = true;
    let micPermission: PermissionStatus | undefined;
    const permissionChanged = () => {
      if (micPermission?.state !== "granted" && alive.current) {
        setMicOk(false);
        setMic(
          "Microphone permission changed — check it again before starting.",
        );
      }
    };
    void navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((status) => {
        if (!mounted) return;
        micPermission = status;
        status.addEventListener("change", permissionChanged);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      alive.current = false;
      micPermission?.removeEventListener("change", permissionChanged);
      stream.current?.getTracks().forEach((t) => t.stop());
      microphone.current?.getTracks().forEach((t) => t.stop());
      if (audio.current?.state !== "closed")
        void audio.current?.close().catch(() => {});
    };
  }, []);
  useEffect(() => {
    onReady?.(
      !busy &&
        cameraOk &&
        (!audioRequired || micOk) &&
        (!recordingRequired || !!recordingMime()),
    );
  }, [busy, cameraOk, micOk, recordingRequired, audioRequired, onReady]);
  async function checkCamera() {
    let media: MediaStream | undefined;
    setCameraOk(false);
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error(
          "Camera access needs HTTPS or localhost and a supported browser.",
        );
      stream.current?.getTracks().forEach((t) => t.stop());
      media = await navigator.mediaDevices.getUserMedia({
        video: CAMERA_CONSTRAINTS,
      });
      if (!alive.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      media.getVideoTracks().forEach((track) =>
        track.addEventListener("ended", () => {
          if (alive.current && stream.current === media) {
            setCameraOk(false);
            setCamera("Camera disconnected — check it again before starting.");
          }
        }),
      );
      if (video.current) {
        video.current.srcObject = media;
        await video.current.play();
      }
      setCameraOk(true);
      setCamera("Camera ready — local preview only");
    } catch (error) {
      media?.getTracks().forEach((track) => track.stop());
      if (alive.current) {
        setCameraOk(false);
        setCamera((error as Error).message);
      }
    }
  }
  async function checkMic() {
    let media: MediaStream | undefined;
    let context: AudioContext | undefined;
    setMicOk(false);
    try {
      microphone.current?.getTracks().forEach((t) => t.stop());
      if (audio.current?.state !== "closed") await audio.current?.close();
      media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      microphone.current = media;
      context = new AudioContext();
      audio.current = context;
      await context.resume();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(media).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      let max = 0;
      const end = performance.now() + 3000;
      setMic("Listening locally — speak normally…");
      while (alive.current && performance.now() < end) {
        if (
          media.getAudioTracks().every((track) => track.readyState !== "live")
        )
          throw new Error(
            "Microphone disconnected — check it again before starting.",
          );
        analyser.getByteTimeDomainData(samples);
        const rms = Math.sqrt(
          samples.reduce((sum, x) => sum + ((x - 128) / 128) ** 2, 0) /
            samples.length,
        );
        max = Math.max(max, rms);
        setLevel(Math.min(100, rms * 600));
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (alive.current) {
        setMicOk(max > 0.008);
        setMic(
          max > 0.008
            ? "Microphone ready — sound detected"
            : "Microphone allowed — no sound detected; check your input",
        );
      }
    } catch (error) {
      if (alive.current) {
        setMicOk(false);
        setMic((error as Error).message);
      }
    } finally {
      media?.getTracks().forEach((track) => track.stop());
      if (context && context.state !== "closed")
        await context.close().catch(() => {});
      if (microphone.current === media) microphone.current = null;
      if (audio.current === context) audio.current = null;
    }
  }
  async function runChecks(actions: (() => Promise<void>)[]) {
    if (checking.current) return;
    checking.current = true;
    setBusy(true);
    try {
      // Avoid competing device prompts and camera interruption on mobile.
      for (const action of actions) {
        if (!alive.current) break;
        await action();
      }
    } finally {
      checking.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function checkNetwork() {
    try {
      if (DEMO) {
        setNetwork(
          navigator.onLine
            ? "Browser online — live server test requires a connected account"
            : "Offline",
        );
        return;
      }
      let latency = 0;
      for (let i = 0; i < 3; i++) {
        const at = performance.now();
        const res = await fetch("/api/compatibility", {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error("Could not reach the Invigilo server.");
        await res.arrayBuffer();
        latency += performance.now() - at;
      }
      const at = performance.now();
      const res = await fetch("/api/compatibility?download=true", {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error("Connection download check failed.");
      const bytes = await res.arrayBuffer();
      const seconds = Math.max(0.001, (performance.now() - at) / 1000);
      setNetwork(
        `Server reachable · ${Math.round(latency / 3)} ms · about ${((bytes.byteLength * 8) / seconds / 1e6).toFixed(1)} Mbps download`,
      );
    } catch (error) {
      setNetwork((error as Error).message);
    }
  }
  function checkBrowser() {
    const issues = [];
    if (!window.isSecureContext) issues.push("HTTPS required");
    if (!navigator.mediaDevices?.getUserMedia)
      issues.push("camera API missing");
    if (!recordingMime()) issues.push("supported recording unavailable");
    if (
      typeof Worker === "undefined" ||
      typeof WebAssembly === "undefined" ||
      typeof createImageBitmap === "undefined"
    )
      issues.push("visual-check support limited");
    setBrowser(
      issues.length
        ? issues.join(" · ")
        : "Compatible with camera, video recording and local visual checks",
    );
  }
  return (
    <section className="device-checks panel">
      <div className="panel-title">
        <ShieldCheck />
        <div>
          <h2>Device & compatibility check</h2>
          <p>
            Run these checks any time. Nothing here is recorded or uploaded.
          </p>
        </div>
      </div>
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        className="device-preview"
        aria-label="Device test camera preview"
      />
      <div className="device-test-grid">
        <div>
          <Camera size={18} />
          <b>Camera</b>
          <p role="status">{camera}</p>
          <button
            className="button secondary small"
            type="button"
            disabled={busy}
            onClick={() => void runChecks([checkCamera])}
          >
            Check camera
          </button>
        </div>
        <div>
          <Mic size={18} />
          <b>Microphone</b>
          <p role="status">{mic}</p>
          <progress
            aria-label="Microphone input level"
            max={100}
            value={level}
          />
          <button
            className="button secondary small"
            type="button"
            disabled={busy}
            onClick={() => void runChecks([checkMic])}
          >
            Check microphone
          </button>
        </div>
        <div>
          <Wifi size={18} />
          <b>Connection</b>
          <p role="status">{network}</p>
          <button
            className="button secondary small"
            type="button"
            disabled={busy}
            onClick={() => void runChecks([checkNetwork])}
          >
            Check connection
          </button>
        </div>
        <div>
          <ShieldCheck size={18} />
          <b>Browser</b>
          <p role="status">{browser}</p>
          <button
            className="button secondary small"
            type="button"
            onClick={checkBrowser}
          >
            Check compatibility
          </button>
        </div>
      </div>
      <div className="button-row">
        <button
          className="button primary"
          type="button"
          disabled={busy}
          onClick={() => {
            checkBrowser();
            void runChecks([checkMic, checkCamera, checkNetwork]);
          }}
        >
          {busy ? "Checking…" : "Run all checks"}
        </button>
        <button
          className="button secondary"
          type="button"
          disabled={busy}
          onClick={() => {
            stream.current?.getTracks().forEach((t) => t.stop());
            if (video.current) video.current.srcObject = null;
            setCameraOk(false);
            setCamera("Camera stopped");
          }}
        >
          Stop preview
        </button>
      </div>
      <p className="field-help">
        Allow permissions only on a device you trust. Network numbers estimate
        the connection to Invigilo, not your full internet upload capacity. A
        monitored exam needs a working camera and microphone input. The
        microphone test stops after checking; audio is saved only if your
        teacher enables it. Saved recording also needs supported video
        recording.
      </p>
    </section>
  );
}
