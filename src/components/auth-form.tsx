"use client";
import Link from "next/link";
import { useAuth, useSignIn, useSignUp } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CLERK_ENABLED, DEMO } from "@/lib/config";
import { authErrorMessage } from "@/lib/auth-errors";
import { Logo, Spinner } from "./ui";
import { AuthVerification } from "./auth-verification";
export function AuthForm({ signup = false }: { signup?: boolean }) {
  return (
    <div className="custom-auth">
      <aside className="auth-story">
        <Logo light />
        <div>
          <span className="auth-story-eyebrow">
            <Sparkles size={16} /> A better space for assessment
          </span>
          <h1>
            Good exams.
            <br />
            <span>Fair chances.</span>
          </h1>
          <p>
            A thoughtful question. A focused mind.
            <br />A little more room to show what you know.
          </p>
          <div className="auth-story-points">
            <span>
              <Check size={17} /> Create exams, your way
            </span>
            <span>
              <Check size={17} /> A focused space on every screen
            </span>
            <span>
              <Check size={17} /> Progress you can see
            </span>
          </div>
        </div>
        <small>Made for educators & curious minds.</small>
        <div className="auth-decoration">✦</div>
      </aside>
      <main className="auth-form-side">
        <div className="auth-mobile-logo">
          <Logo />
        </div>
        <Link className="auth-back" href="/">
          Back to home
        </Link>
        {CLERK_ENABLED ? (
          <LiveAuth signup={signup} />
        ) : (
          <div className="auth-form-inner">
            <span className="feature-icon purple">
              <BookOpen />
            </span>
            <h1>{signup ? "Make room for better exams." : "Welcome back."}</h1>
            <p>
              Explore the demo while your live services are being connected.
            </p>
            <Link className="button primary full" href="/workspace">
              Open demo workspace
            </Link>
          </div>
        )}
        <div className="auth-form-footer">
          <ShieldCheck size={15} />
          Your classroom, your control.
          <Link href="/help#security">Privacy & security</Link>
        </div>
      </main>
    </div>
  );
}
type AuthStep =
  | "credentials"
  | "verify_signup"
  | "verify_signin"
  | "mfa"
  | "reset_email"
  | "reset_code"
  | "new_password";
function LiveAuth({ signup }: { signup: boolean }) {
  const {
    signIn,
    errors: signInErrors,
    fetchStatus: signInFetch,
  } = useSignIn();
  const {
    signUp,
    errors: signUpErrors,
    fetchStatus: signUpFetch,
  } = useSignUp();
  const { isSignedIn, isLoaded } = useAuth();
  const [step, setStep] = useState<AuthStep>("credentials");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mfaType, setMfaType] = useState<"email" | "totp" | "backup">("email");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const pendingVerification = useRef<{
    resolve: () => void;
    reject: (error: Error) => void;
  } | null>(null);
  const router = useRouter();
  const search = useSearchParams();
  const rawRedirect = search.get("redirect_url") || "/workspace";
  const redirect =
    rawRedirect.startsWith("/") &&
    !rawRedirect.startsWith("//") &&
    !rawRedirect.startsWith("/sign-")
      ? rawRedirect
      : "/workspace";
  useEffect(() => {
    if (isLoaded && isSignedIn) router.replace(redirect);
  }, [isLoaded, isSignedIn, redirect, router]);
  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown((n) => n - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);
  useEffect(
    () => () => {
      pendingVerification.current?.reject(
        new Error("Verification was interrupted."),
      );
      pendingVerification.current = null;
    },
    [],
  );
  const check = async (result: {
    error: { longMessage?: string; message?: string } | null;
  }) => {
    if (result.error) throw new Error(authErrorMessage(result.error));
    const resource = signup ? signUp : signIn;
    if (resource.protectCheck)
      await new Promise<void>((resolve, reject) => {
        pendingVerification.current = { resolve, reject };
        setVerifying(true);
      });
  };
  async function complete(kind: "signin" | "signup") {
    const resource = kind === "signup" ? signUp : signIn;
    await check(
      await resource.finalize({
        navigate: ({ session, decorateUrl }) => {
          if (session?.currentTask) {
            setError(
              "Your account requires an additional organization or session step. Ask the site owner to review Clerk session task settings.",
            );
            return;
          }
          window.location.assign(decorateUrl(redirect));
        },
      }),
    );
  }
  async function afterSignIn() {
    if (signIn.status === "complete") {
      await complete("signin");
      return;
    }
    if (signIn.status === "needs_second_factor") {
      if (
        signIn.supportedSecondFactors?.some((f) => f.strategy === "email_code")
      ) {
        await check(await signIn.mfa.sendEmailCode());
        setMfaType("email");
        setCooldown(30);
      } else if (
        signIn.supportedSecondFactors?.some((f) => f.strategy === "totp")
      )
        setMfaType("totp");
      else setMfaType("backup");
      setStep("mfa");
      return;
    }
    if (signIn.status === "needs_new_password") {
      setStep("new_password");
      setPassword("");
      return;
    }
    if (signIn.status === "needs_first_factor") {
      await check(await signIn.emailCode.sendCode({ emailAddress: email }));
      setStep("verify_signin");
      setCooldown(30);
      return;
    }
    throw new Error(
      "Additional account verification is needed. Check your Clerk authentication settings.",
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (step === "credentials" && signup) {
        await check(
          await signUp.password({
            emailAddress: email,
            password,
            unsafeMetadata: { displayName: name.trim() },
          }),
        );
        if (signUp.status === "complete") await complete("signup");
        else {
          if (signUp.missingFields.length)
            throw new Error(
              `Account setup needs these fields enabled in this form: ${signUp.missingFields.join(", ")}. Configure Clerk for email/password sign-up with name optional.`,
            );
          await check(await signUp.verifications.sendEmailCode());
          setStep("verify_signup");
          setCooldown(30);
          setPassword("");
        }
      } else if (step === "credentials") {
        await check(await signIn.password({ emailAddress: email, password }));
        await afterSignIn();
        setPassword("");
      } else if (step === "verify_signup") {
        await check(await signUp.verifications.verifyEmailCode({ code }));
        if (signUp.status === "complete") await complete("signup");
        else
          throw new Error(
            "Your account needs additional information. Check the sign-up settings in Clerk.",
          );
      } else if (step === "verify_signin") {
        await check(await signIn.emailCode.verifyCode({ code }));
        await afterSignIn();
      } else if (step === "mfa") {
        await check(
          await (mfaType === "email"
            ? signIn.mfa.verifyEmailCode({ code })
            : mfaType === "totp"
              ? signIn.mfa.verifyTOTP({ code })
              : signIn.mfa.verifyBackupCode({ code })),
        );
        await afterSignIn();
      } else if (step === "reset_email") {
        await check(await signIn.create({ identifier: email }));
        await check(await signIn.resetPasswordEmailCode.sendCode());
        setStep("reset_code");
        setCooldown(30);
      } else if (step === "reset_code") {
        await check(await signIn.resetPasswordEmailCode.verifyCode({ code }));
        setStep("new_password");
        setPassword("");
      } else if (step === "new_password") {
        await check(
          await signIn.resetPasswordEmailCode.submitPassword({
            password,
            signOutOfOtherSessions: true,
          }),
        );
        await afterSignIn();
      }
    } catch (e) {
      setError((e as Error).message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setBusy(true);
    setError("");
    try {
      await check(
        await (step === "verify_signup"
          ? signUp.verifications.sendEmailCode()
          : step === "mfa"
            ? signIn.mfa.sendEmailCode()
            : step === "reset_code"
              ? signIn.resetPasswordEmailCode.sendCode()
              : signIn.emailCode.sendCode({ emailAddress: email })),
      );
      setCooldown(30);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!isLoaded || isSignedIn) return <Spinner />;
  if (verifying)
    return (
      <AuthVerification
        resource={signup ? signUp : signIn}
        signup={signup}
        onResolved={() => {
          const pending = pendingVerification.current;
          pendingVerification.current = null;
          setVerifying(false);
          pending?.resolve();
        }}
        onCancel={() => {
          const pending = pendingVerification.current;
          pendingVerification.current = null;
          setVerifying(false);
          pending?.reject(
            new Error(
              "Verification wasn’t completed. Please try again when you’re ready.",
            ),
          );
        }}
      />
    );
  const codeStep = [
    "verify_signup",
    "verify_signin",
    "mfa",
    "reset_code",
  ].includes(step);
  const reset = step.startsWith("reset") || step === "new_password";
  const disabled =
    busy || signInFetch === "fetching" || signUpFetch === "fetching";
  const passwordError = (signup ? signUpErrors : signInErrors).fields.password;
  const emailError = signup
    ? signUpErrors.fields.emailAddress
    : signInErrors.fields.identifier;
  const codeError = (signup ? signUpErrors : signInErrors).fields.code;
  return (
    <div className="auth-form-inner">
      <span className="auth-tag">
        <span />
        {codeStep
          ? "A LITTLE EXTRA CONFIDENCE"
          : reset
            ? "LET’S GET YOU BACK IN"
            : "YOUR NEXT CHAPTER STARTS HERE"}
      </span>
      <h1>
        {codeStep
          ? mfaType === "totp" && step === "mfa"
            ? "One more security check."
            : "Check your inbox."
          : step === "new_password"
            ? "A fresh start."
            : reset
              ? "Forgot your password?"
              : signup
                ? "Make yourself at home."
                : "Good to see you again."}
      </h1>
      <p>
        {codeStep
          ? step === "mfa" && mfaType !== "email"
            ? "Enter a code from your authenticator or a saved backup code."
            : `Enter the verification code sent to ${email}.`
          : step === "new_password"
            ? "Choose a strong new password for your account."
            : reset
              ? "We’ll email you a code to reset it."
              : signup
                ? "A better exam experience starts with your account."
                : "Sign in to your classroom, connected."}
      </p>
      <form onSubmit={submit}>
        {step === "credentials" && signup && (
          <label className="field">
            <span>Your name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              placeholder="e.g. Alex Morgan"
              required
              minLength={2}
              maxLength={100}
            />
          </label>
        )}
        {(step === "credentials" || step === "reset_email") && (
          <label className="field">
            <span>Email address</span>
            <div className="auth-input">
              <Mail size={17} />
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                type="email"
                aria-label="Email address"
                aria-invalid={!!emailError}
                aria-describedby={emailError ? "auth-email-error" : undefined}
                placeholder="you@example.com"
                required
              />
            </div>
            {emailError && (
              <small className="auth-field-error" id="auth-email-error">
                {emailError.longMessage || emailError.message}
              </small>
            )}
          </label>
        )}
        {(step === "credentials" || step === "new_password") && (
          <label className="field">
            <span>{step === "new_password" ? "New password" : "Password"}</span>
            <div className="auth-input">
              <LockKeyhole size={17} />
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type={visible ? "text" : "password"}
                aria-label={
                  step === "new_password" ? "New password" : "Password"
                }
                aria-invalid={!!passwordError}
                aria-describedby={
                  passwordError
                    ? "auth-password-error"
                    : signup
                      ? "auth-password-hint"
                      : undefined
                }
                autoComplete={
                  signup || step === "new_password"
                    ? "new-password"
                    : "current-password"
                }
                placeholder={
                  signup ? "Create a strong password" : "Enter your password"
                }
                required
                minLength={signup || step === "new_password" ? 15 : 1}
                maxLength={256}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {passwordError ? (
              <small className="auth-field-error" id="auth-password-error">
                {passwordError.longMessage || passwordError.message}
              </small>
            ) : (
              signup && (
                <small className="auth-password-hint" id="auth-password-hint">
                  At least 15 characters. Avoid common or previously leaked
                  passwords.
                </small>
              )
            )}
          </label>
        )}
        {codeStep && (
          <label className="field">
            <span>
              {step === "mfa" && mfaType === "backup"
                ? "Backup code"
                : "Verification code"}
            </span>
            <input
              className="verification-code"
              aria-label={
                step === "mfa" && mfaType === "backup"
                  ? "Backup code"
                  : "Verification code"
              }
              autoComplete="one-time-code"
              aria-invalid={!!codeError}
              aria-describedby={codeError ? "auth-code-error" : undefined}
              inputMode={mfaType === "backup" ? "text" : "numeric"}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              minLength={step === "mfa" && mfaType === "backup" ? 1 : 6}
              maxLength={20}
              placeholder="Enter your code"
              autoFocus
            />
            {codeError && (
              <small className="auth-field-error" id="auth-code-error">
                {codeError.longMessage || codeError.message}
              </small>
            )}
          </label>
        )}
        {step === "credentials" && !signup && (
          <button
            type="button"
            className="text-link forgot-link"
            onClick={() => {
              setStep("reset_email");
              setError("");
            }}
          >
            Forgot password?
          </button>
        )}
        {error && (
          <div className="auth-error" role="alert">
            {authErrorMessage(signup ? signUpErrors : signInErrors, error)}
          </div>
        )}
        <div id="clerk-captcha" />
        <button className="button primary full large" disabled={disabled}>
          {disabled
            ? "Just a moment…"
            : codeStep
              ? "Verify & continue"
              : step === "new_password"
                ? "Save new password"
                : reset
                  ? "Send reset code"
                  : signup
                    ? "Create account"
                    : "Sign in"}
        </button>
      </form>
      {codeStep && (step !== "mfa" || mfaType === "email") && (
        <div className="auth-resend">
          <span>Didn’t receive a code?</span>
          <button
            className="text-link"
            disabled={disabled || cooldown > 0}
            onClick={resend}
          >
            {cooldown ? `Resend in ${cooldown}s` : "Send a new code"}
          </button>
        </div>
      )}
      {step === "mfa" && (
        <button
          className="text-link auth-switch"
          onClick={() => {
            setMfaType(mfaType === "backup" ? "totp" : "backup");
            setCode("");
          }}
        >
          Use {mfaType === "backup" ? "authenticator" : "backup"} code
        </button>
      )}
      {step === "credentials" ? (
        <p className="auth-switch">
          {signup ? "Already part of the classroom?" : "New around here?"}{" "}
          <Link
            href={`${signup ? "/sign-in" : "/sign-up"}?redirect_url=${encodeURIComponent(redirect)}`}
          >
            {signup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      ) : (
        <button
          className="text-link auth-switch"
          onClick={async () => {
            await signIn.reset();
            await signUp.reset();
            setStep("credentials");
            setError("");
            setCode("");
          }}
        >
          Back to {signup ? "sign up" : "sign in"}
        </button>
      )}
      <div className="auth-bottom-note">
        <ShieldCheck size={16} />
        <span>
          Secure sign-in. A focused space.
          <br />
          Ready for whatever comes next.
        </span>
      </div>
    </div>
  );
}
