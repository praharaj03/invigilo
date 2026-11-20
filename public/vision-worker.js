/* Classic worker: MediaPipe's WASM loader uses importScripts(). */
let face;
let phone;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      importScripts("/vendor/mediapipe/vision_bundle.js");
      const { FilesetResolver, FaceDetector, ObjectDetector } = self.Vision;
      const files = await FilesetResolver.forVisionTasks(data.wasm);
      if (data.face)
        face = await FaceDetector.createFromOptions(files, {
          baseOptions: { modelAssetPath: data.faceModel, delegate: "CPU" },
          runningMode: "IMAGE",
          minDetectionConfidence: 0.6,
        });
      if (data.phone)
        phone = await ObjectDetector.createFromOptions(files, {
          baseOptions: { modelAssetPath: data.phoneModel, delegate: "CPU" },
          runningMode: "IMAGE",
          scoreThreshold: 0.65,
          maxResults: 4,
          categoryAllowlist: ["cell phone"],
        });
      self.postMessage({ type: "ready" });
    } else if (data.type === "frame") {
      const frame = data.frame;
      try {
        const faces = face?.detect(frame).detections;
        const detections = phone?.detect(frame).detections || [];
        self.postMessage({
          type: "result",
          faceCount: faces?.length,
          phoneScore: Math.max(
            0,
            ...detections.flatMap((d) =>
              d.categories
                .filter((c) => c.categoryName === "cell phone")
                .map((c) => c.score),
            ),
          ),
        });
      } finally {
        frame.close();
      }
    }
  } catch (error) {
    console.warn(
      "Local visual checks could not run:",
      error instanceof Error ? error.message : "unknown error",
    );
    self.postMessage({
      type: "error",
      message:
        "Visual checks are unavailable. Camera preview can still be used.",
    });
  }
};
