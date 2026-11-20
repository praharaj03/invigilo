# Invigilo

A responsive exam platform built with **Next.js 16 App Router**, React 19, TypeScript, **custom Clerk authentication**, MongoDB, and **private Vercel Blob** storage.

## Run locally

Requires Node.js 22.12+ (Node.js 24 LTS recommended).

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
| `BLOB_READ_WRITE_TOKEN`                           | Uploads     | Token for a **private** Vercel Blob store. Server only.                                                     |
| `NEXT_PUBLIC_APP_URL`                             | Recommended | Canonical URL, e.g. `http://localhost:3000` locally or your HTTPS production domain.                        |
| `NEXT_PUBLIC_DEMO_MODE`                           | Explicit    | `false` for live accounts/database, `true` for browser-only sample data. Never use the demo for real exams. |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`                   | Recommended | `/sign-in`                                                                                                  |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`                   | Recommended | `/sign-up`                                                                                                  |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Recommended | `/workspace`                                                                                                |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Recommended | `/workspace`                                                                                                |

No webhook secret, SMTP credentials, or extra application signing secret is needed for the implemented flow. Never put secrets in a variable beginning with `NEXT_PUBLIC_`. Environment changes require a restart; public variables also require a rebuild for deployment.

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
- Ten question formats: multiple choice, multiple select, true/false, short answer, long answer, numerical, fill in the blank, matching, ordering, and file response.
- Question image uploads, marks, private rubrics, option editing, duplicate/delete, and question reordering.
- Draft/published states; repeated editing before the saved opening time; locked questions and timing once that time arrives.
- Student readiness checks, required consent, fullscreen capability check, timed exam, question navigation, bookmarks, autosave, and confirmed submission.
- Server-validated MCQ-only grading. Multiple-select answers receive marks only for an exact match. All unkeyed MCQs and other formats require manual review.
- Teacher review with manual marks/overrides, remarks, integrity logs, feedback, and CSV export with spreadsheet formula escaping.
- Teacher-controlled release/hide of results. Marks and remarks are stripped from student API responses before release.
- Required overall experience and ease ratings after every completed/terminated exam; optional comments. Pending feedback is shown in the workspace and blocks starting another exam.
- Isolated browser-only sample workspace using `NEXT_PUBLIC_DEMO_MODE=true`. Live APIs reject access while demo mode is enabled.

The live teacher dashboard loads one compact exam summary instead of downloading questions and every student's answers to calculate counts. Submission totals are aggregated in MongoDB after reconciling expired attempts. Student result lookups and question image validation use batch queries, with indexes for workspace lists, submissions, and private image access. Demo modules load only when demo mode is enabled; opening the live app removes its old browser demo cache.

## Proctoring behavior and limits

Teachers configure focus/tab monitoring, fullscreen, clipboard restrictions, question shuffling, and a 1–5 violation threshold. Common inspect, source, save, and print shortcuts are intercepted. Offline events and page exits end the exam. Heartbeats save every eight seconds; an absent heartbeat for **35 seconds** terminates an attempt when it is next accessed by either the student or teacher. There is no background scheduler; stored status is reconciled on access. Deadlines are enforced by the server and capped by the exam closing time.

Closing or reloading the exam page ends the attempt when the page-exit beacon arrives. If it does not arrive, heartbeat expiry is the fallback. Previously saved answers remain available to the teacher. Focus and connection observations can produce false positives and are not proof of cheating.

**A browser website cannot guarantee no cheating or disable every developer tool.** Users can suppress JavaScript events, use another device, take screenshots, or bypass client-side controls. Do not claim these controls provide a locked operating system. For high-stakes exams, add supervision or a managed lockdown client. iPhone/fullscreen support varies: an unsupported device is blocked when fullscreen is required. Teachers can disable this setting before the exam opens to support those devices.

No webcam/microphone recording or biometric processing is implemented. The application stores identity, requested details, answers, uploads, feedback, and integrity events. Establish a retention policy before real institutional use.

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
node scripts/live-flow-check.mjs
```

This creates **reserved Clerk test email accounts** (no emails sent), tests custom sign-up/email verification and role onboarding, creates/publishes an exam, submits MCQ and essay answers, completes feedback, grades/releases results, and checks the mobile result view. It deletes only this run's tagged test accounts and corresponding MongoDB records. Screenshots are saved to ignored `artifacts/`.

The workflow also checks summary permissions, grading counts, and deadline/heartbeat reconciliation. Both workflow and browser scripts accept `TEST_BASE_URL` to target a local production build on another port. Start that server with `--hostname 0.0.0.0` when testing through `localhost`.

When Blob is configured, the same check also uploads a real question image and student response file, confirms authorized downloads and access denial, and removes only the uploaded test files afterward.

```powershell
node scripts/auth-challenge-check.mjs
```

This opens the custom sign-up flow in Chrome without a Clerk testing-token bypass. It temporarily blocks the challenge script to verify that Invigilo displays its own error/retry screen, fails closed, has no stock Clerk modal, and fits mobile screens. The script then removes that block and starts a retry. It uses a reserved test email and does not complete email verification or send real email.

## Deploy

Deploy this repository as a **Next.js application on Vercel or another Node.js host**. Set the environment variables above on the host, use production Clerk keys and your HTTPS app domain, and set `NEXT_PUBLIC_DEMO_MODE=false`. Build with `npm run build`, then run `npm start` on a conventional Node host. The native MongoDB driver requires Node networking, so this backend is not packaged for Sites' Cloudflare Worker runtime.

No deployment was created automatically. A Vercel project has been created to hold the Development Blob connection. Service configuration stays in the local ignored environment file; deployment environments and the remaining runtime variables must be configured before publishing.
