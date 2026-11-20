export function visionSettings() {
  return {
    wasm:
      process.env.NEXT_PUBLIC_MEDIAPIPE_WASM_URL?.trim() ||
      "/vendor/mediapipe/wasm",
    faceModel:
      process.env.NEXT_PUBLIC_FACE_MODEL_URL?.trim() ||
      "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
    phoneModel:
      process.env.NEXT_PUBLIC_PHONE_MODEL_URL?.trim() ||
      "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite",
  };
}
export function startVisualChecks(
  video: HTMLVideoElement,
  face: boolean,
  phone: boolean,
  onResult: (result: { faceCount?: number; phoneScore: number }) => void,
  onStatus: (status: string) => void,
) {
  if (!face && !phone) {
    onStatus("Visual checks off");
    return () => {};
  }
  if (
    typeof Worker === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    onStatus("Visual checks unavailable in this browser");
    return () => {};
  }
  let stopped = false;
  let busy = false;
  let ready = false;
  onStatus("Loading visual checks…");
  const worker = new Worker("/vision-worker.js");
  const timeout = setTimeout(() => {
    if (!ready) onStatus("Visual checks unavailable — model loading timed out");
  }, 30000);
  worker.onmessage = ({ data }) => {
    if (data.type === "ready") {
      ready = true;
      clearTimeout(timeout);
      onStatus("Visual checks active");
    }
    if (data.type === "result") {
      busy = false;
      onResult(data);
    }
    if (data.type === "error") {
      busy = false;
      onStatus(data.message);
    }
  };
  worker.onerror = () => {
    busy = false;
    onStatus("Visual checks unavailable — retry camera setup");
  };
  worker.postMessage({ type: "init", face, phone, ...visionSettings() });
  const timer = setInterval(async () => {
    if (stopped || busy || !ready || video.readyState < 2) return;
    busy = true;
    try {
      const frame = await createImageBitmap(video);
      if (stopped) {
        frame.close();
        return;
      }
      worker.postMessage({ type: "frame", frame }, [frame]);
    } catch {
      busy = false;
      onStatus("Visual checks could not read the camera");
    }
  }, 4000);
  return () => {
    stopped = true;
    clearTimeout(timeout);
    clearInterval(timer);
    worker.terminate();
  };
}
