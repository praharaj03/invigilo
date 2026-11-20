# Invigilo

A responsive exam platform built with **Next.js 16 App Router**, React 19, TypeScript, **custom Clerk authentication**, MongoDB, and **private Vercel Blob** storage.

This README is the maintenance contract for Invigilo. Every change to behavior, APIs, configuration, architecture, dependencies, or checks must update this file in the same change. `AGENTS.md` repeats this rule for coding agents; CI checks that a README update accompanies relevant files. The check verifies that documentation changed, while reviewers must verify its accuracy.

Start with [local setup](#run-locally), [configuration](#environment-variables), [architecture](#architecture-and-code-ownership), [data](#data-model-and-state-transitions), [API contracts](#api-contracts), [scaling](#scaling-and-capacity-planning), or [maintenance](#maintenance-and-change-procedure).

## Run locally

Requires Node.js 22.18+; CI uses Node.js 24. The index setup script uses Node's built-in TypeScript type stripping to share the application's index definitions.

```powershell
npm install
# For a new checkout only; do not overwrite an existing .env.local:
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000. The current workspace's ignored `.env.local` contains the development Clerk, MongoDB, and private Blob configuration. It is in live mode, and uploads are connected.

## Environment variables

| Variable                                          | Required    | Description                                                                                                 |
| ------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`               | Live mode   | Publishable key from your Clerk application.                                                                |
| `CLERK_SECRET_KEY`                                | Live mode   | Secret key from the **same** Clerk application. Server only.                                                |
| `MONGODB_URI`                                     | Live mode   | MongoDB Atlas connection string. Server only.                                                               |
| `MONGODB_DB`                                      | Optional    | Application database name; defaults to `invigilo`.                                                          |
| `MONGODB_MAX_POOL_SIZE`                           | Optional    | Connections per server instance, default `10`, accepted range `1–100`.                                      |
| `MONGODB_WAIT_QUEUE_TIMEOUT_MS`                   | Optional    | Maximum pool checkout wait; default `5000`, accepted range `100–60000` ms.                                  |
| `MONGODB_MAX_IDLE_TIME_MS`                        | Optional    | Close idle pool connections after this interval; default `60000`, range `1000–600000` ms.                   |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS`             | Optional    | Initial server selection timeout; default `8000`, range `100–60000` ms.                                     |
| `MONGODB_AUTO_INDEXES`                            | Optional    | Default enabled; set `false` in production after running `npm run db:indexes`.                              |
| `LOG_API_REQUESTS`                                | Optional    | Set `true` to log every API request. Errors and requests slower than two seconds always log safe metadata.  |
| `BLOB_READ_WRITE_TOKEN`                           | Uploads     | Token for a **private** Vercel Blob store. Server only.                                                     |
| `NEXT_PUBLIC_APP_URL`                             | Recommended | Canonical URL, e.g. `http://localhost:3000` locally or your HTTPS production domain.                        |
| `NEXT_PUBLIC_DEMO_MODE`                           | Explicit    | `false` for live accounts/database, `true` for browser-only sample data. Never use the demo for real exams. |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`                   | Recommended | `/sign-in`                                                                                                  |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`                   | Recommended | `/sign-up`                                                                                                  |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Recommended | `/workspace`                                                                                                |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Recommended | `/workspace`                                                                                                |

Basic exams do not require SMTP or a billing webhook. Optional Pro purchases require Stripe's secret key, recurring price and webhook signing secret; optional AI text review needs a Copyleaks account. The new variables below are intentionally empty in `.env.example` and the local `.env.local`; existing Clerk, MongoDB and Blob values were preserved. Never put secrets in `NEXT_PUBLIC_` variables. Restart after environment changes, and rebuild for public/model URL changes.

| New variable                      | Purpose and empty-value behavior                                                                                                         | Where to get it                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `STRIPE_SECRET_KEY`               | Server-only Stripe API key. Empty disables checkout/portal/webhook processing.                                                           | Stripe Dashboard → Developers/Workbench → API keys. Use a test secret key while developing.                                    |
| `STRIPE_WEBHOOK_SECRET`           | Verifies incoming subscription events. Empty keeps checkout disabled.                                                                    | Signing secret for the `/api/billing/webhook` endpoint, or `stripe listen` for local testing.                                  |
| `STRIPE_PRO_PRICE_ID`             | Server-controlled recurring Pro price. Empty grants no Pro entitlement.                                                                  | Create the recurring Pro price in Stripe's product catalog; copy its `price_...` ID. Choose your own currency/amount/interval. |
| `COPYLEAKS_EMAIL`                 | Server-only email for the Copyleaks API account.                                                                                         | Email of the account used in the Copyleaks API dashboard.                                                                      |
| `COPYLEAKS_API_KEY`               | Server-only AI text review key. Empty makes the review endpoint return setup-required, never a fake score.                               | Generate an API key in the Copyleaks API dashboard.                                                                            |
| `AI_REVIEW_DAILY_LIMIT`           | Optional text-provider attempts per teacher/UTC day; empty defaults to `25`, accepted `1–10000`. Cached results do not use another slot. | Choose a number based on your provider credit budget; this is not an external credential.                                      |
| `RECORDING_MAX_BYTES_PER_ATTEMPT` | Optional recording quota; empty defaults to `750000000` bytes. Minimum `3000000`.                                                        | Choose your own storage budget; no account key is needed.                                                                      |
| `NEXT_PUBLIC_MEDIAPIPE_WASM_URL`  | Optional base URL for MediaPipe WASM. Empty uses the self-hosted WASM copied from the pinned SDK during install/build.                   | Use the pinned SDK's `wasm` directory on your own HTTPS host, or leave empty for the default.                                  |
| `NEXT_PUBLIC_FACE_MODEL_URL`      | Optional face detector model URL. Empty uses Google's versioned BlazeFace short-range model.                                             | Download/self-host the model from the official MediaPipe face detector docs, or leave empty.                                   |
| `NEXT_PUBLIC_PHONE_MODEL_URL`     | Optional object detector model URL. Empty uses Google's versioned EfficientDet Lite0 int8 model and its `cell phone` category.           | Download/self-host the model from the official MediaPipe object detector docs, or leave empty.                                 |

The model URLs are public assets, not API keys. Face/phone checks require no paid AI credential. Hosted Stripe Checkout is opened from a server-created session, so this integration does **not** need a Stripe publishable key in the browser.

### Clerk setup

The app uses its **own** sign-in, sign-up, security challenge, code verification, password reset, account dropdown, and sign-out UI. No Clerk `<SignIn>`, `<SignUp>`, `<UserButton>`, stock verification modal, or stock account portal is used. UI prefetching is disabled; pending security challenges run inside Invigilo's verification card and submit their proof to Clerk before authentication continues.

The verification card uses the exported challenge runner from the pinned `@clerk/shared` version. It retains the challenge SDK's URL validation, expiry handling, cancellation, and proof submission. When upgrading Clerk packages, run the challenge check below as well as the live sign-up flow.

In your Clerk dashboard:

1. Enable email sign-up and email/password sign-in.
2. Require email verification using **email verification codes**.
3. Enable passwords. Set first/last name, phone, and username to optional; the custom form collects a display name saved to account metadata and then the MongoDB profile.
   The current instance requires at least **15 characters**. The form enforces this minimum and displays Clerk's exact field-level rejection for common, compromised, or invalid passwords.
4. Email-based Device Trust, authenticator codes, and backup codes are supported during sign-in. Phone-only MFA and custom organization/session tasks require additional custom screens.
5. Keep Clerk's bot protection enabled. Suspicious sign-ups use Invigilo's verification card to run the required challenge. A mount point is also retained for instances still using legacy CAPTCHA protection.
6. Set the correct domains and use production Clerk keys for production.

On first sign-in, users choose Teacher or Student. That role is stored server-side and cannot be changed through the profile endpoint. Teachers may self-register in this version. A school that requires approved teachers should add an invite/approval process before opening registration broadly.

### MongoDB setup

Use a MongoDB database user restricted to the application database. Set Atlas network access for your deployment's egress. The app creates unique indexes for profile IDs, exam IDs/codes, file IDs, attempt IDs, and `(examId, studentId)`. This enforces one attempt per student per exam. The driver caches its connection pool across requests.

### Private Blob setup

Create a **private** Vercel Blob store and add its `BLOB_READ_WRITE_TOKEN`. Question images support JPG, PNG, and WebP. File-response questions also support PDF and TXT. Files are limited to **3 MB**, keeping server uploads below the host's request size limit. File MIME types and signatures are checked, but malware scanning is not implemented.

This workspace is connected to the private `invigilo-uploads` store in Mumbai (`bom1`). Its Development connection belongs to the Vercel project `invigilo`. The token is stored only in ignored `.env.local`; local Vercel project metadata is in ignored `.vercel/project.json`. For a future deployment, connect the intended deployment environments separately and configure the other application variables on Vercel.

The database stores file metadata and references. Downloads pass through `/api/files/:id`; the server checks ownership or exam participation before streaming the private file. Blob URLs and the token are never returned to students. An uploaded image must belong to the teacher; a response attachment must belong to its exact student attempt and question.

## Included features

- Responsive landing page with teacher/student entry points, exam-code entry, and a help center with tutorials for every tool.
- Teacher/student authentication and persistent role onboarding.
- Teacher dashboard, search/status filters, exam codes and direct links.
- Exam title, subject, teacher name, instructions, duration, opening/closing window, and custom student detail fields.
- Eleven question formats: multiple choice, multiple select, true/false, short answer, long answer, numerical, fill in the blank, matching, ordering, file response, and code answer. Code answers are written for manual marking; untrusted code is not executed.
- Question image uploads, marks, private rubrics, option editing, duplicate/delete, and question reordering.
- Draft/published states; repeated editing before the saved opening time; locked questions and timing once that time arrives.
- Student readiness checks, required consent, fullscreen capability check, timed exam, question navigation, bookmarks, autosave, and confirmed submission.
- Server-validated MCQ-only grading. Multiple-select answers receive marks only for an exact match. All unkeyed MCQs and other formats require manual review.
- Teacher review with manual marks/overrides, remarks, integrity logs, feedback, and CSV export with spreadsheet formula escaping.
- Teacher-controlled release/hide of results. Marks and remarks are stripped from student API responses before release.
- Required overall experience and ease ratings after every completed/terminated exam; optional comments. Pending feedback is shown in the workspace and blocks starting another exam.
- Isolated browser-only sample workspace using `NEXT_PUBLIC_DEMO_MODE=true`. Live APIs reject access while demo mode is enabled.

The live teacher dashboard loads compact, paginated exam summaries instead of downloading questions and every student's answers to calculate counts. Submission totals are aggregated for the exams on the current page after reconciling expired attempts. Student result lookups and question image validation use batch queries. List responses omit answer bodies; marking opens one full attempt on demand. CSV export streams all students in the exam, independent of the visible page. Demo modules load only when demo mode is enabled; opening the live app removes its old browser demo cache.

## Proctoring behavior and limits

Teachers configure focus/tab monitoring, fullscreen, clipboard restrictions, question shuffling, and a 1–5 violation threshold. Common inspect, source, save, and print shortcuts are intercepted. Offline events and page exits end the exam. Heartbeats save every eight seconds; an absent heartbeat for **35 seconds** terminates an attempt when it is next accessed by either the student or teacher. There is no background scheduler; stored status is reconciled on access. Deadlines are enforced by the server and capped by the exam closing time.

Closing or reloading the exam page ends the attempt when the page-exit beacon arrives. If it does not arrive, heartbeat expiry is the fallback. Previously saved answers remain available to the teacher. Focus and connection observations can produce false positives and are not proof of cheating.

**A browser website cannot guarantee no cheating or disable every developer tool.** Users can suppress JavaScript events, use another device, take screenshots, or bypass client-side controls. Do not claim these controls provide a locked operating system. For high-stakes exams, add supervision or a managed lockdown client. iPhone/fullscreen support varies: an unsupported device is blocked when fullscreen is required. Teachers can disable this setting before the exam opens to support those devices.

Camera monitoring is an explicit exam policy. Preview mode processes video locally and sends review-event metadata; it saves no video. Pro recording mode saves short private video clips, with microphone audio only when the teacher enables it and the student consents. Face detection counts visible faces; it does not recognize identity or infer personal traits. Establish retention, access and deletion procedures before collecting real exam video. Model/AI signals are not proof of misconduct and do not automatically end attempts or change marks.

## Verification

```powershell
npm run typecheck
npm test
npm run build
node scripts/check-services.mjs
```

`check-services.mjs` checks MongoDB connectivity and the Clerk credential without printing credentials. To capture desktop/mobile UI screenshots with installed Edge, run the app, then:

```powershell
node scripts/browser-check.mjs
```

For the live end-to-end check (development Clerk keys only):

```powershell
npm run test:e2e
```

Build in live mode first (`NEXT_PUBLIC_DEMO_MODE=false` with development Clerk keys). The runner starts that production build on a free local port and overrides `MONGODB_DB` with a unique, 31-character `invigilo_verify_*` database for both server and tests, respecting Atlas database-name limits. It preserves the normal application database. Set `NEXT_TEST_DIST` consistently on build and verification if using an alternate build directory while the dev server runs.

This creates **reserved Clerk test email accounts** (no emails sent), tests custom sign-up/email verification and role onboarding, creates/publishes an exam, submits MCQ and essay answers, completes feedback, grades/releases results, and checks mobile views and pagination. It deletes only this run's exact reserved email addresses with a matching private or signup display marker, corresponding records and uploads, then removes the empty isolated database. The signup marker also permits cleanup if navigation fails before private tagging. An incomplete cleanup retains that database for inspection and fails the check. The runner also performs the desktop/mobile browser check. Screenshots are saved to ignored `artifacts/`. The lower-level `live-flow-check.mjs` refuses direct runs without the isolation settings supplied by the runner.

The workflow also checks summary permissions, grading counts, deadline/heartbeat reconciliation, identical-timestamp cursor pages, full CSV export, body limits and request IDs. `TEST_BASE_URL` is set by the runner; the standalone browser script can also use it to inspect another local server. Start local servers with `--hostname 0.0.0.0` when testing through `localhost`.

When Blob is configured, the same check also uploads a real question image and student response file, confirms authorized downloads and access denial, and removes only the uploaded test files afterward.

```powershell
node scripts/auth-challenge-check.mjs
```

This opens the custom sign-up flow in Chrome without a Clerk testing-token bypass. It temporarily blocks the challenge script to verify that Invigilo displays its own error/retry screen, fails closed, has no stock Clerk modal, and fits mobile screens. The script then removes that block and starts a retry. It uses a reserved test email and does not complete email verification or send real email.

## Deploy

Deploy this repository as a **Next.js application on Vercel or another Node.js host**. Set the environment variables above on the host, use production Clerk keys and your HTTPS app domain, and set `NEXT_PUBLIC_DEMO_MODE=false`. Build with `npm run build`, then run `npm start` on a conventional Node host. The native MongoDB driver requires Node networking, so this backend is not packaged for Sites' Cloudflare Worker runtime.

No deployment was created automatically. A Vercel project has been created to hold the Development Blob connection. Service configuration stays in the local ignored environment file; deployment environments and the remaining runtime variables must be configured before publishing.

## Architecture and code ownership

Invigilo is a modular Next.js application with stateless Node.js API instances. Clerk stores login identities, MongoDB stores application records, and private Blob stores file bytes. A request can reach any instance; the database enforces ownership, unique attempts, revision ordering, and finalization. Process memory holds reusable connections, never authoritative exam state.

```mermaid
flowchart LR
  Browser[Desktop or mobile browser] --> Next[Next.js pages and custom UI]
  Next --> Clerk[Clerk identity and sessions]
  Next --> API[HTTP boundary and feature handlers]
  API --> Rules[Validation, authorization and exam rules]
  Rules --> Mongo[(MongoDB application database)]
  API --> Blob[Private Vercel Blob]
```

| Location                                                         | Responsibility                                                                       | Extension rule                                                                                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/app`                                                        | Next.js routes, metadata, global styles and page entry points                        | Keep pages thin; read the installed Next.js docs before changing framework conventions.                                       |
| `src/app/api/[...path]/route.ts`                                 | Node runtime declaration and feature dispatch                                        | Register feature handlers here; keep business logic in server modules. All handlers still deploy as part of this Next.js app. |
| `src/components`                                                 | Responsive UI, custom authentication, editor, exam room, grading and pagination      | Use authenticated APIs; never trust a browser role or score as authority.                                                     |
| `src/server/api/accounts.ts`                                     | Session lookup and immutable role onboarding                                         | Read identity from Clerk, not a submitted user ID.                                                                            |
| `src/server/api/exams.ts`                                        | Teacher-owned authoring, list/search, result visibility, submissions and CSV         | Filter ownership before returning records or changing an exam.                                                                |
| `src/server/api/join.ts`                                         | Student join, consent, required fields and attempt creation                          | Preserve one attempt per exam/student and server-calculated deadlines.                                                        |
| `src/server/api/attempts.ts`                                     | Autosave, events, submit, feedback, grading and student results                      | Preserve client ownership, revision checks and result redaction.                                                              |
| `src/server/api/files.ts`                                        | Upload validation and authorized private downloads                                   | Keep byte/signature limits and attempt/question attachment binding.                                                           |
| `src/server/exam-repository.ts`                                  | Shared record lookup, image ownership, deadline reconciliation and summaries         | Use bounded pages or MongoDB cursors; avoid unbounded parallel work.                                                          |
| `src/server/http.ts`                                             | Origin checks, bounded JSON reads, error responses, request IDs and safe diagnostics | Never log request bodies, credentials, student identities or answers.                                                         |
| `src/server/lists.ts`, `src/lib/pagination.ts`                   | Ownership-scoped filters and validated cursor contracts                              | Sort by timestamp plus ID and retain the original filters on subsequent pages.                                                |
| `src/server/export.ts`, `src/lib/csv.ts`                         | Streaming complete CSV and spreadsheet-safe cell encoding                            | Close the database cursor on completion, cancellation or failure.                                                             |
| `src/lib/types.ts`, `validation.ts`                              | Shared data contracts and server-validated input schemas                             | Change schema, storage, UI, tests and this README together.                                                                   |
| `src/lib/exam-logic.ts`                                          | Pure timing, answer cleaning, MCQ grading and student redaction                      | Test rule changes without a database.                                                                                         |
| `src/lib/db.ts`, `database-indexes.ts`, `src/server/settings.ts` | Reusable connection pool, additive index definitions and server settings             | Provision indexes before disabling runtime creation.                                                                          |
| `src/lib/demo.ts`                                                | Optional browser-only sample workspace                                               | Keep it isolated and lazily loaded; do not seed live services.                                                                |
| `scripts`, `tests/unit`, `.github/workflows/ci.yml`              | Service checks, disposable live tests, unit coverage and CI                          | Keep test accounts tagged and clean up their records and files.                                                               |

Modules in `src/server` use `server-only` to prevent accidental imports into browser code. Shared logic in `src/lib` must remain safe for its intended callers; `auth.ts` and `db.ts` are explicitly server-only exceptions. MongoDB/Blob tokens never cross that boundary.

## Data model and state transitions

The application uses four core collections plus four optional media/billing/review collections. IDs are strings; Clerk user IDs identify people, while exam, question, attempt and file IDs use UUIDs. All stored timestamps are UTC ISO strings. Display formatting uses the viewer's browser timezone.

| Collection | Stored fields and relationships                                                                                                                                                                              | Constraints and indexes                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles` | `id` = Clerk user ID; `name`, verified `email`, `role` (`teacher` or `student`)                                                                                                                              | Unique `id`. Role is set once by onboarding. Clerk remains the identity authority.                                                             |
| `exams`    | `id`, teacher `ownerId`, title/subject/teacher name/instructions, duration, start/end, status, code, creation time, questions, required student fields, security policy, result visibility                   | Unique `id` and `code`; `(ownerId, createdAt, id)` for list pages; `questions.image` for private image access.                                 |
| `attempts` | `id`, `examId`, `studentId`, identity snapshot, requested details, answers, start/deadline/lastSeen, client ID, revision, status, submitted time/reason, violation log, marks/score/graded/remarks, feedback | Unique `id` and `(examId, studentId)`; `(studentId, startedAt, id)` and `(examId, startedAt, id)` for pages; `(examId, status)` for summaries. |
| `files`    | `id`, uploader `ownerId`, private Blob URL, MIME type, original name; student responses also have `attemptId` and `questionId`                                                                               | Unique `id`. Application references use `/api/files/:id`, not the private Blob URL.                                                            |

Question objects contain `id`, type, prompt, points, options, optional correct answers, optional image reference and private marking notes. Questions are embedded in an exam; the current limit is 100. Student fields are limited to eight. There are no school/organization collections or administrator roles yet; ownership is per teacher account.

- Exam state: a saved record is `draft` or `published`. Scheduled, Live and Completed are display states derived from status and server time. Publishing requires a future closing time. Questions and timing lock at the previously saved opening time, including drafts.
- Attempt state: `active` becomes `submitted` through explicit submission or a deadline, or `terminated` through policy/connection rules. Finalization uses a conditional update on active state and revision. Final states cannot resume through the student API.
- Answer saves: the server accepts only a higher revision from the owning client session. MCQ grading compares the stored answer key with validated answers. Only keyed single/multiple-choice questions auto-grade; all other types require a teacher.
- Marking: every question needs a valid mark before manual grading completes. Result release is separate from grading. Concurrent teacher grading currently uses the last successful write; add conflict/version checks before collaborative marking.
- Feedback: every submitted or terminated attempt requires ratings; unfinished feedback blocks the next exam. Records retain the identity/details provided at attempt creation.
- Deletion: there is no public delete/cascade endpoint or automatic retention job. Administrative cleanup must coordinate Clerk, profiles, exams, attempts, file metadata and Blob bytes. Back up real data before a production deletion. The reset performed on 20 November 2026 was explicitly requested; it is not startup behavior.

`scripts/ensure-indexes.mjs` shares the same additive definitions as runtime startup:

```powershell
npm run db:indexes
```

It creates missing indexes without dropping collections, modifying records or removing old indexes. Existing shorter list indexes may remain after upgrading; inspect query plans before removing redundant ones. Changes to unique keys require a separate reviewed migration that resolves duplicates first. MongoDB does not enforce foreign keys, so application authorization and coordinated maintenance remain necessary.

## API contracts

All application endpoints are same-origin and authenticated, except the separate Stripe webhook which authenticates its raw body using Stripe's signature. Teacher endpoints additionally require the teacher role and exam ownership. Student endpoints require the student role and/or ownership of the attempt. Unauthenticated requests fail with 401; an unselected role returns 409. JSON mutations enforce a 2,000,000-byte body limit while reading the stream. Uploads enforce a 3,500,000-byte multipart envelope limit before parsing and a separate 3 MB file limit, including requests without a Content-Length header.

| Method and path                          | Access                                           | Input and response                                                                                                              |
| ---------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/session`                       | Signed in                                        | `{ profile: Profile or null }`.                                                                                                 |
| `POST /api/profile`                      | Signed in                                        | `{ role }`; name/email come from verified Clerk identity; existing profile role is preserved.                                   |
| `GET /api/exams` or `/api/exams/summary` | Teacher                                          | Paginated `ExamSummary` objects; no question bodies or answer keys. These two paths have the same list contract.                |
| `POST /api/exams`                        | Teacher                                          | Validated complete exam definition; returns saved `Exam` with generated ID/code (201).                                          |
| `GET /api/exams/:id`                     | Owning teacher                                   | Complete exam for editing/review.                                                                                               |
| `PATCH /api/exams/:id`                   | Owning teacher                                   | Validated complete exam definition; allowed only before its saved opening time.                                                 |
| `PATCH /api/exams/:id/visibility`        | Owning teacher                                   | `{ published: boolean }`; returns updated exam.                                                                                 |
| `GET /api/exams/:id/submissions`         | Owning teacher                                   | Paginated `AttemptSummary` objects; omits answers, client ID and revision.                                                      |
| `GET /api/exams/:id/export`              | Owning teacher                                   | Downloads a CSV of all exam attempts, not only the visible/search page. It streams rows and reconciles expired attempts.        |
| `GET /api/join/:code`                    | Student                                          | Published exam overview, question count and total marks; no questions/keys.                                                     |
| `POST /api/join/:code/start`             | Student                                          | `{ clientId: UUID, consent: true, details }`; returns `{ attempt, exam }` with student-safe exam data.                          |
| `GET /api/attempts`                      | Student                                          | Paginated own `StudentResult` summaries; no answer bodies/client IDs/revisions; unreleased marks and remarks are hidden.        |
| `GET /api/attempts/:id`                  | Owning student or exam teacher                   | `{ attempt, exam }`; full responses for review, with student redaction where applicable.                                        |
| `PATCH /api/attempts/:id`                | Owning student/client                            | `{ clientId, revision, answers }`; saves answers and heartbeat; returns `{ attempt }`.                                          |
| `POST /api/attempts/:id/submit`          | Owning student/client                            | Same answer payload; saves/finalizes and returns `{ attempt }`.                                                                 |
| `POST /api/attempts/:id/events`          | Owning student/client                            | `{ clientId, type }`; supported focus/visibility/fullscreen/shortcut/clipboard/offline/page-exit events; returns `{ attempt }`. |
| `POST /api/attempts/:id/feedback`        | Owning student                                   | `{ rating: 1..5, ease: 1..5, comment }`; only after the attempt ends.                                                           |
| `PATCH /api/attempts/:id/grade`          | Exam teacher                                     | `{ marks: { questionId: number }, remarks }`; returns graded attempt.                                                           |
| `POST /api/files`                        | Onboarded user                                   | Multipart `file`; student responses also require `attemptId` and `questionId`; returns `{ url: /api/files/:id, name }` (201).   |
| `GET /api/files/:id`                     | Authorized uploader, participant or exam teacher | Private file stream; unauthorized access uses 404 to avoid exposing file existence.                                             |

Created exam/attempt responses contain application UUIDs; MongoDB's internal `_id` is not part of the API contract. Inserts pass copies to the driver so it cannot add storage metadata to returned objects.

List contract:

```text
GET /api/exams/summary?limit=24&q=algebra&status=Scheduled
GET /api/exams/summary?limit=24&q=algebra&status=Scheduled&cursor=<nextCursor>
```

```json
{
  "items": [],
  "total": 0,
  "nextCursor": null
}
```

- `limit` defaults to 24 and must be an integer from 1 to 100. Fetch the next page using the returned opaque `nextCursor`; null means the end. Do not decode or construct cursors in integrations.
- Sort order is descending creation/start time, then descending ID. The ID resolves timestamp ties. This uses indexed range predicates rather than increasing offsets. A cursor is a position, not an authorization token; ownership filters apply on every request.
- `total` counts all records matching that endpoint's owner/search/status filters, before the cursor. Results are not a transactional snapshot: newly created records appear after a refresh and totals can change during navigation.
- Exam lists accept `q` (title/subject/code) and `status` (`All exams`, `Draft`, `Scheduled`, `Live`, `Completed`). Submission lists accept `q` for student name/email. Search is literal, case-insensitive and at most 100 characters; the UI applies it on Search/Enter. Changing filters resets pagination. Student history currently has pagination without search.
- Dashboard submission/review statistics describe the exams on the current page; the exam total includes all matching pages. Grading's reviewed count describes the current page. CSV always exports the entire exam.
- This replaces the earlier bare-array list responses. Internal callers/tests were migrated together. Introduce versioned endpoints before supporting third-party API consumers; there is no public stable API version yet.

Every API response has `X-Request-Id`. Errors return `{ error, requestId }`; common statuses are 400 (invalid input), 401 (sign in), 403 (role/origin), 404 (missing/inaccessible record), 409 (state/session/revision conflict), 413 (body limit), 503 (missing configured service), and 500 (unexpected failure). Server details and secrets are not included in unexpected error bodies. Data responses use `no-store`; authenticated exam/answer data must not be cached across users. File/CSV responses are private streams.

## Scaling and capacity planning

This is a scalable foundation, not a measured concurrency guarantee. No production load test or maximum supported student count has been established. The current architecture can add stateless app instances, but MongoDB, Clerk, network latency and hosting limits still bound capacity.

| Concern                        | Implemented now                                                                                                       | Next step when measurements justify it                                                                                                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request state                  | MongoDB-authoritative attempts, unique student/exam constraint, revision-checked saves, reusable process-local pool   | Load-test races and reconnect behavior across multiple deployed instances before a large exam.                                                                                                    |
| Growing lists                  | Cursor pages, lightweight summaries, per-page batched exam lookups and bounded record parallelism                     | Keep summary counters/materialized views if large exam aggregation dominates latency.                                                                                                             |
| Large CSVs                     | Row streaming with a ten-record driver batch, no answer bodies in the listing/export cursor                           | Move very large exports to durable jobs writing a private Blob, with authorization on download.                                                                                                   |
| Deadline catch-up              | Student/teacher access reconciles deadlines; expired summary candidates are processed through a cursor, one at a time | Large numbers of disconnected students can still make reconciliation slow. Add a durable batched worker and idempotent finalization before requiring prompt global status updates.                |
| Search                         | Literal escaped regex, owner-scoped results and query validation                                                      | Regex search and exact total counts still scan matching indexes/documents. Adopt MongoDB Search/appropriate search indexes when measured query plans and latency require it.                      |
| Uploads                        | Private files, 3 MB limit, server validation and permission-checked streams                                           | Add authorized direct-to-Blob uploads, quotas and scanning if file volume/size exceeds the server-upload model.                                                                                   |
| Abuse/rate limits              | Authentication, ownership checks, finite payload/page limits                                                          | Distributed rate limiting and platform firewall rules are not configured. Add them before exposing high-volume public registration or after observing abuse; do not rely on per-process counters. |
| Multi-school tenancy           | Teacher ownership and fixed student/teacher roles                                                                     | Add organization IDs, approval policies, tenant-scoped queries/indexes and tenant isolation tests before offering shared school administration.                                                   |
| Notifications and integrations | Synchronous exam/marking flow                                                                                         | Use a durable queue/outbox and idempotency keys for retries, notifications or costly integrations.                                                                                                |

A student sends a save/heartbeat about every eight seconds. As a planning example, 1,000 concurrently active students imply about **125 save requests per second**, before joins, reads, uploads, policy events and retries. This is an estimate from the interval, not a tested capacity claim. Heartbeats currently include the current answers; measure payload sizes as well as request rate. Keep the 35-second timeout comfortably above observed end-to-end latency; do not casually reduce it to improve apparent strictness.

Each running app process has its own MongoDB pool. A rough connection budget starts with **active instances × configured maxPoolSize**, plus monitoring connections and other clients; topology and driver behavior affect the actual total. Keep `minPoolSize=0`, choose the pool size against Atlas limits, and observe checkout waits before increasing it. The pool timeout bounds how long a request waits for a free connection. Initial connection/index failures reset their cached promises so a later request can retry. See [MongoDB's connection-pool guidance](https://www.mongodb.com/docs/drivers/node/current/connect/connection-options/connection-pools/) and [range pagination guidance](https://www.mongodb.com/docs/manual/reference/method/cursor.skip/).

Before a large cohort: use a separate test database, Clerk development instance and Blob store; test synchronized joins, realistic answers, eight-second saves, simultaneous submissions, network loss and teacher review/export. Measure p50/p95/p99 latency, error rate, pool checkout waits, MongoDB connections/CPU/query plans, bytes transferred and hosting/Clerk quotas. Choose a supported cohort only after a sustained test. Keep application compute near the database and Blob region, then measure mobile latency from actual users.

## Operations, deployment and recovery

1. Keep Development, Preview and Production credentials/resources separate. The currently linked Blob store is Development only; no production site or production capacity configuration has been deployed.
2. Install with `npm ci`, configure the documented variables, use production Clerk keys/domains and `NEXT_PUBLIC_DEMO_MODE=false`, and restart/rebuild after configuration changes. Public variables are compiled into browser bundles.
3. Run `npm run db:indexes` with credentials for the intended database. After it succeeds, set `MONGODB_AUTO_INDEXES=false` for production to keep index creation out of instance startup. Keep the database user's permissions scoped to the app; index provisioning requires index permissions.
4. Run type checks, unit tests and a production build, then the disposable live workflow against isolated development services. Deploy code, perform a signed-in smoke test, and monitor safe logs. The live test intentionally rejects production Clerk keys.
5. Keep the previous deployment available for rollback. Database changes must be additive/backward-compatible during a rolling deployment; reverting code does not reverse data writes, indexes or Blob operations.

This release changes list responses from bare arrays to page objects. Deploy the matching UI/API together and refresh existing workspace/review tabs. Reconcile API compatibility explicitly before future rolling changes or introducing external consumers.

Logs contain a server-generated request ID, method, resource group, status, elapsed handler time and error class. They exclude query strings, specific record IDs, names, email, answers and secrets. Errors (5xx) and handlers slower than two seconds always log; `LOG_API_REQUESTS=true` adds successful requests. File/CSV transfer time after response creation is not included in handler duration. Forward these logs to your hosting observability tool, configure retention/access, and alert on sustained failures and latency; dashboards/alerts are not provisioned by this repository.

If requests fail, use `X-Request-Id` to find the log entry, check service connectivity with `npm run check:services`, inspect Atlas pool/query metrics, and verify environment scope. For authentication errors, verify paired Clerk keys/domains and its instance requirements. For uploads, verify the private store connection and token. Preserve existing answers during incidents; do not reset a production database to fix connectivity.

Configure Atlas backups/point-in-time recovery for real exams according to your recovery objectives, and test restoration into a separate database. Coordinate retained Blob files with MongoDB file references; a database backup alone does not restore deleted file bytes. Clerk identities require their own account lifecycle policy. Backup plans, automated restore, data retention, account deletion and disaster recovery are not provisioned here. Do not place secrets in logs, commits or screenshots.

## Maintenance and change procedure

1. Record requested work in `task.md` and inspect the relevant feature module and contracts.
2. Update schema/types, server authorization/rules and UI together. Keep raw answers and keys out of list/student responses. Add or revise meaningful rule/contract tests.
3. Update this README in the same change: setup/environment table, affected architectural modules, data/index changes, API examples, user-visible behavior, operations and limits as applicable. Add a dated change entry below with validation evidence.
4. Run `npm run docs:check`, `npm run typecheck`, `npm test`, and `npm run build`. Backend contract changes also require the disposable live workflow, including ownership, pagination, grading, uploads and cleanup.
5. Review indexes/migrations, compatibility during rollout, and any new external service costs. Push only after checks pass. Mark completed tasks accurately.

CI runs on pushes to `main` and pull requests: README maintenance check, `npm ci`, generated Next.js route types plus TypeScript, unit tests, and production build. It builds in isolated browser demo mode and does not receive live credentials. The README gate catches omitted documentation updates, not inaccurate prose. Local `npm run docs:check` checks the working tree; CI compares the push/PR base commit with HEAD. Branch protection/rulesets are not configured here; requiring passing checks before merging is a separate repository setting. Live browser checks require configured development services and an installed Edge browser; run them separately as documented above.

### Change log

- **20 November 2026 — exam workspace, device checks and Pro recording:** added explicit per-question marks, final-step scheduling, persistent review markers, reusable camera/microphone/network checks, local visual review signals, private session clips and teacher playback, server-enforced Stripe entitlements, signed subscription webhooks, optional Copyleaks text review and local code similarity. The affected modules, environment variables, setup steps, APIs and limits are documented below. Added microphone/camera failure cleanup, atomic event throttling, an absolute upload grace deadline and webhook concurrency protection. Verified locally: TypeScript, **51 unit tests**, production build, README guard, clean diff whitespace and **zero production dependency vulnerabilities**. The isolated live workflow passed the original exam/grading/pagination/upload/access checks plus device permission recovery, microphone cleanup after setup failure, preview privacy, real local model loading/no-face signals, review/unmark persistence, Pro gating, private recorded clips/receipts, teacher playback and student clip denial, upload expiry and code similarity. Tagged accounts, records, uploads and the empty temporary database were removed; normal data was preserved. Stripe purchases and Copyleaks provider calls remain untested because the new credentials are deliberately empty; actual hardware, detection accuracy, payment lifecycle and operational video retention still need validation before real use.

- **20 November 2026 — scalability foundation:** split the combined API into feature modules; added cursor pagination, answer-free list responses, on-demand review, full streamed CSV export, configurable pool limits/timeouts, additive index provisioning, bounded JSON/multipart parsing, clean creation DTOs, request IDs/safe logs, repository documentation rules and CI. Architecture, data, APIs, operations and future scaling triggers are defined above. Verified locally: TypeScript, **36 unit tests**, production build, index provisioning, README guard rejection/acceptance, and the complete isolated production workflow. Live checks covered 25 timestamp-tied exam fixtures, owner isolation, paginated result/submission lists, a full 29-row CSV, body/cursor limits, request IDs, grading/uploads/policies and desktop/mobile views. Test accounts/files/records and the empty temporary database were removed; the normal database was preserved. Browser checks reported no page errors/overflow, zero stock Clerk UI and zero loaded demo scripts. Final service inventory: normal MongoDB collections, Clerk users and Blob objects all empty. A production concurrency/load limit has not been established. Implementation commit `550fe21` passed [GitHub CI run 44744995743](https://github.com/praharaj03/invigilo/actions/runs/44744995743), including the README guard, clean install, TypeScript, unit tests and production build on Node.js 24.

## Exam controls, scheduling and media monitoring

New questions start with **no assigned marks** (the editor's internal zero is an invalid sentinel). The teacher must set each question's marks, at least 0.5 and at most 1000. Totals and MCQ scores sum those individual values. Code answers use a code textarea and manual marking; code is never executed by this application.

The final editor step is **Schedule & publish**. New drafts have no opening/closing time and zero/unset duration; they remain editable while unscheduled. Publishing requires the teacher to choose an opening, a future closing time and a 1–480 minute duration. A student's deadline is still capped by the closing time. Existing scheduled exams retain their timing and original lock behavior.

The exam header displays **Time left**. The palette shows **Marked** (an answer is present), **Unmarked**, and **Marked for review**. The review button toggles between Mark for review and Unmark review; clearing an answer does not change its score until the exam is submitted/marked. Review IDs are saved atomically with answer revisions and restored from the attempt. They are navigation aids, not teacher marks or cheating flags.

Students can open `/workspace/device-check` any time. Camera preview, microphone level sampling, connection reachability/download estimate, and browser capability checks are separate actions or one Run all checks action. Device checks do not instantiate a recorder or upload media. The microphone test stops after about three seconds; camera preview stops when closed or the page unmounts. Network results measure this site's endpoint, not universal ISP speed or guaranteed future stability. On phones, use HTTPS: an ordinary LAN-IP HTTP address is not a secure camera context.

### Preview versus saved recording

Teachers configure Camera monitoring, face/multiple-face checks, visible-phone checks, saved recording, optional microphone audio, and answer review in Exam rules. Legacy exams with no monitoring policy keep camera monitoring off. New exams default to camera preview with visual checks; saved recording is off.

- **Preview:** live video stays on the student device. No MediaRecorder or video Blob upload is created. The UI says **Camera preview — not saved**. Selected visual-event metadata may still be sent under the disclosed policy.
- **Recording:** saving requires an active, unexpired Stripe Pro subscription for the configured price. The server checks this when recording is enabled and again when a new attempt starts. The authorized recording mode is captured in the attempt; an already-started session can finish uploading if the teacher's plan changes mid-exam.
- **Consent/readiness:** before a monitored attempt starts, the student sees whether video/audio will be saved and consents to that policy. Camera checks must pass; microphone access is also required when audio recording is enabled. Camera and microphone are allowed only for this origin through Permissions-Policy. Browser prompts and OS privacy controls still apply.
- **Capture:** the browser makes independently playable approximately 15-second WebM/MP4 clips, targeting 160 kbps video and 24 kbps audio when selected. Each clip is at most 3 MB; multipart request parsing is capped at 3.5 MB. Uploads are sequential, retry up to three times, and buffer at most three pending clips. Failed/backlogged uploads pause capture and display a warning. A preview remains a preview; it is never falsely labelled as a saved recording.
- **Storage:** bytes are stored in the existing private Vercel Blob store. MongoDB stores the attempt ID, sequence, MIME, size, duration, timestamp and private URL. The default quota is 750 MB per attempt and can be set with RECORDING_MAX_BYTES_PER_ATTEMPT. A nominal 30-minute recording with audio is about 41 MB at the target bitrate; actual size and transfer costs vary.
- **Teacher review:** saved clips appear in the student's marking dialog, with explicit clip counts and final receipt state. Only the owning teacher can stream them. The student upload endpoint binds the client ID and server-authorized attempt mode; students cannot turn preview into recording by changing browser data. Private Blob URLs are not returned in the manifest.
- **Finalization:** a short tail clip is flushed on leaving the exam, with an upload grace window of ten minutes after the attempt ends. A complete receipt means all declared sequence numbers arrived, not proof of uninterrupted coverage or trustworthy client hardware. Closing the browser, device failures, a lost connection or host termination can leave gaps; missing receipts/clips are shown for review. A process terminated between Blob upload and metadata persistence can leave an orphan object for operational cleanup.

This implementation provides local live preview and saved clip playback. It does not provide a real-time WebRTC feed to the teacher, screen recording, face identity verification or a locked operating system. Automatic video retention/purging is not scheduled. Define access, deletion and cost controls before real institutional recording; retain the database-to-Blob references needed for coordinated cleanup.

### Face, multiple-face and phone signals

MediaPipe runs in a **classic Web Worker**, keeping inference off the answer UI thread. Its loader uses importScripts, so a module worker is unsuitable for this pinned runtime. The pinned SDK JavaScript/WASM is copied to ignored `public/vendor/mediapipe/` during postinstall/prebuild; `npm run media:assets` can restore it manually. The source worker is `public/vision-worker.js`. Public runtime assets bypass auth middleware, while all student data routes remain authenticated.

Default models are versioned Google assets:

- Face: `https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`
- Phone/object: `https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite`
- WASM default: `/vendor/mediapipe/wasm` from installed `@mediapipe/tasks-vision@1.2.3`.

Set the public URL overrides to self-host the models or WASM. These URLs must be reachable by the browser and support the required cross-origin access if hosted elsewhere. No images are sent to an external detection API: frames are transferred to the local worker and released after processing. Model download requests still reach the configured asset hosts.

The worker samples about every four seconds, only one frame at a time. A repeated no-face, multiple-face or visible-phone observation requires two consecutive detections before reporting, and each type is throttled to once per 30 seconds. The phone score threshold is 0.65. Camera/detector/recording failures have separate event types. The attempt retains the most recent 200 events plus aggregate counts. These events **do not** increment the focus-violation termination counter or automatically adjust marks.

Lighting, camera position, occlusion, device speed and model limitations can produce false positives or misses. Face counting is not face recognition. A visible-phone model cannot detect a phone outside the camera view. A browser can report focus/tab/fullscreen changes, but cannot reliably identify the destination app/site or prove AI use. See the official [face detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector/web_js) and [object detector](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector/web_js) documentation.

## Configure Stripe Pro with empty credentials

No Stripe account, price, charge or subscription was created by this change. Fill the three empty Stripe variables yourself:

1. Open [Stripe Dashboard API keys](https://dashboard.stripe.com/test/apikeys) in test mode and copy the secret API key into STRIPE_SECRET_KEY in ignored `.env.local`. Keep test and live environments separate; see [Stripe API keys](https://docs.stripe.com/keys).
2. In Stripe's product catalog create Invigilo Pro with a **recurring** price. Choose the currency, amount and billing interval yourself. Copy its `price_...` ID into STRIPE_PRO_PRICE_ID. A price ID is not a publishable API key.
3. Configure a **snapshot-payload** webhook endpoint at `https://YOUR_DOMAIN/api/billing/webhook`, using API version `2026-11-18.endive` to match the pinned Stripe SDK. Subscribe to `customer.subscription.created`, `customer.subscription.updated`, and `customer.subscription.deleted`. Copy that destination's signing secret into STRIPE_WEBHOOK_SECRET. For local testing, use the [Stripe CLI webhook workflow](https://docs.stripe.com/webhooks):

   ```powershell
   stripe listen --forward-to localhost:3000/api/billing/webhook
   ```

   Copy the CLI's `whsec_...` value into the local variable; the deployed endpoint has its own signing secret.

4. Set NEXT_PUBLIC_APP_URL to the actual site origin, configure the Stripe Customer Portal, and restart the app. Use HTTPS for a deployed site. Open `/workspace/billing`, create a test checkout and verify signed subscription events before enabling real payments.
5. Pro is activated from verified subscription events, not the success redirect, client metadata, user role, or a browser boolean. Incomplete/trialing/past-due/unpaid/cancelled/expired or wrong-price subscriptions do not grant Pro. Stripe webhooks update the server-only subscription record; duplicate updates are idempotent and older event timestamps cannot replace newer state. An atomic write guard prevents cancellation of a different subscription from revoking a concurrently saved active purchase. Stripe event timestamps have one-second precision: same-second ordering and missed deliveries still require reconciliation against Stripe before enabling real payments.

An existing Pro teacher can open Manage subscription in Stripe's hosted portal. Historical saved clips remain accessible to their owning teacher after subscription expiry, while new recorded attempts require an active entitlement. Keep the configured price consistent with existing subscriptions when changing pricing. Signed webhook delivery and provider reconciliation are essential; the local unit/fixture tests do not replace a real Stripe test-mode checkout and renewal/cancellation test.

## Configure answer review and understand its limits

Teachers can enable answer review before the exam starts. The student sees the policy. The marking dialog offers a separate, explicit action for each supported submitted answer; no signal changes grades automatically.

For written answers, create/access a [Copyleaks API account](https://api.copyleaks.com/) and generate a key in its API dashboard. Put that account's email in COPYLEAKS_EMAIL and the API key in COPYLEAKS_API_KEY, then restart. These are server-only. See [provider authentication](https://docs.copyleaks.com/using-the-apis/authentication) and [AI text detection](https://docs.copyleaks.com/reference/actions/writer-detector/check/). The user must have provider credits and supported content; this integration sends raw answer text only, not student names/email or camera footage.

- Written-answer checks use the supported synchronous text endpoint, require at least 255 characters, and use the conservative sensitivity setting. The provider-reported AI signal is labelled as such and can be incorrect. Unsupported/failed checks return an error, never a fabricated clean result. Provider keys are empty by default; real provider accuracy/credit behavior needs testing after configuration.
- Results are cached by attempt/question/content hash, and a request reservation prevents duplicate concurrent scans. AI_REVIEW_DAILY_LIMIT defaults to 25 provider attempts per teacher per UTC day, including failed provider attempts; cached results and local code comparisons do not consume another slot. A host interrupted during a scan can leave a pending reservation requiring operational cleanup.
- Provider access tokens are cached per process for up to 47 hours. The provider limits login traffic; before scaling to many cold app instances, add a shared protected token cache or a dedicated review worker and verify provider quotas.
- **Code checks are structural similarity review, not AI-authorship detection.** They normalize identifiers/numbers, compare token shingles against up to 200 other recent submitted answers for that question, and show up to five matches. Very short code is rejected; templates and standard solutions can match. This is not internet plagiarism search or proof of copying.
- Copyleaks deprecated its standalone source-code AI endpoint in August 2025 and removed AI code detection from its submit endpoints in December 2025. The app does not send source code to an unsupported endpoint or label code as AI-generated. See the [official provider release notes](https://docs.copyleaks.com/resources/updates/release-notes/). External AI app/site detection remains limited to ordinary focus/tab observations.

## Additional data, routes and verification

| Collection          | Purpose                                                                                             | Index                                         |
| ------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `subscriptions`     | Server-only Stripe customer/subscription/price/status/expiry and latest event time for each teacher | Unique userId                                 |
| `recordings`        | Private clip reference, attempt ID, sequence, bytes, duration and MIME                              | Unique id; unique `(attemptId, sequence)`     |
| `answerReviews`     | Content-hash review reservation and optional provider result                                        | Unique `(attemptId, questionId, contentHash)` |
| `answerReviewUsage` | Per-teacher UTC-day provider attempt counter                                                        | Unique `(teacherId, day)`                     |

Attempts additionally store `reviewIds`, optional consented `media` policy/receipt/quota metadata, recent `monitoringEvents`, and aggregate `monitoringCounts`. Exams store the optional monitoring policy. No identity embeddings are stored. Run `npm run db:indexes` before turning off automatic index creation in a deployment.

| API                                                | Access and contract                                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/billing`                                 | Teacher; returns entitlement/status/configured flags, not Stripe credentials.                                                        |
| `POST /api/billing/checkout`                       | Teacher; creates hosted subscription checkout for the server-configured price.                                                       |
| `POST /api/billing/portal`                         | Teacher; creates a portal session for their stored Stripe customer.                                                                  |
| `POST /api/billing/webhook`                        | Stripe-signed raw body; updates subscription state. No browser session is required.                                                  |
| `GET /api/compatibility`                           | Signed in; reachability response. `?download=true` returns 256 KiB of non-compressible data for a connection estimate.               |
| `GET /api/monitoring/:attemptId`                   | Owning student or exam teacher; bounded recent events, counts and media receipt.                                                     |
| `POST /api/monitoring/:attemptId`                  | Owning active student/client; validated review signal, optional confidence; throttled per type.                                      |
| `GET /api/recordings/:attemptId/status`            | Owning student or exam teacher; next sequence and media receipt without private URLs.                                                |
| `POST /api/recordings/:attemptId`                  | Recording-authorized student/client; multipart file, clientId, sequence, durationMs; idempotent receipt for an existing sequence.    |
| `POST /api/recordings/:attemptId/complete`         | Same student/client; expectedClips final receipt, complete only with contiguous declared sequences.                                  |
| `GET /api/recordings/:attemptId?after=-1&limit=24` | Owning teacher; ascending sequence page, maximum 100; `{ items, total, nextAfter, media }`.                                          |
| `GET /api/recordings/:attemptId/clips/:clipId`     | Owning teacher only; private video stream.                                                                                           |
| `POST /api/reviews/:attemptId/:questionId`         | Exam teacher, completed attempt, enabled exam policy; `{ confirmExternal: true }` for text-provider use. Code uses local similarity. |

`src/lib/recorder.ts` handles bounded capture/upload queues; `src/lib/vision.ts` and `public/vision-worker.js` handle local visual processing; `src/components/device-checks.tsx`, `camera-monitor.tsx`, `session-evidence.tsx`, and `answer-review.tsx` provide the UI. Device checks serialize overlapping requests and stop acquired microphone/camera tracks when setup fails; microphone recovery is also checked. Server feature modules enforce their own ownership/entitlement boundaries. `src/server/api/billing-webhook.ts` validates signatures against the unmodified bounded body; the Next.js webhook route only delegates. Visual-event throttling uses an atomic database predicate, and recording uploads have an absolute deadline-plus-ten-minute limit even if stored attempt status is stale. Stripe and MediaPipe versions are pinned in the package files.

The isolated live runner disables Stripe/Copyleaks credentials for its child processes, uses a non-billable subscription fixture only in its temporary database, and uses simulated camera/microphone input. It never purchases a real plan or sends answers to a paid detector. Media checks run in installed Chrome; the separate UI smoke check uses Edge. Simulated device behavior and real-world detection accuracy are different: validate actual phones, lighting, permissions and provider billing before a real monitored cohort.

Verification for this media update is recorded in the change log above. Two complete isolated live runs passed; the final run additionally confirmed decoded video playback advances and the microphone succeeds after the injected setup failure. Existing core live exam checks use non-uniform question marks (2, 4 and 2), ensuring totals and MCQ grading do not assume one point per question. `tests/unit/billing-webhook.test.ts` exercises the real signature-verifying handler with an isolated database boundary, including tampered bytes, duplicate/old events, cancellation, a concurrent new purchase, missing teachers and database retries. The live media runner additionally asserts that four simultaneous identical visual signals produce only one accepted event.

The final read-only service inventory found one retained application profile and one retained development Clerk user, no reserved test users, zero exams/attempts/files/recordings/subscriptions/reviews/usage records and zero Blob objects. The retained account was preserved. Existing service credentials remain configured; all ten new billing/review/media environment variables remain empty in ignored `.env.local`.

Implementation commit `38755ec` is verified locally. Publication to GitHub is pending explicit authorization, so GitHub CI has not run for this update.
