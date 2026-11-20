export const DEMO = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
export const CLERK_ENABLED =
  !DEMO && !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
