import { ExamRoom } from "@/components/exam-room";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ExamRoom id={(await params).id} />;
}
