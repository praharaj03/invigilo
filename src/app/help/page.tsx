import Link from "next/link";
import {
  BookOpen,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  Heart,
  HelpCircle,
  ImagePlus,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "@/components/ui";
import { DEMO } from "@/lib/config";
export const metadata = { title: "Help center" };
const guides = [
  {
    id: "devices",
    icon: <Settings2 />,
    title: "Check your devices any time",
    subtitle: "Camera, microphone, connection and compatibility",
    content: (
      <>
        <p>
          Open Device checks in your student workspace. Run all checks or test
          one device at a time. Camera preview and the microphone meter are
          local; they do not create a recording. Use HTTPS on mobile devices.
        </p>
        <p>
          Before a camera-required exam, test both the camera and microphone.
          Speak during the microphone check so it detects sound. The check does
          not record audio; only the teacher's recording policy controls what is
          saved during the exam. Read that policy before agreeing to start.
        </p>
      </>
    ),
  },
  {
    id: "recording",
    icon: <ShieldCheck />,
    title: "Preview, recording and visual signals",
    subtitle: "Clear states and private teacher review",
    content: (
      <>
        <p>
          Camera preview means video is not saved. Saved recording is a Pro
          teacher feature: short private clips appear against each student's
          attempt for authorized teacher playback. The indicator shows recording
          only while capture is active; failed uploads or unavailable cameras
          are shown as errors.
        </p>
        <p>
          Face count, multiple-face and visible-phone checks run locally and can
          be wrong. They do not recognize identity or prove cheating. Focus and
          tab events cannot identify which external app or AI website was used.
        </p>
        <p>
          Written-answer AI review is optional and uses Copyleaks when
          configured. Code answers use a similarity comparison with other
          submitted answers, not an AI-authorship verdict. All these signals
          require teacher review.
        </p>
      </>
    ),
  },

  {
    id: "getting-started",
    icon: <GraduationCap />,
    title: "Make yourself at home",
    subtitle: "Accounts, roles, and your workspace",
    content: (
      <>
        <p>
          Sign up with Clerk and verify your email. Choose Teacher to create and
          manage exams, or Student to join them. Your name and verified email
          connect your work to your account. Your account role is saved during
          onboarding.
        </p>
        <p>
          In the demo workspace, use the role selector in the top bar to explore
          both sides. Sample data and demo uploads stay in your browser and may
          be cleared by your browser. Demo accounts are not real sign-ins.
        </p>
      </>
    ),
  },
  {
    id: "builder",
    icon: <ClipboardList />,
    title: "Build your first exam",
    subtitle: "From a blank page to a thoughtful assessment",
    content: (
      <>
        <ol>
          <li>
            Open <b>My exams → Create exam</b>. Add an exam name, subject,
            teacher name, and student instructions.
          </li>
          <li>
            Choose the number of questions and duration. Set the opening and
            closing times using your device’s timezone. Each student’s timer
            ends at the earlier of the duration or exam closing time.
          </li>
          <li>
            Add student detail fields such as student ID or class. Name and
            verified email are included automatically. Mark each extra field
            required or optional.
          </li>
          <li>
            Open <b>Questions</b> to write prompts, choose formats, set marks,
            and attach images. Use the up/down controls to reorder, the copy
            icon to duplicate, and the bin to delete a question.
          </li>
          <li>
            Choose your exam rules, then use <b>Review & share</b> to check the
            details. Save a draft to keep working, or publish to open entry when
            the scheduled time arrives.
          </li>
        </ol>
        <p>
          You can edit questions and timing repeatedly before the current
          opening time. After the opening time, editing is locked. Draft codes
          do not let students enter. A saved draft must have at least one valid
          question.
        </p>
      </>
    ),
  },
  {
    id: "question-tools",
    icon: <BookOpen />,
    title: "Choose the right question tool",
    subtitle: "Eleven formats, including code answers",
    content: (
      <>
        <div className="help-type-grid">
          {[
            [
              "Multiple choice",
              "One correct option. Select the answer key radio button to enable automatic marking.",
            ],
            [
              "Multiple select",
              "Several correct options. Check every correct answer. Automatic marks require an exact match with no extra selections.",
            ],
            [
              "True / false",
              "A simple choice between two options. Teacher marks this format manually.",
            ],
            [
              "Short answer",
              "A sentence, definition, or brief explanation. Mark manually.",
            ],
            [
              "Long answer",
              "A longer written response. Add a rubric in private marking notes.",
            ],
            [
              "Numerical answer",
              "A number, including decimals or negative values. Mark manually.",
            ],
            [
              "Fill in the blank",
              "Include a blank in your prompt; students type the missing word or phrase.",
            ],
            [
              "Match the pairs",
              "Enter each pair as term → definition. Students select the matching definition for each term.",
            ],
            [
              "Arrange in order",
              "Enter the items. Students move them up and down and confirm the final order. Mark manually.",
            ],
            [
              "File response",
              "Students attach one JPG, PNG, WebP, PDF, or TXT file. Open the private attachment while marking.",
            ],
          ].map(([name, text]) => (
            <div key={name}>
              <b>{name}</b>
              <p>{text}</p>
            </div>
          ))}
        </div>
        <p>
          Only multiple choice and multiple select questions with an answer key
          are marked automatically. Without a key, you’ll review them manually.
          All other formats require manual marking. Marking notes and answer
          keys are private to the teacher.
        </p>
      </>
    ),
  },
  {
    id: "images",
    icon: <ImagePlus />,
    title: "Add images and response files",
    subtitle: "A picture can make a good question clearer",
    content: (
      <>
        <p>
          In any question, choose <b>Add question image</b>. Upload a JPG, PNG,
          or WebP under 3 MB. Each question supports one image. Remove it using
          the close icon and choose a replacement when needed.
        </p>
        <p>
          Students can upload a single file for a File response question. Files
          are stored in private Vercel Blob storage, with authenticated access
          checked by the app. Demo files use browser storage and are limited to
          600 KB each.
        </p>
      </>
    ),
  },
  {
    id: "sharing",
    icon: <Settings2 />,
    title: "Share a link or code",
    subtitle: "A simple way into your exam",
    content: (
      <>
        <p>
          After saving, open the share dialog from the exam card or the final
          builder step. Copy the exam code or direct join link. Students sign
          in, enter the code or open the link, complete any required detail
          fields, and read the rules.
        </p>
        <p>
          Students cannot start before the opening time or after the closing
          time. Codes do not bypass sign-in. A student has one attempt per exam.
          A session already active in another tab or browser cannot be taken
          over.
        </p>
      </>
    ),
  },
  {
    id: "taking-exams",
    icon: <GraduationCap />,
    title: "Give your next exam your best",
    subtitle: "A quick student walkthrough",
    content: (
      <>
        <ol>
          <li>
            Sign in as a student, then open your teacher’s link or enter the
            code in <b>Join an exam</b>.
          </li>
          <li>
            Check the duration, window, instructions, and rules. Use a stable
            connection. Complete camera and microphone checks when required,
            then check displays. Disconnect extra displays. If automatic
            detection is unavailable, explicitly confirm you have one display.
            Enter fullscreen when required.
          </li>
          <li>
            Close other tabs, apps and screen-sharing tools, pause downloads and
            enable Do Not Disturb. Confirm this checklist, fill in the requested
            details, agree to the rules, and choose <b>Begin exam</b>. The timer
            starts when the exam begins, after the checks.
          </li>
          <li>
            Move between questions using Next, Previous, or the numbered
            question map. Bookmark a question to revisit it. Answers save after
            a short pause and with the periodic heartbeat.
          </li>
          <li>
            Choose <b>Submit exam</b> and confirm. Unanswered questions are
            highlighted in the confirmation. You can submit even with unanswered
            questions.
          </li>
          <li>
            Complete the required site feedback. Your exam status and any
            released marks appear in your workspace.
          </li>
        </ol>
        <p>
          Keep the exam page open. Reloading, leaving the page, going offline,
          or reaching the violation limit ends your attempt. If a connection
          drops, reconnect to finish the feedback form. Previously saved answers
          are kept.
        </p>
      </>
    ),
  },
  {
    id: "grading",
    icon: <CheckCheck />,
    title: "Turn responses into progress",
    subtitle: "Marking, remarks, and releasing results",
    content: (
      <>
        <ol>
          <li>
            Open <b>Submissions & results</b>, select an exam, and choose{" "}
            <b>Mark answers</b> beside a student.
          </li>
          <li>
            Review each answer, any private model answer or rubric, and the
            integrity log. MCQ marks are prefilled when a key was set. You can
            adjust them.
          </li>
          <li>
            Enter marks for every question, from zero up to that question’s
            maximum. Add helpful remarks and save. A mix of MCQs and written
            responses stays under review until all questions are marked.
          </li>
          <li>
            Use <b>Release results</b> to let students see their reviewed scores
            and remarks in their profiles. Use <b>Hide results</b> to make them
            private again.
          </li>
          <li>
            Choose <b>Export CSV</b> to download the student list, scores,
            status, remarks, security flag count, and site feedback.
          </li>
        </ol>
        <p>
          Active exams can be viewed but cannot be graded. Flags are
          observations for teacher review; they are not proof of cheating.
        </p>
      </>
    ),
  },
  {
    id: "feedback",
    icon: <Heart />,
    title: "Help this space get better",
    subtitle: "A short feedback form after every exam",
    content: (
      <>
        <p>
          After an exam ends or is submitted, students must rate their overall
          site experience and ease of use. Comments are optional. The form
          concerns the website and does not change exam marks. Unfinished
          feedback remains available as a required next step in the student
          workspace.
        </p>
        <p>
          Teachers can see the submitted feedback beside each exam response and
          in CSV exports.
        </p>
      </>
    ),
  },
  {
    id: "security",
    icon: <ShieldCheck />,
    title: "A fair exam needs clear boundaries",
    subtitle: "What browser proctoring can and cannot do",
    content: (
      <>
        <p>
          Invigilo records configured tab visibility and focus changes,
          fullscreen exits, restricted keyboard shortcuts, and clipboard
          attempts. Teachers choose a limit of 1–5 security violations. Going
          offline or leaving the exam page ends the attempt immediately when
          detected; an absent server heartbeat for 35 seconds ends the attempt
          on the next server check.
        </p>
        <p>
          The server controls the deadline, attempt ownership, marking, and
          result visibility. Answer keys are stripped from student responses.
          One student cannot start duplicate attempts. Browser events and stored
          heartbeat times help enforce policies, but an untrusted browser can
          suppress events.
        </p>
        <p>
          <b>A website cannot guarantee “no cheating.”</b> It cannot reliably
          block all developer tools, screenshots, browser extensions, screen
          recording, virtual machines, or another device. F12 and common inspect
          shortcuts can be intercepted; browser menus and operating system
          shortcuts cannot be fully controlled. Combine browser controls with
          supervised sessions or a managed lockdown browser for high-stakes
          assessment.
        </p>
        <p>
          Fullscreen support varies on mobile, especially iPhone browsers. If it
          is required and unavailable, the device is blocked from starting; the
          teacher can disable the requirement before the exam opens. Mobile app
          switches and screen locks can trigger focus violations and connection
          termination.
        </p>
        <p>
          Display checks can detect extra extended displays in supported
          browsers after permission. Mirrored displays may not be detected.
          Other browsers require manual single-display confirmation. A website
          cannot close or inspect your other apps, so you must close background
          activity yourself. Leaving the readiness page resets that
          confirmation.
        </p>
        <p>
          Camera preview stays on the student device. When the teacher enables
          Pro recording, video clips and optional microphone audio are saved
          privately after consent. Face/phone signals need human review and do
          not automatically change marks. Teachers should explain access and
          retention policies.
        </p>
      </>
    ),
  },
  {
    id: "setup",
    icon: <Settings2 />,
    title: "Connect your own services",
    subtitle: "Clerk, MongoDB, and private Vercel Blob",
    content: (
      <>
        <p>
          The included demo runs without credentials. To use real accounts and
          durable storage, copy <code>.env.example</code> to{" "}
          <code>.env.local</code>, fill in the values below, and set{" "}
          <code>NEXT_PUBLIC_DEMO_MODE=false</code>. Restart the app after
          changing environment variables.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Variable</th>
                <th>Purpose</th>
              </tr>
            </thead>
            <tbody>
              {[
                [
                  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
                  "Public key from your Clerk application",
                ],
                [
                  "CLERK_SECRET_KEY",
                  "Server secret from the same Clerk application",
                ],
                [
                  "MONGODB_URI",
                  "MongoDB Atlas connection string with a database user",
                ],
                ["MONGODB_DB", "Database name, default: invigilo"],
                [
                  "BLOB_READ_WRITE_TOKEN",
                  "Read/write token for a private Vercel Blob store",
                ],
                ["NEXT_PUBLIC_APP_URL", "Your canonical app URL"],
                [
                  "NEXT_PUBLIC_DEMO_MODE",
                  "true for sample data; false for real exams",
                ],
              ].map(([name, text]) => (
                <tr key={name}>
                  <td>
                    <code>{name}</code>
                  </td>
                  <td>{text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Use the Clerk sign-in/up route variables included in the environment
          example. Enable email verification in Clerk. Restrict your MongoDB
          database credentials and network access to your application
          deployment. Keep server secrets out of client code and source control.
        </p>
        <p>
          Run on a Node.js host such as Vercel. This backend uses the native
          MongoDB driver; the Sites Cloudflare Worker runtime does not support
          its connection requirements. See the project README for local and
          deployment instructions.
        </p>
      </>
    ),
  },
];
export default function HelpPage() {
  return (
    <>
      <header className="marketing-nav">
        <div className="nav-inner">
          <Logo />
          <nav>
            <Link href="/">Home</Link>
            <Link href="/workspace">My workspace</Link>
          </nav>
          <Link
            className="button primary small"
            href={DEMO ? "/workspace" : "/sign-in"}
          >
            Open workspace
          </Link>
        </div>
      </header>
      <main className="help-page wrap">
        <div className="help-heading">
          <span className="eyebrow">
            <HelpCircle size={16} /> THE INVIGILO GUIDE
          </span>
          <h1>
            A little help.
            <br />
            <span>A lot more confidence.</span>
          </h1>
          <p>Clear steps for every part of your exam journey.</p>
        </div>
        <div className="help-layout">
          <aside className="help-toc">
            <span className="kicker">FIND YOUR WAY</span>
            {guides.map((g) => (
              <a href={`#${g.id}`} key={g.id}>
                {g.icon}
                {g.title}
              </a>
            ))}
          </aside>
          <div>
            {guides.map((g) => (
              <section className="panel help-section" id={g.id} key={g.id}>
                <div className="panel-title">
                  <span className="feature-icon purple">{g.icon}</span>
                  <div>
                    <h2>{g.title}</h2>
                    <p>{g.subtitle}</p>
                  </div>
                </div>
                {g.content}
              </section>
            ))}
          </div>
        </div>
      </main>
      <footer className="marketing-footer wrap">
        <Logo />
        <p>Thoughtful testing starts here.</p>
        <Link className="text-link" href="/workspace">
          Back to your workspace
          <ChevronRight size={16} />
        </Link>
      </footer>
    </>
  );
}
