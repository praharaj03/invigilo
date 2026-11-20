<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Invigilo maintenance rules

- Update `README.md` in the same change whenever behavior, code structure, API contracts, configuration, dependencies, operations, or verification changes. Explain the final behavior, affected files, required setup, and material limits. Update its change log with the actual change and checks performed; do not claim checks that were not run.
- Track requested work in `task.md`, marking items complete only after implementation and verification.
- Keep browser components in `src/components`, shared contracts and pure logic in `src/lib`, and authenticated persistence/API implementations in `src/server`. Server modules must import `server-only`.
- Read the installed Next.js documentation before changing its framework conventions. Keep feature changes scoped and preserve custom Clerk UI, teacher ownership checks, student answer-key redaction, revision ordering, and server-enforced deadlines.
- New list endpoints must use validated bounded pagination and deterministic ordering. Do not send answer bodies in list responses. Fetch an individual attempt only when it is opened for review.
- Reuse one MongoDB client per process. The pool is per instance, never a global deployment-wide connection limit. Avoid unbounded `Promise.all` over user-owned records.
- Never commit credentials or seed demo/test records into the live database. Automated live tests must use reserved, tagged accounts and remove only their own records and uploads.
- Run relevant unit tests, TypeScript, and the production build for backend changes. Run the live workflow for changes to authentication, persistence, grading, or API response contracts. Record evidence and untested limits in `README.md`.
- Do not add infrastructure, paid resources, or deployment changes solely to satisfy a hypothetical future load. Document measurable triggers for adding them.
