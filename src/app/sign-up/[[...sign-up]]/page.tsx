import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { Spinner } from "@/components/ui";
export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <AuthForm signup />
    </Suspense>
  );
}
