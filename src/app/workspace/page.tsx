import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard";
import { Spinner } from "@/components/ui";
export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Dashboard />
    </Suspense>
  );
}
