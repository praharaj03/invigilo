// Real isolated MongoDB concurrency and handler checks, simulated Copyleaks
// HTTP only. This runner never authenticates to or spends provider credits.
import nextEnv from "@next/env";
import { spawn } from "node:child_process";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.MONGODB_URI) throw new Error("Configure MongoDB first.");
const child = spawn(
  process.execPath,
  [
    "node_modules/vitest/vitest.mjs",
    "run",
    "tests/unit/provider-credits.test.ts",
  ],
  {
    env: { ...process.env, TEST_LIVE_CREDITS: "true" },
    stdio: "inherit",
    windowsHide: true,
  },
);
child.on("error", () => {
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
