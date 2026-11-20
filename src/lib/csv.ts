import { totalPoints, type AttemptSummary, type Exam } from "./types";
export function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${/^[=+\-@\t\r]/.test(text) ? "'" : ""}${text.replace(/"/g, '""')}"`;
}
export const csvLine = (cells: unknown[]) =>
  cells.map(csvCell).join(",") + "\r\n";
export function csvHeader(exam: Exam) {
  return (
    "\uFEFF" +
    csvLine([
      "Student",
      "Email",
      ...exam.fields.map((f) => f.label),
      "Status",
      "Score",
      "Total",
      "Graded",
      "Remarks",
      "Violations",
      "Site rating",
      "Ease rating",
      "Site feedback",
    ])
  );
}
export function csvAttempt(exam: Exam, a: AttemptSummary) {
  return csvLine([
    a.studentName,
    a.studentEmail,
    ...exam.fields.map((f) => a.details[f.id]),
    a.status,
    a.score,
    totalPoints(exam),
    a.graded,
    a.remarks,
    a.violations.length,
    a.feedback?.rating,
    a.feedback?.ease,
    a.feedback?.comment,
  ]);
}
