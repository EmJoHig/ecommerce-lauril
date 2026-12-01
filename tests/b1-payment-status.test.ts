import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@/generated/prisma/client";
import { NotFoundError } from "@/shared/domain/errors";
import { FinalizeMercadoPagoPayment } from "@/modules/payments/application/finalize-mercado-pago-payment";
import { ReconcileMercadoPagoPayments } from "@/modules/payments/application/reconcile-mercado-pago-payments";
import { StartPaymentCheckout } from "@/modules/payments/application/start-payment-checkout";
import { PrismaOrderRepository } from "@/modules/orders/infrastructure/prisma-order-repository";
import { PrismaPaymentConfirmationUnitOfWork } from "@/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { PrismaPaymentReconciliationCheckpointRepository } from "@/modules/payments/infrastructure/prisma-payment-reconciliation-checkpoint-repository";
import { paymentAttemptStatuses } from "@/modules/payments/domain/payment";
import { canStartPayment } from "@/modules/payments/application/payment-checkout-policy";
import { paymentStatusLabel } from "@/modules/payments/presentation/payment-presenter";
import { authoritative, creationResponse, customerId, now, orderId, paymentRaceFixture, webhookInput } from "./helpers/payment-race-fixture";

const ui = vi.hoisted(() => ({
  customer: vi.fn(), findPublic: vi.fn(), list: vi.fn(), requireAdmin: vi.fn(), findAdmin: vi.fn(), history: vi.fn(), refundStatus: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new NotFoundError("not found"); } }));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/modules/customers/presentation/customer-session", () => ({ getCurrentCustomer: ui.customer }));
vi.mock("@/modules/orders/infrastructure/order-composition", () => ({
  getOrderQueryService: () => ({ findPublic: ui.findPublic }), getOrderAdminService: () => ({ find: ui.findAdmin }),
}));
vi.mock("@/modules/orders/presentation/guest-order-cookie", () => ({ getGuestOrderTokenHash: () => null }));
vi.mock("@/modules/payments/infrastructure/payment-composition", () => ({
  getPaymentAttemptRepository: () => ({ listByOrderId: ui.list }), isMercadoPagoCheckoutAvailable: () => true,
  getAdminPaymentHistory: ui.history, getAdminPaymentRefundSummary: () => null,
  getPaymentRefundStatus: ui.refundStatus,
}));
vi.mock("@/modules/payments/presentation/payment-actions", () => ({ startPaymentCheckoutAction: async () => {} }));
vi.mock("@/modules/auth/presentation/session", () => ({ requireAdmin: ui.requireAdmin }));
vi.mock("@/modules/orders/presentation/order-admin-forms", () => ({
  OrderNoteForm: () => null, OrderRefundForms: () => null, OrderTransitionForm: () => null,
}));

const waiting = authoritative({ providerStatus: "action_required", providerStatusDetail: "waiting_retry", totalPaidAmountInCents: 0n });
function finalizer(f: ReturnType<typeof paymentRaceFixture>) {
  return new FinalizeMercadoPagoPayment(f.gateway, new PrismaPaymentConfirmationUnitOfWork(f.client as unknown as PrismaClient));
}
async function pendingFixture() {
  const f = paymentRaceFixture();
  await f.start();
  f.gateway.getPaymentState.mockResolvedValue(waiting);
  return f;
}
beforeEach(() => vi.clearAllMocks());

it("reproduce MP-02: transaction_attempt_failed / waiting_retry conserva reserva, originales y reconciliación", async () => {
  const f = await pendingFixture();
  const event = { ...webhookInput("mp02"), action: "order.transaction_attempt_failed" };
  expect(await f.webhook.execute(event)).toMatchObject({ kind: "pending" });
  expect(f.attempt).toMatchObject({ status: "PENDING", providerStatus: "action_required", providerStatusDetail: "waiting_retry", approvedAt: null, rejectedAt: null });
  expect(f.order).toMatchObject({ status: "PENDING_PAYMENT", reservationReleasedAt: null });
  expect(f.inventory).toMatchObject({ stockOnHand: 100, stockReserved: 5 });
  expect(f.sales).toHaveLength(0);
  expect(f.client.paymentEvent.rows[0]).toMatchObject({ processingStatus: "PROCESSED", action: event.action });
  expect(await f.attempts.listReconciliationCandidates({ before: new Date(now.getTime() + 1), limit: 10 })).toHaveLength(1);
});

it("reintentos concurrentes reutilizan orden/key, snapshot demorado no pisa waiting_retry y aprobación deduplica SALE", async () => {
  const f = await pendingFixture();
  await f.webhook.execute(webhookInput("failed-charge"));
  const key = f.attempt.idempotencyKey;
  const results = await Promise.all([f.start(), f.start()]);
  expect(results.every((r) => r.reused && r.attemptId === f.attempt.id)).toBe(true);
  expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
  await f.attempts.updateSnapshot({ ...f.attempt, ...creationResponse(), id: f.attempt.id, status: "PENDING", refundedAmountInCents: 0n });
  expect(f.attempt.providerStatusDetail).toBe("waiting_retry");
  f.gateway.getPaymentState.mockResolvedValue(authoritative());
  expect(await f.webhook.execute(webhookInput("approved"))).toMatchObject({ kind: "approved" });
  expect(await f.webhook.execute(webhookInput("approved"))).toMatchObject({ kind: "duplicate" });
  // A delayed failure notification still reads the CURRENT authoritative order.
  expect(await f.webhook.execute({ ...webhookInput("old-failure"), action: "order.transaction_attempt_failed" })).toMatchObject({ kind: "duplicate" });
  expect(f.attempt).toMatchObject({ status: "APPROVED", idempotencyKey: key, providerResourceId: "MP-RACE-1" });
  expect(f.order.status).toBe("PAID");
  expect(f.sales).toHaveLength(1);
  expect(f.inventory).toMatchObject({ stockOnHand: 98, stockReserved: 3, version: 8 });
  await expect(f.start()).rejects.toThrow();
});

it("reconcilia waiting_retry no terminal y luego aprobación sobre la misma orden", async () => {
  const f = await pendingFixture();
  const prisma = f.client as unknown as PrismaClient;
  const run = (at: Date) => new ReconcileMercadoPagoPayments(f.attempts, f.gateway, finalizer(f),
    new PrismaPaymentReconciliationCheckpointRepository(prisma), vi.fn()).execute(at);
  expect(await run(new Date(now.getTime() + 600_000))).toMatchObject({ unchanged: 1, requiresReview: 0 });
  expect(f.attempt.status).toBe("PENDING");
  f.gateway.getPaymentState.mockResolvedValue(authoritative());
  expect(await run(new Date(now.getTime() + 1_200_000))).toMatchObject({ reconciled: 1 });
  expect(f.sales).toHaveLength(1);
  expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
});

it("distingue rechazo definitivo, estados no terminales, desconocidos e inconsistencias sin vender stock", async () => {
  const cases = [
    ["failed", "max_attempts_exceeded", "REJECTED"], ["canceled", "expired", "CANCELLED"],
    ["action_required", "waiting_transfer", "PENDING"], ["action_required", "waiting_capture", "PENDING"],
    ["action_required", "pending_challenge", "PENDING"], ["processing", "in_review", "PENDING"],
    ["in_review", "in_review", "PENDING"], ["novel", "unknown", "REQUIRES_REVIEW"],
  ];
  for (const [providerStatus, providerStatusDetail, status] of cases) {
    const f = await pendingFixture();
    await finalizer(f).execute(f.attempt.id, authoritative({ providerStatus: providerStatus!, providerStatusDetail: providerStatusDetail!, totalPaidAmountInCents: 0n }), now);
    expect(f.attempt.status).toBe(status);
    expect(f.sales).toHaveLength(0);
    if (status === "REJECTED") {
      expect(f.attempt.rejectedAt).toEqual(now);
      expect((await f.attempts.acquireActive({ orderId, provider: "MERCADO_PAGO", amountInCents: 4600n, currency: "ARS", createdAt: now })).attemptNumber).toBe(2);
    }
  }
  for (const invalid of [{ currency: "USD" }, { totalAmountInCents: 1n }, { externalReference: "other-order" }, { providerResourceId: "other" }]) {
    const f = await pendingFixture();
    expect(await finalizer(f).execute(f.attempt.id, { ...waiting, ...invalid }, now)).toMatchObject({ kind: "requires_review" });
    await expect(f.start()).rejects.toThrow();
    expect(f.sales).toHaveLength(0);
  }
});

it("reserva expirada impide continuar; acreditación tras liberación solicita un solo refund y no vende", async () => {
  const f = await pendingFixture();
  await f.webhook.execute(webhookInput("retry"));
  f.order.paymentExpiresAt = now;
  await expect(f.start()).rejects.toThrow("vencida");
  Object.assign(f.order, { status: "CANCELLED", reservationReleasedAt: now });
  Object.assign(f.inventory, { stockReserved: 3 });
  f.gateway.getPaymentState.mockResolvedValue(authoritative());
  f.gateway.refundOrder.mockResolvedValue({ providerRefundId: "refund-1", providerStatus: "submitted" });
  expect(await f.webhook.execute(webhookInput("late"))).toMatchObject({ kind: "requires_review", reasonCode: "late_payment_refund_submitted" });
  await f.webhook.execute(webhookInput("late"));
  expect(f.gateway.refundOrder).toHaveBeenCalledTimes(1);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerStatus: "refunded", providerStatusDetail: "refunded", refundedAmountInCents: 4600n,
    refunds: [{ providerRefundId: "refund-1", amountInCents: 4600n, status: "processed" }] }));
  await f.webhook.execute(webhookInput("late-refund"));
  expect(f.client.paymentRefund.rows[0]?.status).toBe("CONFIRMED");
  expect(f.attempt.status).toBe("REFUNDED");
  expect(f.order.status).toBe("CANCELLED");
  expect(f.sales).toHaveLength(0);
  expect(f.inventory.stockOnHand).toBe(100);
});

it("regresión aprobación y reembolsos parcial/total: no reponen ni duplican inventario", async () => {
  const f = await pendingFixture();
  f.gateway.getPaymentState.mockResolvedValue(authoritative());
  await f.webhook.execute(webhookInput("approved"));
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: 1200n }));
  expect(await f.webhook.execute(webhookInput("partial"))).toMatchObject({ kind: "partially_refunded" });
  expect(f.attempt.refundedAmountInCents).toBe(1200n);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerStatus: "refunded", providerStatusDetail: "refunded", refundedAmountInCents: 4600n }));
  expect(await f.webhook.execute(webhookInput("full"))).toMatchObject({ kind: "refunded" });
  await f.webhook.execute(webhookInput("full-duplicate"));
  expect(f.order.status).toBe("REFUNDED");
  expect(f.sales).toHaveLength(1);
  expect(f.inventory.stockOnHand).toBe(98);
});

it("inicio revalida ownership, cuenta, estados, checkout incompleto y procesamiento sin crear órdenes", async () => {
  for (const change of ["owner", "customer", "paid", "released", "missing-url", "processing", "review"]) {
    const f = await pendingFixture();
    if (change === "owner") f.order.customerId = "10000000-0000-4000-8000-000000000099";
    if (change === "customer") f.client.customer.rows[0]!.status = "DISABLED";
    if (change === "paid") f.order.status = "PAID";
    if (change === "released") f.order.reservationReleasedAt = now;
    if (change === "missing-url") f.client.paymentAttempt.rows[0]!.checkoutUrl = null;
    if (change === "processing") Object.assign(f.client.paymentAttempt.rows[0]!, { providerStatus: "processing", providerStatusDetail: "in_process" });
    if (change === "review") f.client.paymentAttempt.rows[0]!.status = "REQUIRES_REVIEW";
    await expect(f.start()).rejects.toThrow();
    expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
  }
  const f = await pendingFixture();
  const useCase = new StartPaymentCheckout(new PrismaOrderRepository(f.client as unknown as PrismaClient), f.attempts, f.gateway);
  await expect(useCase.execute(orderId, "", now)).rejects.toThrow();
});

function publicOrder() {
  return { id: orderId, number: 10001n, customerId, status: "PENDING_PAYMENT", reservationReleasedAt: null,
    paymentExpiresAt: new Date("2099-01-01"), items: [], itemsSubtotalInCents: 4600n, shippingAmountInCents: 0n,
    discountAmountInCents: 0n, totalInCents: 4600n, history: [], notes: [], allowedTransitions: [], createdAt: now };
}

it("cliente muestra estados persistidos; retornos manipulados no acreditan y acciones respetan reservas y política", async () => {
  const { default: Page } = await import("@/app/(store)/pedido/[number]/page");
  const f = await pendingFixture();
  ui.customer.mockResolvedValue({ id: customerId });
  for (const status of paymentAttemptStatuses) {
    const attempt = { ...f.attempt, status, providerStatus: waiting.providerStatus, providerStatusDetail: waiting.providerStatusDetail };
    ui.list.mockResolvedValue([attempt]);
    ui.findPublic.mockResolvedValue(publicOrder());
    for (const payment_return of ["success", "failure", "pending", "hacked"]) {
      const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ number: "10001" }), searchParams: Promise.resolve({ payment_return }) }));
      expect(html).toContain(paymentStatusLabel(attempt));
      expect(html.includes("type=\"submit\"")).toBe(canStartPayment(attempt));
      expect(html).not.toContain("Estamos verificando la acreditación");
      expect(html).not.toContain(attempt.idempotencyKey);
      if (status === "PENDING") expect(html).toContain("El último cobro no pudo completarse");
    }
  }
  for (const overrides of [{ paymentExpiresAt: now }, { status: "PAID" }, { reservationReleasedAt: now }]) {
    ui.findPublic.mockResolvedValue({ ...publicOrder(), ...overrides });
    ui.list.mockResolvedValue([f.attempt]);
    expect(renderToStaticMarkup(await Page({ params: Promise.resolve({ number: "10001" }), searchParams: Promise.resolve({}) }))).not.toContain('type="submit"');
  }
});

it("detalle cliente autoriza antes de leer pagos; pedidos ajenos o sin acceso no revelan historial", async () => {
  const { default: Page } = await import("@/app/(store)/pedido/[number]/page");
  for (const customer of [{ id: customerId }, null]) {
    ui.customer.mockResolvedValue(customer);
    ui.findPublic.mockRejectedValue(new NotFoundError("no access"));
    await expect(Page({ params: Promise.resolve({ number: "10022" }), searchParams: Promise.resolve({ payment_return: "success" }) })).rejects.toThrow();
    expect(ui.findPublic).toHaveBeenLastCalledWith("10022", { customerId: customer?.id ?? null, guestTokenHash: null });
    expect(ui.list).not.toHaveBeenCalled();
    expect(ui.refundStatus).not.toHaveBeenCalled();
  }
});

it("administrador exige orders.read y presenta historial de pagos separado, importes, referencias y refunds", async () => {
  const { default: Page } = await import("@/app/(admin)/admin/pedidos/[id]/page");
  ui.requireAdmin.mockRejectedValueOnce(new Error("forbidden"));
  await expect(Page({ params: Promise.resolve({ id: orderId }) })).rejects.toThrow("forbidden");
  expect(ui.history).not.toHaveBeenCalled();
  const f = await pendingFixture();
  ui.requireAdmin.mockResolvedValue({ permissions: ["orders.read", "orders.write"] });
  ui.findAdmin.mockResolvedValue(publicOrder());
  ui.history.mockResolvedValue([{ attempt: { ...f.attempt, ...waiting }, refunds: [{
    id: "refund", kind: "FULL", amountInCents: 4600n, status: "SUBMITTED", providerStatus: "submitted",
    providerRefundId: "refund-reference", createdAt: now, submittedAt: now, confirmedAt: null,
  }] }]);
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ id: orderId }) }));
  expect(ui.requireAdmin).toHaveBeenLastCalledWith("orders.read");
  for (const text of ["Información de pagos", "Historial de intentos", "Reintento pendiente", "waiting_retry", "action_required", "Mercado Pago", "ARS", "lauril-order-10001-attempt-1", "refund-reference", "Pagado se confirma mediante Mercado Pago"]) expect(html).toContain(text);
  expect(html).not.toContain("futura integración");
  expect(html).not.toContain(f.attempt.idempotencyKey);
});

it("OBS-16: el cliente ve continuar created/null y no ve el botón durante procesamiento", async () => {
  const { default: Page } = await import("@/app/(store)/pedido/[number]/page");
  const f = await pendingFixture();
  ui.customer.mockResolvedValue({ id: customerId }); ui.findPublic.mockResolvedValue(publicOrder());
  ui.list.mockResolvedValue([{ ...f.attempt, providerStatus: "created", providerStatusDetail: null }]);
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ number: "10001" }), searchParams: Promise.resolve({}) }));
  expect(html).toContain("Continuar pago en Mercado Pago"); expect(html).toContain("Podés continuar pagando");
  ui.list.mockResolvedValue([{ ...f.attempt, providerStatus: "processing", providerStatusDetail: "in_process" }]);
  const processing = renderToStaticMarkup(await Page({ params: Promise.resolve({ number: "10001" }), searchParams: Promise.resolve({}) }));
  expect(processing).not.toContain('type="submit"'); expect(processing).toContain("Esperamos la confirmación");
});


it("B1 consolidado: reserva vencida oculta invitacion a pagar sin ocultar estados financieros", async () => {
  const { default: Page } = await import("@/app/(store)/pedido/[number]/page");
  const f = await pendingFixture();
  ui.customer.mockResolvedValue({ id: customerId });
  const render = async () => renderToStaticMarkup(await Page({ params: Promise.resolve({ number: "10001" }), searchParams: Promise.resolve({}) }));
  for (const attempt of [null, { ...f.attempt, providerStatus: "created", providerStatusDetail: null }, f.attempt]) {
    ui.list.mockResolvedValue(attempt ? [attempt] : []);
    for (const overrides of [{ paymentExpiresAt: now }, { reservationReleasedAt: now }, { status: "CANCELLED" }]) {
      ui.findPublic.mockResolvedValue({ ...publicOrder(), ...overrides });
      const html = await render();
      expect(html).toContain("El pedido venció o fue cancelado");
      expect(html).not.toContain("Podés continuar pagando");
      expect(html).not.toContain("Si continuás");
      expect(html).not.toContain('type="submit"');
    }
  }
  ui.findPublic.mockResolvedValue({ ...publicOrder(), paymentExpiresAt: now });
  for (const status of ["APPROVED", "PARTIALLY_REFUNDED", "REFUNDED", "REQUIRES_REVIEW"] as const) {
    const attempt = { ...f.attempt, status };
    ui.list.mockResolvedValue([attempt]);
    expect(await render()).toContain(paymentStatusLabel(attempt));
    expect(await render()).not.toContain("El pedido venció o fue cancelado");
  }
  ui.list.mockResolvedValue([f.attempt]);
  ui.refundStatus.mockResolvedValue("SUBMITTED");
  expect(await render()).toContain("Reembolso solicitado");
});
