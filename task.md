# Invigilo implementation tasks

- [x] Inspect workspace and select Next.js, Clerk, MongoDB, private Vercel Blob.
- [x] Build responsive landing page and tutorial/help center.
- [x] Build authenticated teacher/student onboarding and dashboards.
- [x] Build exam setup, question tools, images, scheduling, editing, and sharing.
- [x] Build student join, readiness checks, timed exam, autosave, and submission.
- [x] Add browser proctoring, violation logs, offline termination, and server deadlines.
- [x] Add MCQ automatic grading, manual grading, remarks, and results visibility.
- [x] Add mandatory site feedback for every exam.
- [x] Implement authenticated private Blob uploads and MongoDB persistence.
- [x] Add isolated browser demo mode without production auth bypasses.
- [x] Document environment variables, setup, deployment, and security limits.
- [x] Run type checks, unit tests, and desktop/mobile browser checks.
- [x] Verify live Clerk + MongoDB create/take/grade/release flow; remove temporary test records.
- [x] Verify browser F12 violation threshold and offline termination/reconnection.
- [x] Fix custom sign-up error reporting; match Clerk's 15-character password minimum.
- [x] Rename interface, metadata, guide, package, and documentation to Invigilo.
- [x] Pin tested dependency versions and resolve production dependency audit findings (zero vulnerabilities).
- [x] Run final production build after branding/auth updates.
- [x] Verify real private Blob question images, student attachments, teacher downloads, and access restrictions.
- [x] Create a dedicated private invigilo-uploads Blob store in Mumbai (bom1).
- [x] Refresh the expired Vercel CLI session, connect the store to Invigilo's Development environment, and save its token in ignored .env.local.
- [x] Replace Clerk's automatic stock security modal with Invigilo's own verification screen while retaining challenge proof checks.
- [x] Check custom verification on desktop/mobile, including script-load failure and retry without disabling protection.
- [x] Create a private GitHub repository and push the main branch.

Repository: https://github.com/praharaj03/invigilo (private, main branch).

## Data reset and optimization

- [x] Audit the configured Invigilo database, Clerk development users, and private uploads store.
- [x] Clear all four app collections while retaining indexes: removed two profiles and one exam. Clerk and Blob were already empty.
- [x] Clear stale browser demo storage when the live app opens; keep demo modules out of the initial live bundle.
- [x] Replace dashboard per-exam response downloads with one summary endpoint containing counts and exam metadata.
- [x] Batch question image validation and student result exam lookups; add indexes for workspace, submissions, and private image access.
- [x] Recover MongoDB connection/index initialization after transient failures; reuse the date formatter and extract shared editor defaults/share dialog.
- [x] Verify summary permissions, grading counts, expired attempts, desktop/mobile UI, and the complete live exam flow.
- [x] Pass TypeScript, unit tests, and production build; verify the final database, users, and Blob are empty after tests.
- [x] Push the optimized code to GitHub (implementation commit 6b85342).

## Scalability and maintenance foundation

- [x] Separate HTTP handling, persistence helpers, and feature API modules without changing exam security rules.
- [x] Add cursor pagination and lightweight attempt lists, with matching dashboard/review navigation and complete CSV export.
- [x] Configure bounded MongoDB pools, isolate index management, and add safe request diagnostics.
- [x] Add CI and enforce README updates for future repository changes.
- [x] Document architecture, data model, API contracts, configuration, scaling assumptions, operations, and extension procedures in README.md.
- [x] Verify the complete production flow, pagination behavior, and clean test-data removal using an isolated temporary database.
- [x] Push the finished scalability changes and inspect the GitHub CI result: implementation 550fe21, Verify Invigilo run 44744995743 succeeded.

## Exam workspace, device checks and Pro recording

- [x] Simplify answer/review controls, persist review markers, require explicit question marks, and move scheduling to the last editor step.
- [x] Add reusable student camera/microphone/network/compatibility checks and explicit media consent.
- [x] Add honest camera preview/recording states, local face/multiple-face/phone review signals, and private Blob session clips with teacher playback.
- [x] Add server-enforced Stripe Pro entitlement, checkout/portal and verified webhooks with new credentials left empty.
- [x] Add teacher text-AI review and code-integrity review with documented limits; retain focus/tab evidence without claiming external-app identification.
- [x] Document new variables and exact setup steps in README.md; preserve existing local credentials.
- [x] Run unit, build, browser/live permission and recording checks; clean only tagged test data and verify decoded teacher video playback and microphone recovery.
- [ ] Push the verified media changes and inspect GitHub CI.

Implementation commit `38755ec` passed all local/live checks. Automatic approval review rejected the direct `main` push because explicit publication authorization is required in the current conversation. No changes were pushed; GitHub CI remains pending.

## Deployment prerequisite

Clerk, MongoDB, and private Blob credentials are configured in ignored .env.local; the complete live flow including uploads has been verified. The private invigilo-uploads store (bom1) is linked to the Development environment of the Vercel project invigilo. The existing MongoDB database name is preserved. Native MongoDB connections require a Node.js host such as Vercel; Sites' Cloudflare Worker runtime cannot host this backend. No external deployment has been created.

## Verification evidence

- Media update: TypeScript, 51 unit tests, production build, README/format/whitespace checks, zero production dependency vulnerabilities and two complete isolated live runs passed. Final run verified actual decoded teacher playback and microphone recovery after an injected setup failure.
- Media cleanup inventory: one existing app profile/Clerk user preserved, zero reserved test users, no exams/attempts/files/recordings/subscriptions/reviews/usage records, and zero Blob objects. New provider/media variables remain empty; real Stripe/Copyleaks lifecycle and physical camera/phone accuracy remain untested.
- TypeScript: passed.
- Unit tests: 36 passed across grading, server timing, answer validation/redaction, browser demo summaries, Clerk error handling, cursor boundaries/timestamp ties, literal search, and CSV encoding.
- Production dependency audit: zero vulnerabilities.
- Desktop/mobile browser checks: no page errors or horizontal page overflow; custom authentication has no stock Clerk UI.
- Live workflow: custom sign-up and email verification → teacher/student onboarding → exam authoring → MongoDB persistence → publishing → student join → timed MCQ/written responses → submission → mandatory feedback → teacher grading → result release → mobile student results.
- Security browser checks: F12 at the configured warning threshold terminates the attempt; losing connectivity ends the local attempt and persists termination on reconnection.
- Sign-up validation in Chrome without test bypass: displays Clerk's exact minimum-length and compromised-password errors.
- Private uploads: real teacher question image and student TXT response; authorized rendering/download; unrelated student receives 404 and signed-out access receives 401. Uploaded test files and records removed.
- Custom security challenge: Invigilo's own inline verification card, no stock Clerk modal or UI bundle, retry after a blocked challenge script, no page errors or mobile overflow.
- Optimized production workflow: dashboard requests only /api/exams/summary; correct submitted/review counts before and after grading; summary excludes question bodies/student responses; student access denied. Expired deadlines submit, lost heartbeats terminate, and healthy active attempts remain active.
- Live browser: old demo localStorage removed, zero loaded demo scripts, no page errors. Final service inventory after test cleanup: profiles 0, exams 0, attempts 0, files 0, Clerk users 0, Blob objects 0.
- Scalability verification: complete production exam flow plus 25 timestamp-tied exam fixtures, teacher owner isolation, paginated student/submission lists, a complete 29-row CSV export, 400/413 validation, request IDs, and mobile page navigation. Temporary database, tagged accounts, records and uploads removed; normal application database preserved.
