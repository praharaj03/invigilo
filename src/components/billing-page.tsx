"use client";
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { api, dateLabel } from "@/lib/client";
import type {
  BillingPlan,
  BillingInvoice,
  BillingFormSession,
  BillingPrice,
} from "@/lib/billing";
import { DEMO } from "@/lib/config";
import { useApp } from "./providers";
import { Shell } from "./shell";
import { Spinner, Modal } from "./ui";
import { SubscriptionManager } from "./subscription-manager";

const BillingPaymentForm = dynamic(() => import("./billing-payment-form"), {
  ssr: false,
  loading: () => <Spinner label="Opening secure payment fields…" />,
});

function money(amount: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(
    amount / 100,
  );
}
export function BillingPage() {
  const { user, toast } = useApp();
  const [plan, setPlan] = useState<BillingPlan | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [invoices, setInvoices] = useState<BillingInvoice[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [invoicesLoaded, setInvoicesLoaded] = useState(false);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [form, setForm] = useState<{
    session: BillingFormSession;
    price?: BillingPrice;
  }>();
  const [managing, setManaging] = useState(false);
  const [viewInvoice, setViewInvoice] = useState<BillingInvoice>();
  const [message, setMessage] = useState("");
  const [returnedSetup, setReturnedSetup] = useState<string>();
  const load = useCallback(
    async (refresh = false) => {
      if (user?.role !== "teacher" || DEMO) return;
      setError("");
      try {
        if (refresh) await api("/api/billing/refresh", "POST");
        const current = await api<BillingPlan>("/api/billing");
        setPlan(current);
        if (current.pro && current.interval) setInterval(current.interval);
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [user?.id, user?.role],
  );
  useEffect(() => {
    setInvoices([]);
    setInvoicesLoaded(false);
    setAfter(null);
    setForm(undefined);
    setManaging(false);
    const url = new URL(window.location.href);
    const checkout = url.searchParams.get("checkout") === "complete";
    const setupIntentId =
      url.searchParams.get("payment_method") === "complete"
        ? url.searchParams.get("setup_intent")
        : null;
    for (const key of [
      "checkout",
      "payment_method",
      "setup_intent",
      "setup_intent_client_secret",
      "redirect_status",
    ])
      url.searchParams.delete(key);
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
    if (setupIntentId && /^seti_[A-Za-z0-9]+$/.test(setupIntentId)) {
      setReturnedSetup(setupIntentId);
      void api("/api/billing/payment-method-save", "POST", { setupIntentId })
        .then(() => {
          setReturnedSetup(undefined);
          setMessage("Payment method saved for future subscription payments.");
          return load(true);
        })
        .catch((err) => setError((err as Error).message));
    } else void load(checkout);
  }, [load]);
  async function open(type: "checkout" | "payment-method") {
    setBusy(true);
    setMessage("");
    try {
      const session = await api<BillingFormSession>(
        "/api/billing/" + type,
        "POST",
        type === "checkout" ? { interval } : undefined,
      );
      setForm({ session, price: type === "checkout" ? price : undefined });
      window.scrollTo({
        top: 0,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  async function paymentComplete() {
    const setup = form?.session.kind === "payment-method";
    setForm(undefined);
    setMessage(
      setup
        ? "Payment method saved for future subscription payments."
        : "Payment submitted. Recording activates after payment confirmation. Refresh your plan if it is still processing.",
    );
    if (setup) setManaging(true);
    await load(true);
  }
  async function loadInvoices(more = false) {
    setInvoiceBusy(true);
    try {
      const page = await api<{
        items: BillingInvoice[];
        nextAfter: string | null;
      }>(
        "/api/billing/invoices?limit=10" +
          (more && after ? "&after=" + encodeURIComponent(after) : ""),
      );
      setInvoices((previous) =>
        more ? [...previous, ...page.items] : page.items,
      );
      setAfter(page.nextAfter);
      setInvoicesLoaded(true);
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setInvoiceBusy(false);
    }
  }
  const price = plan?.prices.find((value) => value.interval === interval);
  return (
    <Shell active="billing">
      <div className="page-heading">
        <div>
          <span className="kicker">TEACHER PLANS</span>
          <h1>Pay only for saved recordings.</h1>
          <p>Core exam tools and student access stay free.</p>
        </div>
      </div>
      {user?.role !== "teacher" ? (
        <div className="panel">
          Subscriptions are for teachers. Students take exams free.
        </div>
      ) : (
        <>
          {error && (
            <div className="callout warning" role="alert">
              {error}{" "}
              <button className="text-link" onClick={() => void load()}>
                Retry
              </button>
            </div>
          )}
          {returnedSetup && (
            <button
              className="button secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("/api/billing/payment-method-save", "POST", {
                    setupIntentId: returnedSetup,
                  });
                  setReturnedSetup(undefined);
                  setMessage("Payment method saved.");
                  await load(true);
                } catch (err) {
                  toast((err as Error).message, true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Retry saving verified payment method
            </button>
          )}
          {message && (
            <p className="callout" role="status">
              {message}
            </p>
          )}
          {form && user ? (
            <BillingPaymentForm
              session={form.session}
              price={form.price}
              email={user.email}
              name={user.name}
              complete={paymentComplete}
              close={() => setForm(undefined)}
            />
          ) : !plan && !DEMO && !error ? (
            <Spinner />
          ) : (
            <div className="billing-plans">
              <section className="panel">
                <h2>Free</h2>
                <p className="billing-price">$0</p>
                <p>Everything you need to run exams.</p>
                <ul>
                  <li>Create, schedule and grade exams.</li>
                  <li>Students join and take exams free.</li>
                  <li>Device checks and local camera preview.</li>
                  <li>Focus and visual review signals.</li>
                </ul>
                <p className="field-help">
                  Camera preview stays on the student's device. Video is not
                  saved.
                </p>
              </section>
              <section className="panel">
                <h2>Pro recording</h2>
                <p className="billing-price">
                  {price
                    ? money(price.amount, price.currency)
                    : "Pricing unavailable"}
                  {price && <small> / {interval}</small>}
                </p>
                <p>Save camera sessions privately for teacher playback.</p>
                <ul>
                  <li>Enable saved video for individual exams.</li>
                  <li>Optional microphone audio with student consent.</li>
                  <li>Private clips beside each submission.</li>
                </ul>
                <div className="billing-interval" aria-label="Billing interval">
                  <button
                    className={
                      "button small " +
                      (interval === "month" ? "primary" : "secondary")
                    }
                    aria-pressed={interval === "month"}
                    disabled={busy}
                    onClick={() => setInterval("month")}
                  >
                    Monthly
                  </button>
                  <button
                    className={
                      "button small " +
                      (interval === "year" ? "primary" : "secondary")
                    }
                    aria-pressed={interval === "year"}
                    disabled={busy}
                    onClick={() => setInterval("year")}
                  >
                    Yearly
                  </button>
                </div>
                <p>
                  Status:{" "}
                  {plan?.pro ? "Recording plan active" : plan?.status || "Free"}
                </p>
                {plan?.pro && plan.currentPeriodEnd && (
                  <p className="field-help">
                    {plan.cancelAtPeriodEnd
                      ? "Renewal stopped. Recording access ends"
                      : "Current paid period ends"}{" "}
                    {dateLabel(plan.currentPeriodEnd)}.
                  </p>
                )}
                {plan?.riskHold && (
                  <div className="callout warning">
                    New saved recordings are paused while a subscription payment
                    is reviewed. Contact the site owner.
                  </div>
                )}
                <div className="button-row">
                  <button
                    className="button primary"
                    disabled={busy || !plan?.configured || !price || plan.pro}
                    onClick={() => void open("checkout")}
                  >
                    {busy
                      ? "Preparing…"
                      : plan?.pro
                        ? "Recording active"
                        : "Subscribe for recording"}
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy || !plan?.canManage || !plan.configured}
                    onClick={() => setManaging((value) => !value)}
                  >
                    {managing
                      ? "Hide subscription details"
                      : "Manage subscription"}
                  </button>
                  <button
                    className="text-link"
                    disabled={busy || !plan?.configured}
                    onClick={() => void load(true)}
                  >
                    Refresh plan status
                  </button>
                </div>
                {!plan?.configured && (
                  <p className="field-help">
                    Subscriptions are currently unavailable.
                  </p>
                )}
                <p className="field-help">
                  Only saved video requires this subscription. Existing
                  recordings remain available after cancellation. Per-attempt
                  storage limits apply.
                </p>
                {plan && (
                  <p className="field-help">
                    {plan.tax.enabled && plan.tax.ready
                      ? "Prices are before applicable tax. Your final total appears before you confirm payment."
                      : "Tax collection is not enabled yet. The site owner must finish tax setup before launch."}
                  </p>
                )}
              </section>
            </div>
          )}
          {!form && managing && (
            <SubscriptionManager
              updatePaymentMethod={() => void open("payment-method")}
              changed={() => load(true)}
            />
          )}
          {!form && (
            <section className="panel billing-invoices">
              <h2>Your invoices</h2>
              <p>Subscription invoices and payment status from Stripe.</p>
              <button
                className="button secondary small"
                disabled={invoiceBusy || !plan?.canManage || !plan.configured}
                onClick={() => void loadInvoices()}
              >
                {invoiceBusy
                  ? "Loading…"
                  : invoicesLoaded
                    ? "Refresh invoices"
                    : "View invoices"}
              </button>
              {invoicesLoaded && !invoices.length && <p>No invoices yet.</p>}
              {!!invoices.length && (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Amount paid</th>
                        <th>Documents</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((invoice) => (
                        <tr key={invoice.id}>
                          <td>{invoice.number || invoice.id}</td>
                          <td>
                            {dateLabel(
                              new Date(invoice.created * 1000).toISOString(),
                            )}
                          </td>
                          <td>{invoice.status}</td>
                          <td>{money(invoice.amountPaid, invoice.currency)}</td>
                          <td>
                            <button
                              className="text-link"
                              onClick={() => setViewInvoice(invoice)}
                            >
                              View invoice
                            </button>{" "}
                            {invoice.downloadUrl && (
                              <a
                                className="text-link"
                                href={invoice.downloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Download PDF
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {after && (
                <button
                  className="text-link"
                  disabled={invoiceBusy}
                  onClick={() => void loadInvoices(true)}
                >
                  Load more invoices
                </button>
              )}
            </section>
          )}
          {viewInvoice && (
            <Modal
              title="Invoice details"
              close={() => setViewInvoice(undefined)}
            >
              <dl className="invoice-details">
                <div>
                  <dt>Invoice</dt>
                  <dd>{viewInvoice.number || "Subscription invoice"}</dd>
                </div>
                <div>
                  <dt>Date</dt>
                  <dd>
                    {dateLabel(
                      new Date(viewInvoice.created * 1000).toISOString(),
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{viewInvoice.status}</dd>
                </div>
                <div>
                  <dt>Amount paid</dt>
                  <dd>{money(viewInvoice.amountPaid, viewInvoice.currency)}</dd>
                </div>
                <div>
                  <dt>Original amount due</dt>
                  <dd>{money(viewInvoice.amountDue, viewInvoice.currency)}</dd>
                </div>
              </dl>
              {viewInvoice.downloadUrl && (
                <a
                  className="button secondary"
                  href={viewInvoice.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Download invoice PDF
                </a>
              )}
            </Modal>
          )}
        </>
      )}
    </Shell>
  );
}
