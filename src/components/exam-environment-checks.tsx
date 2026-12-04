"use client";
import { useEffect, useRef, useState } from "react";
import { Maximize2, Monitor, ShieldCheck } from "lucide-react";
import type { DisplayCheck } from "@/lib/exam-readiness";
import { Badge } from "./ui";

interface ScreenDetails extends EventTarget {
  screens: readonly unknown[];
}
type DisplayWindow = Window & {
  getScreenDetails?: () => Promise<ScreenDetails>;
};

export function useExamEnvironment() {
  const [display, setDisplay] = useState<DisplayCheck>("unchecked");
  const [singleDisplayConfirmed, setSingleDisplayConfirmed] = useState(false);
  const [backgroundCleared, setBackgroundCleared] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const [visible, setVisible] = useState(true);
  const details = useRef<ScreenDetails | null>(null);
  const permission = useRef<PermissionStatus | null>(null);
  const alive = useRef(false);
  const busy = useRef(false);

  function currentDisplay(): DisplayCheck {
    if (permission.current && permission.current.state !== "granted")
      return "denied";
    const extended = (window.screen as Screen & { isExtended?: boolean })
      .isExtended;
    if (extended === true || (details.current?.screens.length || 0) > 1)
      return "multiple";
    if (details.current?.screens.length === 1) return "single";
    return "unchecked";
  }

  useEffect(() => {
    alive.current = true;
    setFullscreenSupported(
      !!document.documentElement.requestFullscreen &&
        document.fullscreenEnabled,
    );
    const updateFullscreen = () => setFullscreen(!!document.fullscreenElement);
    const updateDisplay = () => {
      const result = currentDisplay();
      if (result !== "unchecked") setDisplay(result);
    };
    const updateVisibility = () => {
      setVisible(!document.hidden);
      if (document.hidden) {
        setBackgroundCleared(false);
        setSingleDisplayConfirmed(false);
      }
      updateDisplay();
    };
    const blur = () => setBackgroundCleared(false);
    updateFullscreen();
    updateVisibility();
    document.addEventListener("fullscreenchange", updateFullscreen);
    document.addEventListener("visibilitychange", updateVisibility);
    window.addEventListener("blur", blur);
    window.addEventListener("resize", updateDisplay);
    const screenTarget = window.screen as Screen & Partial<EventTarget>;
    screenTarget.addEventListener?.("change", updateDisplay);
    return () => {
      alive.current = false;
      document.removeEventListener("fullscreenchange", updateFullscreen);
      document.removeEventListener("visibilitychange", updateVisibility);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", updateDisplay);
      screenTarget.removeEventListener?.("change", updateDisplay);
    };
  }, []);

  useEffect(() => {
    const observed = details.current;
    const status = permission.current;
    const update = () => setDisplay(currentDisplay());
    observed?.addEventListener("screenschange", update);
    status?.addEventListener("change", update);
    return () => {
      observed?.removeEventListener("screenschange", update);
      status?.removeEventListener("change", update);
    };
  }, [display]);

  async function checkDisplays() {
    if (busy.current) return;
    busy.current = true;
    details.current = null;
    permission.current = null;
    setDisplay("checking");
    setSingleDisplayConfirmed(false);
    try {
      const getDetails = (window as DisplayWindow).getScreenDetails;
      if (!getDetails) {
        const extended = (window.screen as Screen & { isExtended?: boolean })
          .isExtended;
        setDisplay(extended === true ? "multiple" : "unsupported");
        return;
      }
      const result = await getDetails.call(window);
      if (!alive.current) return;
      details.current = result;
      // Permission revocation must invalidate a previously successful check.
      try {
        permission.current = await navigator.permissions.query({
          name: "window-management" as PermissionName,
        });
      } catch {
        permission.current = null;
      }
      if (alive.current) setDisplay(currentDisplay());
    } catch {
      if (alive.current) setDisplay("denied");
    } finally {
      busy.current = false;
    }
  }

  async function enterFullscreen() {
    setFullscreenError("");
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      setFullscreenError(
        "Fullscreen could not start. Allow it in your browser and try again.",
      );
    }
  }

  return {
    display,
    singleDisplayConfirmed,
    setSingleDisplayConfirmed,
    backgroundCleared,
    setBackgroundCleared,
    fullscreen,
    fullscreenSupported,
    fullscreenError,
    visible,
    checkDisplays,
    enterFullscreen,
    validateDisplay: () => {
      if (["unchecked", "checking", "denied"].includes(display)) return display;
      const result = currentDisplay();
      if (result === "multiple" || result === "denied") return result;
      return display === "unsupported" ? display : result;
    },
  };
}

export function ExamEnvironmentChecks({
  environment,
  fullscreenRequired,
}: {
  environment: ReturnType<typeof useExamEnvironment>;
  fullscreenRequired: boolean;
}) {
  const e = environment;
  const labels: Record<DisplayCheck, string> = {
    unchecked: "Not checked",
    checking: "Checking…",
    single: "One display detected",
    multiple:
      "Multiple displays detected — disconnect extra displays and check again.",
    denied:
      "Display permission was denied or the check failed. Allow window management in site settings and retry.",
    unsupported:
      "This browser cannot verify connected displays. Confirm below or use a supported desktop browser for automatic checks.",
  };
  return (
    <section className="exam-environment" aria-label="Exam environment checks">
      <h3>Prepare your exam space</h3>
      <div className="environment-check">
        <Monitor size={18} aria-hidden="true" />
        <div>
          <b>Single display</b>
          <p role="status">{labels[e.display]}</p>
          <button
            type="button"
            className="button secondary small"
            disabled={e.display === "checking"}
            onClick={() => void e.checkDisplays()}
          >
            Check displays
          </button>
        </div>
      </div>
      {e.display === "unsupported" && (
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={e.singleDisplayConfirmed}
            onChange={(event) =>
              e.setSingleDisplayConfirmed(event.target.checked)
            }
          />
          <span>
            I confirm I am using only one display. Automatic verification is
            unavailable.
          </span>
        </label>
      )}
      {fullscreenRequired && (
        <div className="environment-check">
          <Maximize2 size={18} aria-hidden="true" />
          <div>
            <b>Fullscreen</b>{" "}
            <Badge tone={e.fullscreen ? "green" : "orange"}>
              {e.fullscreen ? "Active" : "Required"}
            </Badge>
            <p>Enter fullscreen after completing the permission checks.</p>
            {!e.fullscreen && e.fullscreenSupported && (
              <button
                type="button"
                className="button secondary small"
                onClick={() => void e.enterFullscreen()}
              >
                Enter fullscreen
              </button>
            )}
            {!e.fullscreenSupported && (
              <p role="alert">
                Required fullscreen is unavailable. Use a supported desktop or
                Android browser, or contact your teacher.
              </p>
            )}
            {e.fullscreenError && <p role="alert">{e.fullscreenError}</p>}
          </div>
        </div>
      )}
      <div className="environment-check">
        <ShieldCheck size={18} aria-hidden="true" />
        <div>
          <b>Close background activity</b>
          <p>
            Close other tabs, apps, chat and screen-sharing tools. Pause
            downloads and turn on Do Not Disturb.
          </p>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={e.backgroundCleared}
              onChange={(event) => e.setBackgroundCleared(event.target.checked)}
            />
            <span>
              I have closed other activity and am ready to stay on this exam
              page.
            </span>
          </label>
        </div>
      </div>
      <p className="field-help">
        Your browser cannot close or inspect other apps. Display checks detect
        supported extended displays; mirrored or hidden hardware may not be
        detected. Leaving this page resets your background-activity
        confirmation.
      </p>
    </section>
  );
}
