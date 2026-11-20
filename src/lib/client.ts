import { DEMO } from "./config";
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  if (DEMO) {
    const { demoRequest } = await import("./demo");
    return (await demoRequest(path, method, data)) as T;
  }
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: data ? { "Content-Type": "application/json" } : undefined,
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store",
  });
  const result = await res.json();
  if (!res.ok)
    throw new Error(result.error || "Something went wrong. Try again.");
  return result as T;
}
export function clientId() {
  let id = sessionStorage.getItem("invigilo-client-id");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("invigilo-client-id", id);
  }
  return id;
}
export async function uploadFile(
  file: File,
  attemptId?: string,
  questionId?: string,
) {
  if (file.size > 3_000_000) throw new Error("Maximum file size is 3 MB.");
  if (DEMO) {
    if (file.size > 600_000)
      throw new Error(
        "Demo uploads are limited to 600 KB. Live Blob uploads support 3 MB.",
      );
    // Browser demo stores files as data URLs; live mode always uses private Blob.
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  const form = new FormData();
  form.set("file", file);
  if (attemptId) form.set("attemptId", attemptId);
  if (questionId) form.set("questionId", questionId);
  const res = await fetch("/api/files", { method: "POST", body: form });
  const value = await res.json();
  if (!res.ok) throw new Error(value.error);
  return value.url as string;
}
const dateFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
export const dateLabel = (date: string) =>
  Number.isFinite(Date.parse(date))
    ? dateFormatter.format(new Date(date))
    : "Not scheduled";
