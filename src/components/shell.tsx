"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  ClipboardList,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogIn,
  Menu,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";
import { useApp, AccountButton } from "./providers";
import { Logo, Spinner } from "./ui";
import { DEMO } from "@/lib/config";
import { api } from "@/lib/client";
import type { Profile, Role } from "@/lib/types";
export function Shell({
  children,
  active = "overview",
}: {
  children: React.ReactNode;
  active?: string;
}) {
  const { user, signedIn, loading, switchRole, refresh, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  async function onboard(role: Role) {
    setSaving(true);
    try {
      await api<Profile>("/api/profile", "POST", { role });
      await refresh();
      router.replace("/workspace");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  if (loading) return <Spinner fullPage />;
  if (!user && !signedIn)
    return (
      <main className="onboarding">
        <Logo />
        <div className="onboarding-card">
          <span className="feature-icon purple">
            <ShieldCheck />
          </span>
          <h1>A focused space, just for you.</h1>
          <p>
            Sign in to create an exam, join your classroom, or see your
            progress.
          </p>
          <Link
            className="button primary large"
            href={`/sign-in?redirect_url=${encodeURIComponent(pathname)}`}
          >
            Sign in to continue
          </Link>
          <p>
            New to Invigilo?{" "}
            <Link
              className="text-link"
              href={`/sign-up?redirect_url=${encodeURIComponent(pathname)}`}
            >
              Create an account
            </Link>
          </p>
        </div>
      </main>
    );
  if (!user)
    return (
      <main className="onboarding">
        <Logo />
        <div className="onboarding-card">
          <span className="feature-icon purple">
            <GraduationCap />
          </span>
          <h1>Make yourself at home.</h1>
          <p>
            Sign in, then choose how you’ll use Invigilo. Your account role
            stays with your profile.
          </p>
          <div className="role-cards">
            <button onClick={() => onboard("teacher")} disabled={saving}>
              <ClipboardList />
              <b>I’m a teacher</b>
              <span>Create exams and guide progress.</span>
            </button>
            <button onClick={() => onboard("student")} disabled={saving}>
              <GraduationCap />
              <b>I’m a student</b>
              <span>Take exams and see your results.</span>
            </button>
          </div>
          <Link
            href={`/sign-in?redirect_url=${encodeURIComponent(pathname)}`}
            className="text-link"
          >
            <LogIn size={16} /> Sign in to continue
          </Link>
        </div>
      </main>
    );
  const items =
    user.role === "teacher"
      ? [
          {
            key: "overview",
            label: "Overview",
            href: "/workspace",
            icon: LayoutDashboard,
          },
          {
            key: "exams",
            label: "My exams",
            href: "/workspace?tab=exams",
            icon: ClipboardList,
          },
          {
            key: "results",
            label: "Submissions & results",
            href: "/workspace?tab=results",
            icon: GraduationCap,
          },
          {
            key: "billing",
            label: "Invigilo Pro",
            href: "/workspace/billing",
            icon: ShieldCheck,
          },
        ]
      : [
          {
            key: "overview",
            label: "Overview",
            href: "/workspace",
            icon: LayoutDashboard,
          },
          {
            key: "join",
            label: "Join an exam",
            href: "/workspace?tab=join",
            icon: Plus,
          },
          {
            key: "devices",
            label: "Device checks",
            href: "/workspace/device-check",
            icon: Settings2,
          },
          {
            key: "results",
            label: "My results",
            href: "/workspace?tab=results",
            icon: GraduationCap,
          },
        ];
  return (
    <div className="app-shell">
      <button
        className="mobile-sidebar-toggle icon-button"
        onClick={() => setOpen(!open)}
        aria-label="Toggle sidebar"
      >
        {open ? <X /> : <Menu />}
      </button>
      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? "show" : ""}`}>
        <Logo />
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav>
          {items.map((item) => (
            <Link
              onClick={() => setOpen(false)}
              className={active === item.key ? "active" : ""}
              key={item.key}
              href={item.href}
            >
              <item.icon size={20} />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-guide">
          <span className="guide-spark">
            <Sparkles size={22} />
          </span>
          <h4>A little help goes a long way.</h4>
          <p>Make your first exam feel like your tenth.</p>
          <Link href="/help">
            Explore the guide <BookOpen size={15} />
          </Link>
        </div>
        <div className="sidebar-bottom">
          <Link href="/help">
            <HelpCircle size={19} />
            Help center
          </Link>
          <Link href="/help#security">
            <ShieldCheck size={19} />
            Security & privacy
          </Link>
          <div className="sidebar-profile">
            <AccountButton />
            <span>
              <b>{user.name}</b>
              <small>
                {user.role === "teacher" ? "Teacher" : "Student"} workspace
              </small>
            </span>
          </div>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-header">
          <div className="breadcrumb">
            Workspace <span>/</span>{" "}
            <b>
              {active === "overview"
                ? "Overview"
                : active === "exams"
                  ? "My exams"
                  : active === "join"
                    ? "Join an exam"
                    : active === "devices"
                      ? "Device checks"
                      : active === "billing"
                        ? "Invigilo Pro"
                        : "Results"}
            </b>
          </div>
          <div className="header-right">
            {DEMO && (
              <>
                <span className="demo-label">
                  <span />
                  Demo workspace
                </span>
                <select
                  aria-label="Demo account role"
                  value={user.role}
                  onChange={(e) => {
                    switchRole(e.target.value as Role);
                    router.push("/workspace");
                  }}
                >
                  <option value="teacher">Teacher view</option>
                  <option value="student">Student view</option>
                </select>
              </>
            )}
            <AccountButton />
          </div>
        </header>
        {DEMO && (
          <div className="demo-banner">
            <Settings2 size={15} />
            <span>
              Try every step with sample data. Changes stay in this browser.
            </span>
            <Link href="/help#setup">Connect your services</Link>
          </div>
        )}
        <main className="workspace-content">{children}</main>
        <footer className="app-footer">
          <span>Thoughtful testing starts here.</span>
          <span>
            <ShieldCheck size={13} /> Your classroom, your control.
          </span>
        </footer>
      </div>
    </div>
  );
}
