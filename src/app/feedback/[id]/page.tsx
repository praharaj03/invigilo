import { Feedback } from "@/components/feedback";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <Feedback id={(await params).id} />;
}
