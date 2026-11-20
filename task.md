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
- [ ] Verify a real private Blob upload/download after BLOB_READ_WRITE_TOKEN is provided.
- [x] Create a private GitHub repository and push the main branch.

Repository: https://github.com/praharaj03/invigilo (private, main branch).

## Deployment prerequisite

Clerk and MongoDB credentials are configured in ignored .env.local; both connections and the complete live exam flow have been verified. Add BLOB_READ_WRITE_TOKEN for a private Vercel Blob store to enable and verify image/response uploads. The existing configured MongoDB database name is preserved. Native MongoDB connections require a Node.js host such as Vercel; Sites' Cloudflare Worker runtime cannot host this backend. No external deployment has been created.

## Verification evidence

- TypeScript: passed.
- Unit tests: 25 passed across grading, server timing, answer validation/redaction, browser demo, and Clerk error handling.
- Production dependency audit: zero vulnerabilities.
- Desktop/mobile browser checks: no page errors or horizontal page overflow; custom authentication has no stock Clerk UI.
- Live workflow: custom sign-up and email verification → teacher/student onboarding → exam authoring → MongoDB persistence → publishing → student join → timed MCQ/written responses → submission → mandatory feedback → teacher grading → result release → mobile student results.
- Security browser checks: F12 at the configured warning threshold terminates the attempt; losing connectivity ends the local attempt and persists termination on reconnection.
- Sign-up validation in Chrome without test bypass: displays Clerk's exact minimum-length and compromised-password errors.
