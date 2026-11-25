import { ShieldCheck } from "lucide-react";

export function LoadingIndicator({
  label = "Getting things ready…",
  fullPage = false,
}: {
  label?: string;
  fullPage?: boolean;
}) {
  return (
    <div
      className={`loading${fullPage ? " loading-page" : ""}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="loader-mark" aria-hidden="true">
        <span className="loader-orbit" />
        <span className="loader-shield">
          <ShieldCheck size={30} strokeWidth={1.8} />
        </span>
      </div>
      <div className="loader-copy">
        <b>
          Invigilo<span>.</span>
        </b>
        <p>{label}</p>
      </div>
      <div className="loader-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
