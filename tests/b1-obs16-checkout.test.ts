import { expect, it, vi } from "vitest";
import type { ExternalPaymentState } from "@/modules/payments/application/payment-gateway";
import { canContinuePayment } from "@/modules/payments/application/payment-checkout-policy";
import { paymentAttemptStatuses } from "@/modules/payments/domain/payment";
import { paymentStatusMessage } from "@/modules/payments/presentation/payment-presenter";
import { authoritative, now, paymentRaceFixture } from "./helpers/payment-race-fixture";

const empty = (overrides: Partial<ExternalPaymentState> = {}) => authoritative({
  providerStatus: "created", providerStatusDetail: null, paymentTransactionCount: 0,
  totalPaidAmountInCents: 0n, refunds: [], ...overrides,
});
async function fixture() {
  const f = paymentRaceFixture(); await f.start();
  Object.assign(f.client.paymentAttempt.rows[0]!, { providerStatusDetail: null });
  f.gateway.getPaymentState.mockResolvedValue(empty());
  return f;
}

it("OBS-16: created/null reutiliza intento, recurso y URL incluso al continuar dos veces", async () => {
  const f = await fixture();
  const attempt = structuredClone(f.attempt), inventory = structuredClone(f.inventory);
  expect(canContinuePayment(attempt)).toBe(true);
  for (let retry = 0; retry < 2; retry++) {
    expect(await f.start()).toEqual({ attemptId: attempt.id, checkoutUrl: attempt.checkoutUrl, reused: true });
  }
  expect(f.gateway.getPaymentState).toHaveBeenCalledTimes(2);
  expect(f.gateway.getPaymentState).toHaveBeenCalledWith(attempt.providerResourceId);
  expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
  expect(f.client.paymentAttempt.rows).toHaveLength(1);
  expect(f.attempt).toEqual(attempt); expect(f.inventory).toEqual(inventory); expect(f.sales).toHaveLength(0);
});

it("OBS-16: conserva created/created y waiting_retry sin nueva creación", async () => {
  for (const [providerStatus, providerStatusDetail] of [["created", "created"], ["action_required", "waiting_retry"]]) {
    const f = await fixture(); Object.assign(f.client.paymentAttempt.rows[0]!, { providerStatus, providerStatusDetail });
    expect(await f.start()).toMatchObject({ attemptId: f.attempt.id, reused: true });
    expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
    expect(f.gateway.getPaymentState).not.toHaveBeenCalled();
    if (providerStatusDetail === "waiting_retry") expect(paymentStatusMessage(f.attempt)).toContain("El último cobro no pudo completarse");
  }
});

it("OBS-16: created/null exige cero transacciones y ausencia de evidencia financiera incierta", async () => {
  const cases: Partial<ExternalPaymentState>[] = [
    { paymentTransactionCount: 1 }, { paymentTransactionId: "payment" },
    { totalPaidAmountInCents: 1n }, { refundedAmountInCents: 1n }, { refundedAmountInCents: null },
    { refunds: [{ providerRefundId: "refund", amountInCents: 1n, status: "pending" }] },
    { approvedAt: now }, { rejectedAt: now }, { providerStatus: "processing", providerStatusDetail: "in_process" },
    { providerStatusDetail: "unknown" }, { providerStatus: "processed", providerStatusDetail: "accredited" },
  ];
  const snapshots = cases.map(overrides => empty(overrides));
  const missingCount = { ...empty() }; delete missingCount.paymentTransactionCount;
  snapshots.push(missingCount);
  for (const snapshot of snapshots) {
    const f = await fixture(); f.gateway.getPaymentState.mockResolvedValue(snapshot);
    await expect(f.start()).rejects.toThrow();
    expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1); expect(f.sales).toHaveLength(0);
  }
});

it("OBS-16: rechaza identidad, referencia, moneda e importes remotos inconsistentes", async () => {
  for (const overrides of [{ providerResourceId: "other" }, { externalReference: "other" },
    { currency: "USD" }, { totalAmountInCents: 1n }, { totalAmountInCents: null }]) {
    const f = await fixture(); f.gateway.getPaymentState.mockResolvedValue(empty(overrides));
    await expect(f.start()).rejects.toThrow(); expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
  }
});

it("OBS-16: bloquea estados terminales, revisión, procesamiento y snapshots locales incoherentes", async () => {
  const f = await fixture();
  for (const status of paymentAttemptStatuses.filter(s => !["CREATED", "PENDING"].includes(s))) {
    expect(canContinuePayment({ ...f.attempt, status })).toBe(false);
  }
  for (const overrides of [{ providerStatus: "processing", providerStatusDetail: "in_process" },
    { providerStatusDetail: "unknown" }, { checkoutUrl: null }, { approvedAt: now }, { rejectedAt: now }, { refundedAmountInCents: 1n }]) {
    const g = await fixture(); Object.assign(g.client.paymentAttempt.rows[0]!, overrides);
    await expect(g.start()).rejects.toThrow(); expect(g.gateway.getPaymentState).not.toHaveBeenCalled();
    expect(g.gateway.createCheckout).toHaveBeenCalledTimes(1);
  }
});

it("OBS-16: conserva ownership, cuenta activa, integridad local y reserva antes del GET", async () => {
  for (const change of ["owner", "customer", "expired", "released", "cancelled", "paid", "refunded", "amount", "currency", "attempt-owner"]) {
    const f = await fixture();
    if (change === "owner") f.order.customerId = "10000000-0000-4000-8000-000000000099";
    if (change === "customer") f.client.customer.rows[0]!.status = "DISABLED";
    if (change === "expired") f.order.paymentExpiresAt = now;
    if (change === "released") f.order.reservationReleasedAt = now;
    if (["cancelled", "paid", "refunded"].includes(change)) f.order.status = change.toUpperCase();
    if (change === "amount") f.order.totalInCents = 1n;
    if (change === "currency") f.order.currency = "USD";
    if (change === "attempt-owner") vi.spyOn(f.attempts, "acquireActive").mockResolvedValue({ ...f.attempt, orderId: "other" });
    await expect(f.start()).rejects.toThrow(); expect(f.gateway.getPaymentState).not.toHaveBeenCalled();
    expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
  }
});

it("OBS-16: relee pedido e intento después del GET para bloquear cambios concurrentes", async () => {
  for (const change of ["paid", "expired", "released", "owner", "amount", "approved", "review", "resource", "url"]) {
    const f = await fixture();
    f.gateway.getPaymentState.mockImplementation(async () => {
      if (change === "paid") f.order.status = "PAID";
      if (change === "expired") f.order.paymentExpiresAt = now;
      if (change === "released") f.order.reservationReleasedAt = now;
      if (change === "owner") f.order.customerId = "other";
      if (change === "amount") f.order.totalInCents = 1n;
      if (change === "approved") f.client.paymentAttempt.rows[0]!.status = "APPROVED";
      if (change === "review") f.client.paymentAttempt.rows[0]!.status = "REQUIRES_REVIEW";
      if (change === "resource") f.client.paymentAttempt.rows[0]!.providerResourceId = "other";
      if (change === "url") f.client.paymentAttempt.rows[0]!.checkoutUrl = "https://other.test";
      return empty();
    });
    await expect(f.start()).rejects.toThrow(); expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
  }
});

it("OBS-16: GET incierto falla sin POST ni sustitución del intento", async () => {
  const f = await fixture(), before = structuredClone(f.attempt);
  f.gateway.getPaymentState.mockRejectedValue(new Error("unavailable"));
  await expect(f.start()).rejects.toThrow("unavailable");
  expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1); expect(f.attempt).toEqual(before);
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it("OBS-16: diferencia continuación de espera de acreditación", async () => {
  const f = await fixture();
  expect(paymentStatusMessage(f.attempt)).toContain("Podés continuar pagando");
  expect(paymentStatusMessage({ ...f.attempt, providerStatus: "processing", providerStatusDetail: "in_process" }))
    .toContain("Esperamos la confirmación");
});
