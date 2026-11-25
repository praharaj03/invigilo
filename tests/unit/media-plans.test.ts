import { describe, it, expect } from "vitest";
import { hasPro, type SubscriptionRecord } from "../../src/lib/billing";
import { newExam, newQuestion } from "../../src/lib/exam-defaults";
import { examSchema } from "../../src/lib/validation";
import { totalPoints } from "../../src/lib/types";
import { codeFingerprint, codeSimilarity } from "../../src/lib/code-review";
import Stripe from "stripe";
describe("Pro recording entitlement", () => {
  const sub: SubscriptionRecord = {
    userId: "teacher",
    customerId: "cus_test",
    subscriptionId: "sub_test",
    source: "stripe",
    priceId: "price_pro",
    status: "active",
    currentPeriodEnd: "2030-01-01T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  };
  it("requires an active, current, matching Stripe subscription", () => {
    expect(hasPro(sub, "price_pro", 1000)).toBe(true);
    expect(hasPro(sub, ["price_monthly", "price_pro"], 1000)).toBe(true);
    expect(hasPro({ ...sub, riskHold: true }, ["price_pro"], 1000)).toBe(false);
    for (const status of [
      "trialing",
      "past_due",
      "canceled",
      "incomplete",
      "unpaid",
    ])
      expect(hasPro({ ...sub, status }, "price_pro", 1000)).toBe(false);
    expect(hasPro(sub, "price_other", 1000)).toBe(false);
    expect(hasPro(sub, "", 1000)).toBe(false);
    expect(hasPro(null, "price_pro", 1000)).toBe(false);
    expect(hasPro(sub, "price_pro", Date.parse("2031-01-01T00:00:00Z"))).toBe(
      false,
    );
  });
  it("accepts authentic Stripe signatures and rejects tampering", () => {
    const stripe = new Stripe(["sk", "test", "unit"].join("_"));
    const secret = "unit-only-signing-secret";
    const payload = JSON.stringify({
      id: "evt_test",
      type: "customer.subscription.updated",
      data: { object: {} },
    });
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret,
    });
    expect(stripe.webhooks.constructEvent(payload, signature, secret).id).toBe(
      "evt_test",
    );
    expect(() =>
      stripe.webhooks.constructEvent(payload + " ", signature, secret),
    ).toThrow();
  });
});
describe("explicit marks and final scheduling", () => {
  const base = () => ({
    ...newExam("Teacher"),
    title: "Science exam",
    subject: "Science",
    questions: [{ ...newQuestion(), prompt: "Explain", points: 3 }],
  });
  it("leaves new marks and timing unset, and rejects a zero-mark question", () => {
    expect(newQuestion().points).toBe(0);
    expect(newExam().startsAt).toBe("");
    expect(newExam().duration).toBe(0);
    expect(
      examSchema.safeParse({
        ...base(),
        questions: [{ ...base().questions[0], points: 0 }],
      }).success,
    ).toBe(false);
  });
  it("saves an unscheduled draft and requires a complete published schedule", () => {
    expect(examSchema.safeParse(base()).success).toBe(true);
    expect(
      examSchema.safeParse({ ...base(), status: "published" }).success,
    ).toBe(false);
    expect(
      examSchema.safeParse({
        ...base(),
        status: "published",
        duration: 20,
        startsAt: new Date(Date.now() + 60000).toISOString(),
        endsAt: new Date(Date.now() + 3600000).toISOString(),
      }).success,
    ).toBe(true);
  });
  it("totals individual marks and requires camera for recording", () => {
    expect(
      totalPoints({
        questions: [
          { ...newQuestion(), points: 2 },
          { ...newQuestion(), points: 7.5 },
        ],
      }),
    ).toBe(9.5);
    expect(
      examSchema.safeParse({
        ...base(),
        monitoring: { ...base().monitoring!, camera: false, recording: true },
      }).success,
    ).toBe(false);
  });
});
describe("code similarity review", () => {
  const code =
    "function total(values) { let result = 0; for (let i = 0; i < values.length; i++) { result = result + values[i]; } return result; }";
  it("identifies structural similarity after identifier changes", () => {
    const renamed = code
      .replaceAll("total", "sum")
      .replaceAll("values", "items")
      .replaceAll("result", "answer");
    expect(
      codeSimilarity(codeFingerprint(code), codeFingerprint(renamed)),
    ).toBe(100);
  });
  it("does not assign similarity for tiny answers or label it as AI probability", () => {
    expect(
      codeSimilarity(codeFingerprint("return 1"), codeFingerprint("return 1")),
    ).toBeNull();
    expect(codeFingerprint(code).tokens).toBeGreaterThan(30);
  });
});
