import { JoinExam } from "@/components/join-exam";
export default async function Page({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return <JoinExam code={(await params).code.toUpperCase()} />;
}
