import { cpSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(
  new URL("../node_modules/@mediapipe/tasks-vision/", import.meta.url),
);
const target = fileURLToPath(
  new URL("../public/vendor/mediapipe/", import.meta.url),
);
mkdirSync(target, { recursive: true });
copyFileSync(root + "/vision_bundle.js", target + "/vision_bundle.js");
cpSync(root + "/wasm", target + "/wasm", { recursive: true });
writeFileSync(
  target + "/NOTICE.txt",
  "MediaPipe Tasks Vision by Google. Upstream package license: Apache-2.0.\nhttps://github.com/google-ai-edge/mediapipe\nCopied from the pinned @mediapipe/tasks-vision dependency during install/build.\n",
);
console.log("Copied pinned MediaPipe worker runtime and WASM assets.");
