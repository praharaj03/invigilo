"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { DEMO } from "@/lib/config";
import { useApp } from "./providers";
import { Shell } from "./shell";
import { Spinner } from "./ui";
export function BillingPage() {
  const { user, toast } = useApp();
  const [plan, setPlan] = useState<{
    pro: boolean;
    configured: boolean;
    status: string;
    currentPeriodEnd?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (user?.role === "teacher" && !DEMO)
      try {
        setPlan(await api("/api/billing"));
      } catch (err) {
        toast((err as Error).message, true);
      }
  }, [user?.role, toast]);
  useEffect(() => {
    void load();
  }, [load]);
  async function open(type: "checkout" | "portal") {
    setBusy(true);
    try {
      const result = await api<{ url: string }>(`/api/billing/${type}`, "POST");
      if (!result.url)
        throw new Error("Stripe did not return a checkout link.");
      window.location.assign(result.url);
    } catch (err) {
      toast((err as Error).message, true);
      setBusy(false);
    }
  }
  return (
    <Shell active="billing">
      <div className="page-heading">
        <div>
          <span className="kicker">YOUR CLASSROOM, YOUR PLAN</span>
          <h1>Invigilo Pro.</h1>
          <p>
            Save camera sessions privately and review them against each student.
          </p>
        </div>
      </div>
      {user?.role !== "teacher" ? (
        <div className="panel">Pro subscriptions are for teacher accounts.</div>
      ) : (
        <div className="panel billing-card">
          <h2>
            {plan?.pro
              ? "Your Pro plan is active"
              : "Private session recording"}
          </h2>
          <p>
            Free exams can use a local camera preview and visual review signals.
            Saving video clips to private Blob storage requires an active Pro
            subscription.
          </p>
          <ul>
            <li>Enable saved video for individual exams.</li>
            <li>
              Review ordered video clips beside each student's submission.
            </li>
            <li>
              Clear student consent and separate recording/preview indicators.
            </li>
          </ul>
          {!DEMO && !plan ? (
            <Spinner />
          ) : (
            <>
              <p className="muted">
                Status: {plan?.status || "Demo — billing unavailable"}
              </p>
              {!plan?.configured && (
                <div className="callout">
                  Checkout is not available yet. The site owner must configure
                  the Stripe keys, recurring Pro price and signed webhook.
                </div>
              )}
              <div className="button-row">
                <button
                  className="button primary"
                  disabled={busy || !plan?.configured || plan?.pro}
                  onClick={() => open("checkout")}
                >
                  {plan?.pro ? "Pro active" : "Continue to Stripe checkout"}
                </button>
                <button
                  className="button secondary"
                  disabled={
                    busy || !plan?.configured || plan?.status === "free"
                  }
                  onClick={() => open("portal")}
                >
                  Manage subscription
                </button>
                <button className="text-link" onClick={load}>
                  Refresh plan status
                </button>
              </div>
              <p className="field-help">
                Checkout alone does not activate Pro. Access is granted after
                Stripe confirms an active subscription through its signed
                webhook. Set pricing in Stripe before enabling checkout.
              </p>
            </>
          )}
        </div>
      )}
    </Shell>
  );
}
