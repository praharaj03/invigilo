"use client";
import { useMemo, useState } from "react";
import { loadStripe, type Appearance } from "@stripe/stripe-js";
import {
  CheckoutElementsProvider,
  PaymentElement as CheckoutPaymentElement,
  BillingAddressElement,
  TaxIdElement,
  useCheckoutElements,
} from "@stripe/react-stripe-js/checkout";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { Check, LockKeyhole, ShieldCheck, ArrowLeft } from "lucide-react";
import type { BillingFormSession, BillingPrice } from "@/lib/billing";
import { api } from "@/lib/client";
import { LoadingIndicator } from "./loading-indicator";

const appearance: Appearance = {
  theme: "stripe",
  variables: {
    colorPrimary: "#6d57e8",
    colorText: "#242637",
    colorTextSecondary: "#7b7e90",
    colorDanger: "#ba3b42",
    colorBackground: "#ffffff",
    borderRadius: "9px",
    fontFamily: '"DM Sans", "Segoe UI", sans-serif',
    fontSizeBase: "15px",
    spacingUnit: "4px",
  },
  rules: {
    ".Input": {
      border: "1px solid #dee0eb",
      boxShadow: "none",
      padding: "12px",
    },
    ".Input:focus": {
      borderColor: "#6d57e8",
      boxShadow: "0 0 0 3px #6d57e815",
    },
    ".Label": { fontWeight: "600", color: "#53566c" },
    ".Tab": { border: "1px solid #e9eaf1", boxShadow: "none" },
    ".Tab--selected": { borderColor: "#6d57e8", backgroundColor: "#f0edff" },
  },
};

export default function BillingPaymentForm({
  session,
  price,
  email,
  name,
  complete,
  close,
}: {
  session: BillingFormSession;
  price?: BillingPrice;
  email: string;
  name: string;
  complete: () => Promise<void>;
  close: () => void;
}) {
  const stripe = useMemo(
    () =>
      loadStripe(session.publishableKey, {
        developerTools: { assistant: { enabled: false } },
      }),
    [session.publishableKey],
  );
  const [busy, setBusy] = useState(false);
  const setup = session.kind === "payment-method";
  const formProps = { session, complete, setBusy, email, name };
  return (
    <section
      className="billing-checkout panel"
      aria-label={setup ? "Update payment method" : "Recording checkout"}
    >
      <div className="checkout-intro">
        <button className="text-link" onClick={close} disabled={busy}>
          <ArrowLeft size={16} /> Back to plans
        </button>
        <span className="checkout-emblem">
          <ShieldCheck size={30} />
        </span>
        <span className="kicker">
          {setup ? "YOUR BILLING DETAILS" : "INVIGILO PRO"}
        </span>
        <h2>
          {setup
            ? "Keep your next payment simple."
            : "Keep the moments that matter."}
        </h2>
        <p>
          {setup
            ? "Save a payment method for future subscription payments. This step does not charge you or retry an unpaid invoice."
            : "Save exam recordings privately, then review them alongside each student's work."}
        </p>
        {!setup && price && (
          <p className="checkout-plan-price">
            {new Intl.NumberFormat("en", {
              style: "currency",
              currency: price.currency,
            }).format(price.amount / 100)}
            <small> / {price.interval}</small>
          </p>
        )}
        <ul className="checkout-benefits">
          {(setup
            ? [
                "Secure payment details",
                "Your subscription stays in your account",
                "No payment details stored by Invigilo",
              ]
            : [
                "Private video and optional audio",
                "Playback beside each submission",
                "Students always take exams free",
              ]
          ).map((text) => (
            <li key={text}>
              <Check size={17} /> {text}
            </li>
          ))}
        </ul>
      </div>
      <div className="checkout-form-panel">
        <h3>{setup ? "New payment method" : "Complete your subscription"}</h3>
        <p className="field-help">{email}</p>
        {session.confirmedSetupIntentId ? (
          <ConfirmedSetup {...formProps} />
        ) : setup ? (
          <Elements
            stripe={stripe}
            options={{
              clientSecret: session.clientSecret,
              appearance,
              loader: "never",
            }}
          >
            <SetupForm {...formProps} />
          </Elements>
        ) : (
          <CheckoutElementsProvider
            stripe={stripe}
            options={{
              clientSecret: session.clientSecret,
              elementsOptions: { appearance, loader: "never" },
            }}
          >
            <SubscriptionForm {...formProps} />
          </CheckoutElementsProvider>
        )}
        <p className="checkout-security">
          <LockKeyhole size={14} /> Encrypted payment details go directly to
          Stripe.
        </p>
      </div>
    </section>
  );
}

type FormProps = {
  session: BillingFormSession;
  email: string;
  name: string;
  complete: () => Promise<void>;
  setBusy: (busy: boolean) => void;
};
function SubscriptionForm({ session, complete, setBusy, email }: FormProps) {
  const state = useCheckoutElements();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [ready, setReady] = useState(false);
  const [consent, setConsent] = useState(false);
  if (state.type === "loading")
    return <LoadingIndicator label="Preparing your secure checkout…" />;
  if (state.type === "error")
    return (
      <p className="callout warning" role="alert">
        {state.error.message}
      </p>
    );
  const checkout = state.checkout;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting || !consent) return;
    setSubmitting(true);
    setBusy(true);
    setError("");
    try {
      const result = await checkout.confirm({ redirect: "if_required" });
      if (result.type === "error") throw new Error(result.error.message);
      await complete();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
      setBusy(false);
    }
  }
  return (
    <form
      className="custom-payment-form"
      onSubmit={(event) => void submit(event)}
      aria-busy={submitting}
    >
      <div className="payment-field-wrap">
        {!ready && !error && (
          <div className="payment-field-loader">
            <LoadingIndicator label="Loading payment options…" />
          </div>
        )}
        <CheckoutPaymentElement
          className="billing-payment-element"
          options={{ layout: "tabs", paymentMethodOrder: ["card"] }}
          onReady={() => setReady(true)}
          onLoadError={() =>
            setError(
              "Payment fields could not load. Check your connection and reopen checkout.",
            )
          }
        />
      </div>
      {session.taxEnabled && (
        <>
          <BillingAddressElement />
          <TaxIdElement options={{}} />
        </>
      )}
      <div className="checkout-totals">
        <p>
          <span>Subtotal</span>
          <b>{checkout.total.subtotal.amount}</b>
        </p>
        {session.taxEnabled && (
          <p>
            <span>Tax</span>
            <b>
              {checkout.tax.status === "ready"
                ? checkout.total.taxExclusive.amount
                : "Calculated after billing address"}
            </b>
          </p>
        )}
        <p className="checkout-total">
          <span>Due today</span>
          <strong>{checkout.total.total.amount}</strong>
        </p>
      </div>
      <label className="checkout-consent">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          required
        />
        <span>
          I agree to a recurring subscription at the selected interval until I
          cancel. I can stop renewal from my Invigilo billing page.
        </span>
      </label>
      {error && (
        <p className="callout warning" role="alert">
          {error}
        </p>
      )}
      <button
        className="button primary large checkout-submit"
        disabled={!ready || !consent || submitting || !checkout.canConfirm}
        type="submit"
      >
        {submitting
          ? "Confirming payment…"
          : `Subscribe · ${checkout.total.total.amount}`}
      </button>
      <p className="field-help">
        Recording activates after payment confirmation. Bank verification may
        open separately.
      </p>
    </form>
  );
}

function SetupForm({ session, complete, setBusy, email, name }: FormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<string>();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || !consent || submitting) return;
    setSubmitting(true);
    setBusy(true);
    setError("");
    try {
      let id = confirmed;
      if (!id) {
        const result = await stripe.confirmSetup({
          elements,
          confirmParams: { return_url: session.returnUrl },
          redirect: "if_required",
        });
        if (result.error)
          throw new Error(
            result.error.message ||
              "Your payment method could not be confirmed.",
          );
        id = result.setupIntent?.id;
        if (!id) throw new Error("Payment verification is still pending.");
        setConfirmed(id);
      }
      await api("/api/billing/payment-method-save", "POST", {
        setupIntentId: id,
      });
      await complete();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
      setBusy(false);
    }
  }
  return (
    <form
      className="custom-payment-form"
      onSubmit={(event) => void submit(event)}
      aria-busy={submitting}
    >
      <div className="payment-field-wrap">
        {!ready && !error && (
          <div className="payment-field-loader">
            <LoadingIndicator label="Preparing secure payment fields…" />
          </div>
        )}
        <PaymentElement
          className="billing-payment-element"
          options={{
            layout: "tabs",
            paymentMethodOrder: ["card"],
            defaultValues: { billingDetails: { name, email } },
          }}
          onReady={() => setReady(true)}
          onLoadError={() =>
            setError(
              "Payment fields could not load. Check your connection and retry.",
            )
          }
        />
      </div>
      <label className="checkout-consent">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          required
        />
        <span>
          I authorize this payment method to be saved and used for my future
          subscription payments.
        </span>
      </label>
      {error && (
        <p className="callout warning" role="alert">
          {error}
        </p>
      )}
      <button
        className="button primary large checkout-submit"
        disabled={!stripe || !ready || !consent || submitting}
        type="submit"
      >
        {submitting ? "Saving payment method…" : "Save payment method"}
      </button>
    </form>
  );
}

function ConfirmedSetup({ session, complete, setBusy }: FormProps) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    setBusy(true);
    setError("");
    try {
      await api("/api/billing/payment-method-save", "POST", {
        setupIntentId: session.confirmedSetupIntentId,
      });
      await complete();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }
  return (
    <div className="custom-payment-form">
      <p>Your payment method is verified. Save it for future renewals.</p>
      {error && (
        <p role="alert" className="callout warning">
          {error}
        </p>
      )}
      <button
        className="button primary"
        disabled={saving}
        onClick={() => void save()}
      >
        {saving ? "Saving…" : "Save confirmed payment method"}
      </button>
    </div>
  );
}
