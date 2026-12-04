# Invigilo implementation tasks

## Student pre-exam readiness

- [x] Require working camera and microphone checks for monitored exams, with recording only under the teacher's saved-recording policy.
- [x] Add actual fullscreen readiness, single-display checks and an explicit background-app checklist before starting the timer.
- [x] Verify permission failures, display changes, unsupported browsers and the existing live exam/recording flow; document behavior and limits in README.md. Passed 125 units, TypeScript, production build, the isolated production exam/media/UI workflow, README maintenance, formatting and whitespace checks. Tagged accounts, records, uploads and the temporary database were removed.
- [x] Commit and push the verified pre-exam checks to `origin/main` as `2b2b3ac`; Verify Invigilo run `47307305187` passed README maintenance, installation, TypeScript, 125 unit tests and production build. Vercel's automatic deployment check also reported success; deployed runtime behavior was not tested.

## Original implementation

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
- [x] Push the verified media changes and inspect GitHub CI: published with `882a6b2`; Verify Invigilo run `45633855549` succeeded.

Implementation commit `38755ec` passed all local/live checks. The user explicitly authorized pushing all changes on 25 November 2026; publication and CI verification are tracked below.

## Stripe test-mode setup and integration

- [x] Install Stripe CLI 1.55.14 and run `stripe agent setup`; its Codex plugin path was incompatible with installed Codex 0.98.0, so install four official Stripe skills through the supported manual installer.
- [x] Call the actual `stripe_implementation_planner` MCP tool and obtain accepted guide `iguide_61VnIW16mVhZcE2ZM41IHjFjGJ5x4`, refined to the user's final scope: only teachers pay for saved video recording; students and core exam features stay free. Connect payouts are unnecessary.
- [x] Configure the supplied test credentials only in ignored local configuration; create the delegated $19/month and $190/year test catalog and portal while preserving existing service credentials.
- [x] Implement and verify teacher-only video recording subscriptions, invoice history, canonical webhook reconciliation, reusable Checkout and Tax readiness; document setup, account requirements and limits in README.md.
- [x] Verify 83 units, TypeScript, production build, README/format/whitespace checks, zero production dependency vulnerabilities, real signed Stripe test billing and the complete sequential exam/media workflow. Clean tagged test resources and preserve normal data.

## Copyleaks and media environment setup

- [x] Set explicit AI-review, recording-quota and MediaPipe asset defaults while preserving all existing credentials.
- [x] Verify local WASM assets, HTTP 200/CORS for both model URLs, configuration validation, 83 unit tests, TypeScript, production build and README maintenance.
- [x] Document Copyleaks API-account email/key setup and the remaining credential-dependent verification.
- [x] Save the supplied Copyleaks API-account email/key only in ignored local configuration; verify HTTP 200 authentication and an AI Text Detection wallet balance of 5 credits without logging secrets or submitting scans.
- [x] Explain that the URL/plagiarism tutorial rejects private/internal webhook addresses; the current synchronous AI text integration requires no callback endpoint.

## Paid API credit reserve

- [x] Enforce a minimum reserve of 1 credit before paid Copyleaks text scans, accounting for answer size and concurrent app instances.
- [x] Keep cached reviews, local code comparisons, subscriptions and core exam access unaffected; pause paid review on unknown balances or unresolved requests.
- [x] Configure the reserve locally, document provider coverage and limits, and verify live credit availability without spending credits.
- [x] Run reserve/concurrency unit tests, TypeScript, production build and isolated live review/exam checks with mocked provider calls.

## Publish all verified changes

- [x] Review the current branch, remote history and pending files; scan pending commits and changes for configured credentials and credential-shaped secrets. Keep ignored local credentials and verification artifacts out of Git.
- [x] Commit and push all media, Stripe, configuration and credit-reserve changes to `origin/main`: implementation `882a6b2`, including earlier media commits `38755ec` and `3adb4b1`.
- [x] Inspect GitHub CI for the published changes and record the result in README.md: Verify Invigilo run `45633855549` passed installation, README maintenance, TypeScript, unit tests and production build. The repository's automatic Vercel check also reported success; deployed runtime flows were not tested.

## Custom billing UI and loader

- [x] Add an accessible branded loader for route transitions and existing data-loading states, with reduced-motion support.
- [x] Replace hosted Stripe Checkout and portal redirects with Invigilo checkout, payment-detail updates and subscription controls using styled secure Elements.
- [x] Preserve customer ownership, idempotency, signed-webhook entitlements, tax readiness, free exam access and the paid API credit reserve.
- [x] Preserve the requested final 15-character sign-up/reset minimum; restore the original form and verify Clerk's uncached policy still enforces 15 with compromised-password protection enabled.
- [x] Document setup and limits; verify 120 unit tests, TypeScript, production build, custom checkout/management, responsive secure fields, loader states and the complete isolated exam/media/browser regression. Production dependency audit: zero vulnerabilities. Clean tagged test resources; retain documented Stripe test history only.
- [x] Commit and push the verified changes as `393ce92`; Verify Invigilo run `45646672118` passed README maintenance, installation, TypeScript, unit tests and production build. Vercel's automatic deployment status also reported success.

## Deployment prerequisite

Clerk, MongoDB, and private Blob credentials are configured in ignored .env.local; the complete local live flow including uploads has been verified. The private invigilo-uploads store (bom1) is linked to the Development environment of the Vercel project invigilo. The existing MongoDB database name is preserved. Native MongoDB connections require a Node.js host such as Vercel; Sites' Cloudflare Worker runtime cannot host this backend. The authorized Git push triggered the repository's existing Vercel integration, which reported success. Deployed runtime flows and environment parity have not been verified.

## Verification evidence

- Credit reserve: 104 unit tests, 17 isolated real-MongoDB reserve/review checks with simulated provider HTTP, TypeScript, production build, README/format/whitespace checks and the complete production exam/media/desktop/mobile workflow passed. The first browser run had an initial MongoDB selection timeout; its cleanup succeeded and the full retry passed with unchanged timeout settings. Temporary databases, tagged accounts and uploads were removed. The application's unique wallet index was installed additively without adding records. Copyleaks still reported 5 credits after checks; no paid scans or real reconciliation were run. Guard coverage is limited to this app's Copyleaks AI wallet; other services' bills and external spending are outside this cap.
- Stripe update: 83 unit tests, TypeScript, production build, README/format/whitespace checks, zero dependency vulnerabilities, real signed webhook/test payment/cancellation/refund workflow and the full sequential exam/media regression passed. No real charges; Tax remains unconfigured/off. Final inventory preserved one existing profile/Clerk user, with no reserved test users or app exam/attempt/upload/recording/subscription/review records and zero Blob objects. Stripe retains finalized test transaction history; no active test subscriptions/customers remain from these runs. Live-mode charging, Tax collection, real fraud/dispute events and test-clock renewals remain untested.
- Media update: TypeScript, 51 unit tests, production build, README/format/whitespace checks, zero production dependency vulnerabilities and two complete isolated live runs passed. Final run verified actual decoded teacher playback and microphone recovery after an injected setup failure.
- Earlier media cleanup inventory: one existing app profile/Clerk user preserved, zero reserved test users, no exams/attempts/files/recordings/subscriptions/reviews/usage records, and zero Blob objects. Stripe was unconfigured then and is now test-configured; Copyleaks and physical camera/phone accuracy remain untested.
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
