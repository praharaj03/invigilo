export type DisplayCheck =
  "unchecked" | "checking" | "single" | "multiple" | "denied" | "unsupported";

export interface ExamReadiness {
  online: boolean;
  visible: boolean;
  backgroundCleared: boolean;
  display: DisplayCheck;
  singleDisplayConfirmed: boolean;
  fullscreenRequired: boolean;
  fullscreen: boolean;
  mediaRequired: boolean;
  mediaReady: boolean;
}

export function readyForExam(checks: ExamReadiness) {
  return (
    checks.online &&
    checks.visible &&
    checks.backgroundCleared &&
    (checks.display === "single" ||
      (checks.display === "unsupported" && checks.singleDisplayConfirmed)) &&
    (!checks.fullscreenRequired || checks.fullscreen) &&
    (!checks.mediaRequired || checks.mediaReady)
  );
}
