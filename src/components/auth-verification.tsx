"use client";
import { useClerk } from "@clerk/nextjs";
import type {
  SignInFutureResource,
  SignUpFutureResource,
} from "@clerk/shared/types";
import { runProtectCheck } from "@clerk/shared/internal/clerk-js/protectCheckRunner";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { authErrorMessage } from "@/lib/auth-errors";

export function AuthVerification({
  resource,
  signup,
  onResolved,
  onCancel,
}: {
  resource: SignInFutureResource | SignUpFutureResource;
  signup: boolean;
  onResolved: () => void;
  onCancel: () => void;
}) {
  const clerk = useClerk();
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef({ resource, onResolved });
  latest.current = { resource, onResolved };
  const [widgetVisible, setWidgetVisible] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const controller = new AbortController();
    let current = true;
    host.replaceChildren();
    setError("");
    setWidgetVisible(false);
    const adapter = {
      getProtectCheck: () => latest.current.resource.protectCheck,
      getResource: () => latest.current.resource,
      reload: () =>
        signup ? clerk.client.signUp.reload() : clerk.client.signIn.reload(),
      submitProtectCheck: async (params: { proofToken: string }) => {
        const result = await latest.current.resource.submitProtectCheck(params);
        if (result.error) throw result.error;
        return latest.current.resource;
      },
    };
    void (async () => {
      try {
        const expiredReloads = { current: 0 };
        for (let count = 0; count < 8 && current; count++) {
          const challenge = adapter.getProtectCheck();
          if (!challenge) {
            latest.current.onResolved();
            return;
          }
          await runProtectCheck(adapter, challenge, {
            container: host,
            signal: controller.signal,
            expiredReloads,
            setWidgetVisible: async (visible) => {
              if (current) flushSync(() => setWidgetVisible(visible));
            },
          });
        }
        if (current)
          throw new Error(
            "The security check needs a fresh attempt. Please try again.",
          );
      } catch (failure) {
        if (!current || controller.signal.aborted) return;
        setError(
          authErrorMessage(
            failure,
            "We couldn’t complete the security check. Check your connection and try again.",
          ),
        );
      }
    })();
    return () => {
      current = false;
      controller.abort();
      host.replaceChildren();
    };
  }, [clerk, signup, retry]);

  return (
    <section
      className="auth-form-inner auth-verification"
      aria-labelledby="verification-heading"
    >
      <span className="auth-tag">
        <span />
        INVIGILO SECURITY
      </span>
      <div className="verification-emblem">
        <ShieldCheck size={33} strokeWidth={1.5} />
      </div>
      <h1 id="verification-heading">
        A quick check.
        <br />
        Then you’re all set.
      </h1>
      <p>
        We’re checking this connection to keep your account safe. Your details
        stay right here.
      </p>
      <div
        className={`verification-check-area ${widgetVisible ? "has-widget" : ""}`}
      >
        {!error && !widgetVisible && (
          <div className="verification-progress" role="status">
            <LoaderCircle className="spin" size={27} />
            <b>Verifying your connection</b>
            <span>This usually takes a few moments.</span>
          </div>
        )}
        <div
          ref={container}
          className="verification-widget"
          aria-label="Security verification challenge"
        />
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <div className="verification-details">
        <span>
          <Check size={14} />
          Secure connection
        </span>
        <span>
          <ShieldCheck size={14} />
          Account protection
        </span>
      </div>
      {error && (
        <button
          className="button primary full"
          onClick={() => setRetry((value) => value + 1)}
        >
          <RefreshCw size={16} />
          Try verification again
        </button>
      )}
      <button className="text-link verification-back" onClick={onCancel}>
        Back to {signup ? "create account" : "sign in"}
      </button>
    </section>
  );
}
