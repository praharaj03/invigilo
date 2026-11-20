import "server-only";
import { auth, currentUser } from "@clerk/nextjs/server";
import { db } from "./db";
import { DEMO } from "./config";
import type { Profile } from "./types";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function identity() {
  if (DEMO)
    throw new ApiError(
      503,
      "Demo mode uses browser storage only. Live APIs are disabled.",
    );
  if (!process.env.CLERK_SECRET_KEY)
    throw new ApiError(503, "Clerk is not configured.");
  const { userId } = await auth();
  if (!userId) throw new ApiError(401, "Sign in to continue.");
  return userId;
}
export async function profile(role?: Profile["role"]) {
  const id = await identity();
  const user = await (
    await db()
  )
    .collection<Profile>("profiles")
    .findOne({ id }, { projection: { _id: 0 } });
  if (!user)
    throw new ApiError(
      409,
      "Choose your role to finish setting up your account.",
    );
  if (role && user.role !== role)
    throw new ApiError(403, `A ${role} account is required.`);
  return user;
}
export async function clerkDetails() {
  const user = await currentUser();
  if (!user) throw new ApiError(401, "Sign in to continue.");
  const email = user.emailAddresses.find(
    (e) => e.id === user.primaryEmailAddressId,
  );
  if (!email || email.verification?.status !== "verified")
    throw new ApiError(
      403,
      "Verify your email address in Clerk before continuing.",
    );
  const customName =
    typeof user.unsafeMetadata.displayName === "string"
      ? user.unsafeMetadata.displayName.trim().slice(0, 100)
      : "";
  return {
    name: user.fullName || user.firstName || customName || "Member",
    email: email.emailAddress,
  };
}
