import { execFileSync } from "node:child_process";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const base = process.env.DOCS_BASE_SHA || process.argv[2];
let files;
if (base) {
  if (!/^[a-f0-9]{40}$/i.test(base))
    throw new Error("Expected a full base commit SHA.");
  const target = /^0+$/.test(base)
    ? "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
    : base;
  files = git("diff", "--name-only", target, "HEAD", "--").split("\n");
} else {
  files = [
    ...git("diff", "--name-only", "HEAD", "--").split("\n"),
    ...git("ls-files", "--others", "--exclude-standard").split("\n"),
  ];
}
const meaningful = files.filter((file) =>
  /^(src\/|public\/|scripts\/|tests\/|\.github\/|AGENTS\.md$|\.env\.example$|package(?:-lock)?\.json$|(?:next|vitest)\.config\.ts$|tsconfig\.json$)/.test(
    file,
  ),
);
if (meaningful.length && !files.includes("README.md")) {
  console.error(
    "README.md must be updated with code, API, configuration, architecture, or verification changes.",
  );
  process.exitCode = 1;
} else console.log("README update check passed.");
