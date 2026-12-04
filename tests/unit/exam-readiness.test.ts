import { describe, expect, it } from "vitest";
import {
  readyForExam,
  type ExamReadiness,
  type DisplayCheck,
} from "../../src/lib/exam-readiness";
import { newExam } from "../../src/lib/exam-defaults";

const ready: ExamReadiness = {
  online: true,
  visible: true,
  backgroundCleared: true,
  display: "single",
  singleDisplayConfirmed: false,
  fullscreenRequired: true,
  fullscreen: true,
  mediaRequired: true,
  mediaReady: true,
};
describe("student exam entry", () => {
  it("requires every mandatory check before starting", () => {
    expect(readyForExam(ready)).toBe(true);
    for (const key of [
      "online",
      "visible",
      "backgroundCleared",
      "fullscreen",
      "mediaReady",
    ] as const)
      expect(readyForExam({ ...ready, [key]: false })).toBe(false);
  });
  it("blocks extra screens, denied permissions and incomplete checks even with confirmation", () => {
    for (const display of [
      "unchecked",
      "checking",
      "multiple",
      "denied",
    ] satisfies DisplayCheck[])
      expect(
        readyForExam({ ...ready, display, singleDisplayConfirmed: true }),
      ).toBe(false);
  });
  it("requires explicit confirmation when automatic display checks are unavailable", () => {
    expect(readyForExam({ ...ready, display: "unsupported" })).toBe(false);
    expect(
      readyForExam({
        ...ready,
        display: "unsupported",
        singleDisplayConfirmed: true,
      }),
    ).toBe(true);
  });
  it("respects teacher exemptions while retaining environment checks", () => {
    expect(
      readyForExam({
        ...ready,
        mediaRequired: false,
        mediaReady: false,
        fullscreenRequired: false,
        fullscreen: false,
      }),
    ).toBe(true);
  });
  it("defaults new exams to fullscreen and camera checks without recording", () => {
    const exam = newExam();
    expect(exam.security.fullscreen).toBe(true);
    expect(exam.monitoring?.camera).toBe(true);
    expect(exam.monitoring?.recording).toBe(false);
    expect(exam.monitoring?.recordAudio).toBe(false);
  });
});
