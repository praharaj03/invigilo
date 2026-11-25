"use client";
import { useCallback, useEffect, useState } from "react";
import { api, dateLabel } from "@/lib/client";
import type { BillingPlan, BillingInvoice } from "@/lib/billing";
import { DEMO } from "@/lib/config";
import { useApp } from "./providers";
import { Shell } from "./shell";
import { Spinner } from "./ui";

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
  const load = useCallback(
    async (refresh = false) => {
      if (user?.role !== "teacher" || DEMO) return;
      setError("");
      try {
        if (refresh) await api("/api/billing/refresh", "POST");
        setPlan(await api("/api/billing"));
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
    void load(
      new URLSearchParams(window.location.search).get("checkout") ===
        "complete",
    );
  }, [load]);
  async function open(type: "checkout" | "portal") {
    setBusy(true);
    try {
      const result = await api<{ url: string }>(
        "/api/billing/" + type,
        "POST",
        type === "checkout" ? { interval } : undefined,
      );
      if (!result.url)
        throw new Error("Billing did not return a link. Please retry.");
      window.location.assign(result.url);
    } catch (err) {
      toast((err as Error).message, true);
      setBusy(false);
    }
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
          {!plan && !DEMO && !error ? (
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
                    Current paid period ends {dateLabel(plan.currentPeriodEnd)}.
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
                    {plan?.pro ? "Recording active" : "Subscribe for recording"}
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy || !plan?.canManage || !plan.configured}
                    onClick={() => void open("portal")}
                  >
                    Manage subscription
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
                      ? "Prices are before applicable tax. Stripe shows the final total before payment."
                      : "Tax collection is not enabled yet. The site owner must finish tax setup before launch."}
                  </p>
                )}
              </section>
            </div>
          )}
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
                          {invoice.hostedUrl && (
                            <a
                              className="text-link"
                              href={invoice.hostedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              View invoice
                            </a>
                          )}{" "}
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
        </>
      )}
    </Shell>
  );
}
