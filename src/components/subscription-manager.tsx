"use client";
import { useCallback, useEffect, useState } from "react";
import { CreditCard, CalendarDays, ShieldCheck } from "lucide-react";
import type { BillingManagement } from "@/lib/billing";
import { api, dateLabel } from "@/lib/client";
import { Modal, Spinner } from "./ui";

export function SubscriptionManager({
  updatePaymentMethod,
  changed,
}: {
  updatePaymentMethod: () => void;
  changed: () => Promise<void>;
}) {
  const [details, setDetails] = useState<BillingManagement>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try {
      setDetails(await api("/api/billing/management"));
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function renewal(cancelAtPeriodEnd: boolean) {
    setBusy(true);
    setError("");
    try {
      await api("/api/billing/cancel", "POST", { cancelAtPeriodEnd });
      setConfirmCancel(false);
      await load();
      await changed();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const subscription = details?.subscription;
  return (
    <section
      className="panel billing-management"
      aria-label="Subscription management"
    >
      <div className="billing-section-heading">
        <div>
          <span className="kicker">YOUR ACCOUNT</span>
          <h2>You're in control.</h2>
          <p>Manage renewal and payment details here.</p>
        </div>
        <ShieldCheck size={25} />
      </div>
      {error && (
        <p className="callout warning" role="alert">
          {error}{" "}
          <button
            className="text-link"
            disabled={busy}
            onClick={() => void load()}
          >
            Retry
          </button>
        </p>
      )}
      {!details && !error ? (
        <Spinner label="Loading subscription details…" />
      ) : (
        details && (
          <div className="billing-management-grid">
            <div>
              <span className="billing-detail-icon">
                <CalendarDays size={20} />
              </span>
              <h3>Subscription renewal</h3>
              {subscription ? (
                <>
                  <p className="billing-current-price">
                    {subscription.amount === null
                      ? "Recording subscription"
                      : new Intl.NumberFormat("en", {
                          style: "currency",
                          currency: subscription.currency,
                        }).format(subscription.amount / 100)}
                    {subscription.interval && (
                      <small> / {subscription.interval}</small>
                    )}
                  </p>
                  <p>
                    {subscription.cancelAtPeriodEnd
                      ? "Renewal is stopped. Your current access ends"
                      : "Current paid period ends"}{" "}
                    {dateLabel(subscription.currentPeriodEnd)}.
                  </p>
                  <div className="button-row">
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        subscription.cancelAtPeriodEnd
                          ? void renewal(false)
                          : setConfirmCancel(true)
                      }
                    >
                      {busy
                        ? "Updating…"
                        : subscription.cancelAtPeriodEnd
                          ? "Resume renewal"
                          : "Cancel renewal"}
                    </button>
                  </div>
                  <p className="field-help">
                    To change billing interval, stop renewal and choose a new
                    interval after the current paid period ends.
                  </p>
                </>
              ) : (
                <p>
                  No renewable recording subscription. You can choose a plan
                  above.
                </p>
              )}
            </div>
            <div>
              <span className="billing-detail-icon">
                <CreditCard size={20} />
              </span>
              <h3>Payment method</h3>
              {details.paymentMethod ? (
                <>
                  <p className="billing-current-price">
                    {details.paymentMethod.label}
                    {details.paymentMethod.last4 &&
                      ` ···· ${details.paymentMethod.last4}`}
                  </p>
                  {details.paymentMethod.expiry && (
                    <p>Expires {details.paymentMethod.expiry}</p>
                  )}
                </>
              ) : (
                <p>No saved payment method yet.</p>
              )}
              <div className="button-row">
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={updatePaymentMethod}
                >
                  Update payment method
                </button>
              </div>
              <p className="field-help">
                Changes apply to future subscription payments. Existing
                recordings stay in your account.
              </p>
            </div>
          </div>
        )
      )}
      {confirmCancel && subscription && (
        <Modal
          title="Stop subscription renewal?"
          close={() => {
            if (!busy) setConfirmCancel(false);
          }}
        >
          <p>
            You can keep saving new recordings until{" "}
            {dateLabel(subscription.currentPeriodEnd)}. After that, your plan
            returns to Free. Existing recordings and core exam tools remain
            available.
          </p>
          <div className="button-row">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setConfirmCancel(false)}
            >
              Keep renewal
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={() => void renewal(true)}
            >
              {busy ? "Stopping renewal…" : "Confirm cancellation"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
