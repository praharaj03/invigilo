import Link from "next/link";
import { Logo } from "@/components/ui";
export default function NotFound() {
  return (
    <main className="auth-page">
      <Logo />
      <div className="panel">
        <span className="kicker">A LITTLE OFF COURSE</span>
        <h1>This page isn’t in the syllabus.</h1>
        <p>Let’s get you back to somewhere familiar.</p>
        <Link className="button primary" href="/">
          Back to Invigilo
        </Link>
      </div>
    </main>
  );
}
