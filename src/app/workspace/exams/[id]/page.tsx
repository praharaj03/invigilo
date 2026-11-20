import { ExamEditor } from "@/components/exam-editor";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ExamEditor id={(await params).id} />;
}
