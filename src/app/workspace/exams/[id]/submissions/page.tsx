import { Grading } from "@/components/grading";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <Grading id={(await params).id} />;
}
