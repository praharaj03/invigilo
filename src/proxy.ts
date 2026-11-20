import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
const enabled =
  process.env.NEXT_PUBLIC_DEMO_MODE !== "true" &&
  !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
export default enabled
  ? clerkMiddleware()
  : function proxy() {
      return NextResponse.next();
    };
export const config = {
  matcher: [
    "/((?!_next|vendor/mediapipe/|vision-worker\\.js|.*\\.(?:svg|png|jpg|jpeg|webp|ico|woff2)).*)",
    "/(api|trpc)(.*)",
  ],
};
