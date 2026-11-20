"use client";
import Link from "next/link";
import { useState } from "react";
import {
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Clock3,
  GraduationCap,
  Layers3,
  LockKeyhole,
  Menu,
  Monitor,
  Play,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { Logo } from "./ui";
import { DEMO } from "@/lib/config";
import { useApp } from "./providers";
export function Landing() {
  const [menu, setMenu] = useState(false);
  const [code, setCode] = useState("");
  const { switchRole } = useApp();
  const teacherUrl = DEMO ? "/workspace" : "/sign-up";
  return (
    <>
      <header className="marketing-nav">
        <div className="nav-inner">
          <Logo />
          <nav className={menu ? "open" : ""}>
            <a href="#how-it-works" onClick={() => setMenu(false)}>
              How it works
            </a>
            <a href="#features" onClick={() => setMenu(false)}>
              Features
            </a>
            <Link href="/help">Help center</Link>
          </nav>
          <div className="nav-actions">
            <Link
              className="nav-signin"
              href={DEMO ? "/workspace" : "/sign-in"}
            >
              {DEMO ? "Explore demo" : "Sign in"}
            </Link>
            <Link
              className="button primary small"
              href={teacherUrl}
              onClick={() => switchRole("teacher")}
            >
              Get started
            </Link>
            <button
              className="icon-button mobile-menu"
              aria-label="Toggle navigation"
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className="hero wrap">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="tiny-spark">
                <Sparkles size={14} />
              </span>{" "}
              A better space for assessment
            </span>
            <h1>
              Good exams.
              <br />
              <span>Fair chances.</span>
            </h1>
            <p className="hero-description">
              From your first question to the final result.
              <br className="desktop-only" /> Create, take, and manage exams in
              one focused space.
            </p>
            <div className="hero-actions">
              <Link
                className="button primary large"
                href={teacherUrl}
                onClick={() => switchRole("teacher")}
              >
                <Plus size={19} />
                Create an exam
              </Link>
              <Link
                className="button secondary large"
                href="/workspace?tab=join"
                onClick={() => switchRole("student")}
              >
                <GraduationCap size={21} />
                Take an exam
              </Link>
            </div>
            <div className="hero-proof">
              <span className="avatar-stack">
                <i>J</i>
                <i>A</i>
                <i>S</i>
                <i>M</i>
              </span>
              <span>
                Less setup. More teaching.
                <br />
                <b>Made for educators & curious minds.</b>
              </span>
            </div>
          </div>
          <div
            className="hero-visual"
            aria-label="Preview of the Invigilo exam workspace"
          >
            <div className="visual-grid" />
            <div className="preview-window">
              <div className="preview-bar">
                <span className="window-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span>
                  <LockKeyhole size={10} /> Your focused exam space
                </span>
                <ShieldCheck size={14} />
              </div>
              <div className="preview-app">
                <aside className="preview-sidebar">
                  <div className="preview-brand">
                    <ShieldCheck size={18} /> Invigilo.
                  </div>
                  <div className="preview-nav active">
                    <Layers3 size={14} /> Overview
                  </div>
                  <div className="preview-nav">
                    <ClipboardList size={14} /> My exams
                  </div>
                  <div className="preview-nav">
                    <GraduationCap size={14} /> Results
                  </div>
                  <div className="preview-sidebar-bottom">
                    <ShieldCheck size={20} />
                    <span>
                      Built on trust.
                      <br />
                      Designed for focus.
                    </span>
                  </div>
                </aside>
                <div className="preview-main">
                  <div className="preview-heading">
                    <div>
                      <span>Your classroom, connected</span>
                      <h3>Let’s make learning count.</h3>
                    </div>
                    <span className="mini-avatar">SW</span>
                  </div>
                  <div className="preview-metrics">
                    <div>
                      <span className="mini-icon purple">
                        <ClipboardList size={15} />
                      </span>
                      <strong>12</strong>
                      <small>Total exams</small>
                    </div>
                    <div>
                      <span className="mini-icon teal">
                        <GraduationCap size={15} />
                      </span>
                      <strong>248</strong>
                      <small>Students reached</small>
                    </div>
                    <div>
                      <span className="mini-icon orange">
                        <CheckCheck size={15} />
                      </span>
                      <strong>96%</strong>
                      <small>Completion rate</small>
                    </div>
                  </div>
                  <div className="preview-section">
                    <b>Your exams</b>
                    <span>View all</span>
                  </div>
                  <div className="preview-exam">
                    <span className="subject-icon purple">
                      <BookOpen size={22} />
                    </span>
                    <span>
                      <b>Mathematics · Midterm</b>
                      <small>
                        20 questions <i /> 45 minutes
                      </small>
                    </span>
                    <span className="badge green">Live</span>
                  </div>
                  <div className="preview-exam">
                    <span className="subject-icon teal">
                      <Layers3 size={22} />
                    </span>
                    <span>
                      <b>Introduction to Physics</b>
                      <small>
                        15 questions <i /> 30 minutes
                      </small>
                    </span>
                    <span className="badge purple">Scheduled</span>
                  </div>
                  <div className="preview-progress">
                    <span>Great teaching starts with a good question.</span>
                    <span>✦</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="floating-card secure-float">
              <span className="round-icon teal">
                <ShieldCheck size={23} />
              </span>
              <span>
                <b>A fairer exam room.</b>
                <small>Focus protected. Confidence built.</small>
              </span>
              <span className="check-circle">
                <Check size={12} />
              </span>
            </div>
            <div className="floating-card saved-float">
              <span className="round-icon purple">
                <CheckCheck size={19} />
              </span>
              <span>
                <b>All answers saved</b>
                <small>One less thing to think about.</small>
              </span>
            </div>
            <span className="visual-spark spark-one">✦</span>
            <span className="visual-spark spark-two">✧</span>
          </div>
        </section>
        <section className="benefit-strip wrap">
          <span>
            <ShieldCheck /> Built for fair assessment
          </span>
          <span>
            <Monitor /> Desktop to mobile
          </span>
          <span>
            <Clock3 /> Less admin, more impact
          </span>
          <span>
            <LockKeyhole /> Your classroom, your control
          </span>
        </section>
        <section className="section wrap" id="how-it-works">
          <div className="section-heading">
            <div>
              <span className="kicker">SIMPLE BY DESIGN</span>
              <h2>
                A little setup.
                <br />A lot of possibility.
              </h2>
            </div>
            <p>
              Whether you’re setting the questions or answering them,
              <br className="desktop-only" /> you’ll know exactly what comes
              next.
            </p>
          </div>
          <div className="steps-grid">
            {[
              {
                icon: <ClipboardList />,
                n: "01",
                title: "Build it your way",
                text: "Mix question types, add images, set your schedule, and make the exam yours.",
                link: "Explore the exam builder",
                href: teacherUrl,
              },
              {
                icon: <GraduationCap />,
                n: "02",
                title: "Share. Join. Focus.",
                text: "One link or a simple code brings your students into a focused exam environment.",
                link: "See the student experience",
                href: "/workspace?tab=join",
              },
              {
                icon: <CheckCheck />,
                n: "03",
                title: "Make progress visible",
                text: "Let MCQs mark themselves. Review responses, add feedback, and release results when ready.",
                link: "Learn about results",
                href: "/help#grading",
              },
            ].map((step, i) => (
              <article className="step-card" key={step.n}>
                <div className="step-top">
                  <span
                    className={`feature-icon ${["purple", "teal", "orange"][i]}`}
                  >
                    {step.icon}
                  </span>
                  <span className="step-number">{step.n}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
                <Link
                  href={step.href}
                  onClick={() => i === 1 && switchRole("student")}
                >
                  {step.link}
                  <ChevronRight size={16} />
                </Link>
              </article>
            ))}
          </div>
        </section>
        <section className="focus-section wrap" id="features">
          <div className="focus-art">
            <div className="focus-orbit orbit-one" />
            <div className="focus-orbit orbit-two" />
            <div className="focus-core">
              <ShieldCheck size={68} strokeWidth={1.3} />
            </div>
            <span className="orbit-label label-one">
              <Check size={14} /> Focus monitoring
            </span>
            <span className="orbit-label label-two">
              <LockKeyhole size={14} /> Private by design
            </span>
            <span className="orbit-label label-three">
              <Smartphone size={14} /> Ready for mobile
            </span>
          </div>
          <div className="focus-copy">
            <span className="kicker">A SPACE TO DO YOUR BEST</span>
            <h2>
              Keep the focus
              <br />
              on what matters.
            </h2>
            <p>
              Clear rules. Fewer distractions. Give every student the same
              opportunity to show what they know.
            </p>
            <div className="check-list">
              <span>
                <Check /> Tab and focus change monitoring
              </span>
              <span>
                <Check /> Timed exams with automatic submission
              </span>
              <span>
                <Check /> Teacher-controlled results and feedback
              </span>
            </div>
            <Link className="text-link" href="/help#security">
              Understand our security approach <ChevronRight size={16} />
            </Link>
          </div>
        </section>
        <section className="join-band wrap">
          <div>
            <span className="kicker">YOUR NEXT CHALLENGE AWAITS</span>
            <h2>Have an exam code?</h2>
            <p>Your teacher has done the setup. You just bring your best.</p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              switchRole("student");
              location.assign(
                `/join/${encodeURIComponent(code.trim().toUpperCase())}`,
              );
            }}
          >
            <label className="sr-only" htmlFor="landing-code">
              Exam code
            </label>
            <input
              id="landing-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Enter exam code"
              minLength={6}
              maxLength={12}
              required
              pattern="[A-Za-z0-9]+"
            />
            <button className="button primary" type="submit">
              Join exam
            </button>
          </form>
          {DEMO && (
            <small className="demo-code">
              Try it out with code <b>DEMO2026</b>
            </small>
          )}
        </section>
        <section className="final-cta wrap">
          <span className="tiny-spark">
            <Sparkles size={20} />
          </span>
          <h2>Great teaching. Thoughtful testing.</h2>
          <p>Give your next exam a better home.</p>
          <Link
            className="button primary large"
            href={teacherUrl}
            onClick={() => switchRole("teacher")}
          >
            Create your first exam
          </Link>
          <span className="cta-note">
            Simple to start. Easy to make your own.
          </span>
        </section>
      </main>
      <footer className="marketing-footer wrap">
        <Logo />
        <p>A better space for assessment.</p>
        <nav>
          <Link href="/help">Help center</Link>
          <Link href="/help#security">Security & privacy</Link>
          <span>© {new Date().getFullYear()} Invigilo</span>
        </nav>
      </footer>
    </>
  );
}
