import { expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { FinalizeMercadoPagoPayment } from "@/modules/payments/application/finalize-mercado-pago-payment";
import { RequestPaymentRefund } from "@/modules/payments/application/request-payment-refund";
import { PrismaPaymentConfirmationUnitOfWork } from "@/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { PrismaPaymentRefundRepository } from "@/modules/payments/infrastructure/prisma-payment-refund-repository";
import { PrismaAdminPaymentRefundRepository } from "@/modules/payments/infrastructure/prisma-admin-payment-refund-repository";
import { createPaymentRefund } from "@/modules/payments/domain/payment-refund";
import { CheckoutService } from "@/modules/orders/application/checkout-service";
import { PrismaOrderRepository } from "@/modules/orders/infrastructure/prisma-order-repository";
import { formatArgentinaDateTime } from "@/shared/domain/date-time";
import { paymentRefundStatusMessage, paymentStatusMessage } from "@/modules/payments/presentation/payment-presenter";
import { authoritative, deferred, now, orderId, paymentRaceFixture, webhookInput } from "./helpers/payment-race-fixture";

async function fixture() {
  const f = paymentRaceFixture();
  await f.start();
  const finalizer = new FinalizeMercadoPagoPayment(f.gateway, new PrismaPaymentConfirmationUnitOfWork(f.client as unknown as PrismaClient));
  return { f, finalizer };
}

it.each([
  { detail: null, count: 0, kind: "pending" },
  { detail: "created", count: 0, kind: "pending" },
  { detail: "unknown", count: 0, kind: "requires_review" },
  { detail: null, count: 1, kind: "requires_review" },
  { detail: null, count: undefined, kind: "requires_review" },
])("created/$detail con $count transacciones: $kind", async ({ detail, count, kind }) => {
  const { f, finalizer } = await fixture();
  expect(await finalizer.execute(f.attempt.id, authoritative({ providerStatus: "created", providerStatusDetail: detail,
    ...(count === undefined ? {} : { paymentTransactionCount: count }), totalPaidAmountInCents: 0n }), now)).toMatchObject({ kind });
  expect(f.sales).toHaveLength(0);
  expect(f.inventory).toMatchObject({ stockOnHand: 100, stockReserved: 5, version: 7 });
});

it.each([
  { externalReference: "wrong" }, { totalAmountInCents: 1n }, { currency: "USD" }, { totalPaidAmountInCents: 1n },
])("created/null no acepta inconsistencias %#", async (overrides) => {
  const { f, finalizer } = await fixture();
  expect(await finalizer.execute(f.attempt.id, authoritative({ providerStatus: "created", providerStatusDetail: null,
    paymentTransactionCount: 0, totalPaidAmountInCents: 0n, ...overrides }), now)).toMatchObject({ kind: "requires_review" });
  expect(f.sales).toHaveLength(0);
});

it.each([true, false])("webhooks simultáneos mismo identificador=%s venden una sola vez", async (same) => {
  const { f } = await fixture();
  const arrived = deferred<void>(), release = deferred<void>();
  let queries = 0;
  f.gateway.getPaymentState.mockImplementation(async () => {
    if (++queries === 2) arrived.resolve();
    await release.promise;
    return authoritative();
  });
  const first = f.webhook.execute(webhookInput("one"));
  const second = f.webhook.execute(webhookInput(same ? "one" : "two"));
  await arrived.promise; release.resolve();
  await Promise.all([first, second]);
  expect(f.sales).toHaveLength(1);
  expect(f.client.orderStatusHistory.rows).toHaveLength(1);
  expect(f.inventory).toMatchObject({ stockOnHand: 98, stockReserved: 3, version: 8 });
});

it.each(["P2034", "P2002"])("reintenta conflicto %s sin duplicar ventas", async (code) => {
  const { f } = await fixture();
  f.client.inventory.updateMany.mockRejectedValueOnce(Object.assign(new Error("conflict"), { code }));
  await f.webhook.execute(webhookInput("retry"));
  expect(f.sales).toHaveLength(1);
  expect(f.client.orderStatusHistory.rows).toHaveLength(1);
  expect(f.inventory.version).toBe(8);
});

it("expiración repetida y acreditación concurrente no duplican liberación ni venta", async () => {
  const { f } = await fixture();
  const later = new Date(now.getTime() + 120_000);
  const checkout = new CheckoutService(new PrismaOrderRepository(f.client as unknown as PrismaClient), {
    quoteAll: vi.fn(), quote: vi.fn(),
  });
  f.gateway.refundOrder.mockResolvedValue({ providerRefundId: "late", providerStatus: "submitted" });
  await Promise.all([checkout.expirePendingOrders(later), f.webhook.execute(webhookInput("expiry-race"))]);
  await checkout.expirePendingOrders(later);
  await checkout.expirePendingOrders(later);
  expect(f.client.orderStatusHistory.rows).toHaveLength(1);
  if (f.order.status === "PAID") {
    expect(f.sales).toHaveLength(1);
    expect(f.inventory).toMatchObject({ stockOnHand: 98, stockReserved: 3 });
  } else {
    expect(f.order.status).toBe("CANCELLED");
    expect(f.sales).toHaveLength(0);
    expect(f.inventory).toMatchObject({ stockOnHand: 100, stockReserved: 3 });
    expect(f.client.paymentRefund.rows).toHaveLength(1);
  }
});

it("inventario insuficiente y pago en revisión acreditado reciben tratamiento financiero", async () => {
  const { f, finalizer } = await fixture();
  f.client.paymentAttempt.rows[0]!.status = "REQUIRES_REVIEW";
  f.inventory.stockOnHand = 0;
  f.gateway.refundOrder.mockResolvedValue({ providerRefundId: "late", providerStatus: "submitted" });
  await finalizer.execute(f.attempt.id, authoritative(), now);
  await finalizer.execute(f.attempt.id, authoritative(), now);
  expect(f.sales).toHaveLength(0);
  expect(f.client.paymentRefund.rows).toHaveLength(1);
  expect(f.gateway.refundOrder).toHaveBeenCalledTimes(1);
});

it("parciales acumulados completan el total y snapshots atrasados no reducen lo confirmado", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  for (const [amount, accumulated] of [[1000n, 1000n], [1200n, 2200n], [2400n, 4600n]]) {
    await f.client.paymentRefund.create({ data: { ...createPaymentRefund({ paymentAttemptId: f.attempt.id,
      provider: "MERCADO_PAGO", providerResourceId: "MP-RACE-1", kind: "PARTIAL", amountInCents: amount!, paymentTransactionId: "pay" }, now), providerRefundId: `REF-${accumulated}` } });
    await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: accumulated === 4600n ? "refunded" : "partially_refunded",
      refundedAmountInCents: accumulated!, refunds: [{ providerRefundId: `REF-${accumulated}`, amountInCents: amount!, status: "processed" }] }), now);
  }
  expect(f.client.paymentRefund.rows.map((r) => r.status)).toEqual(["CONFIRMED", "CONFIRMED", "CONFIRMED"]);
  const inventory = structuredClone(f.inventory);
  const historyCount = f.client.orderStatusHistory.rows.length;
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: 1000n }), now);
  await finalizer.execute(f.attempt.id, authoritative(), now);
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "refunded", refundedAmountInCents: 4600n }), now);
  expect(f.attempt).toMatchObject({ status: "REFUNDED", refundedAmountInCents: 4600n });
  expect(f.inventory).toEqual(inventory);
  expect(f.sales).toHaveLength(1);
  expect(f.client.orderStatusHistory.rows).toHaveLength(historyCount);
  const refunds = new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient);
  await refunds.updateStatus({ id: String(f.client.paymentRefund.rows[0]!.id), status: "SUBMITTED" });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
});

it.each([0n, -1n, 4601n])("rechaza reembolso inválido %s sin enviar dinero", async (amountInCents) => {
  const { f } = await fixture();
  const service = new RequestPaymentRefund({ findRefundablePayment: async () => ({ orderId, orderNumber: 10001n,
    orderStatus: "PAID", totalInCents: 4600n, currency: "ARS", attempt: { ...f.attempt, status: "APPROVED" } }),
    acquireWithAudit: vi.fn() }, new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient), f.gateway);
  await expect(service.execute({ orderId, actorUserId: "admin", amountInCents }, now)).rejects.toThrow();
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it.each(["PREPARING", "READY_TO_SHIP", "SHIPPED", "DELIVERED"] as const)("no habilita reembolsos de pedidos %s", async (orderStatus) => {
  const { f } = await fixture();
  const service = new RequestPaymentRefund({ findRefundablePayment: async () => ({ orderId, orderNumber: 10001n,
    orderStatus, totalInCents: 4600n, currency: "ARS", attempt: { ...f.attempt, status: "APPROVED" } }),
    acquireWithAudit: vi.fn() }, new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient), f.gateway);
  await expect(service.execute({ orderId, actorUserId: "admin", amountInCents: null }, now)).rejects.toThrow();
  expect(f.gateway.getPaymentState).not.toHaveBeenCalled();
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it("presenta fechas argentinas sin alterar UTC, incluso al cruzar el día", () => {
  const date = new Date("2026-12-01T01:30:00Z");
  expect(formatArgentinaDateTime(date)).toContain("30/11/26");
  expect(formatArgentinaDateTime(date)).toContain("22:30:00");
  expect(date.toISOString()).toBe("2026-12-01T01:30:00.000Z");
});

it("reembolsos simultáneos y doble clic conservan operación/key; timeout permite retry seguro", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ paymentTransactionId: "pay" }));
  const refunds = new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient);
  const service = new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(f.client as unknown as PrismaClient), refunds, f.gateway);
  const input = { orderId, actorUserId: "admin", amountInCents: 1000n };
  f.gateway.refundOrder.mockRejectedValueOnce(Object.assign(new Error("uncertain"), { code: "TIMEOUT" }));
  await expect(service.execute(input, now)).rejects.toMatchObject({ code: "TIMEOUT" });
  const key = f.client.paymentRefund.rows[0]!.idempotencyKey;
  f.gateway.refundOrder.mockResolvedValue({ providerRefundId: "refund", providerStatus: "submitted" });
  await Promise.all([service.execute(input, now), service.execute(input, now)]);
  await service.execute(input, now);
  expect(f.client.paymentRefund.rows).toHaveLength(1);
  expect(f.client.auditLog.rows).toHaveLength(1);
  expect(f.gateway.refundOrder.mock.calls.every(([r]) => r.idempotencyKey === key)).toBe(true);
  expect(f.sales).toHaveLength(1);
});

it("no reserva un refund con saldo o estado local cambiado después del GET", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  const repo = new PrismaAdminPaymentRefundRepository(f.client as unknown as PrismaClient);
  const refund = createPaymentRefund({ paymentAttemptId: f.attempt.id, provider: "MERCADO_PAGO",
    providerResourceId: "MP-RACE-1", kind: "PARTIAL", amountInCents: 1000n, paymentTransactionId: "pay" }, now);
  f.client.paymentAttempt.rows[0]!.refundedAmountInCents = 1200n;
  await expect(repo.acquireWithAudit(refund, orderId, "admin", 0n)).rejects.toThrow("El pago cambió");
  expect(f.client.paymentRefund.rows).toHaveLength(0);
  f.order.status = "SHIPPED";
  await expect(repo.acquireWithAudit(refund, orderId, "admin", 1200n)).rejects.toThrow("El pago cambió");
  expect(f.client.auditLog.rows).toHaveLength(0);
});

it("un auto-refund permanente en revisión bloquea nuevas solicitudes y claves", async () => {
  const { f, finalizer } = await fixture();
  f.order.status = "CANCELLED"; f.order.reservationReleasedAt = now;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    f.gateway.refundOrder.mockRejectedValue(Object.assign(new Error("invalid"), { code: "INVALID_REQUEST" }));
    await finalizer.execute(f.attempt.id, authoritative(), now);
    await finalizer.execute(f.attempt.id, authoritative(), now);
    expect(f.gateway.refundOrder).toHaveBeenCalledTimes(1);
    expect(f.client.paymentRefund.rows).toHaveLength(1);
    expect(f.sales).toHaveLength(0);
  } finally { warn.mockRestore(); }
});

it("respuesta de envío demorada no degrada refund confirmado por webhook", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  const refunds = new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient);
  const service = new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(f.client as unknown as PrismaClient), refunds, f.gateway);
  const entered = deferred<void>(), release = deferred<void>();
  f.gateway.refundOrder.mockImplementation(async () => {
    entered.resolve(); await release.promise;
    return { providerRefundId: "refund", providerStatus: "submitted" };
  });
  const submission = service.execute({ orderId, actorUserId: "admin", amountInCents: null }, now);
  await entered.promise;
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "refunded", refundedAmountInCents: 4600n }), now);
  release.resolve();
  expect(await submission).toMatchObject({ status: "REQUIRES_REVIEW", providerRefundId: "refund" });
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "refunded", refundedAmountInCents: 4600n, refunds: [{ providerRefundId: "refund", amountInCents: 4600n, status: "processed" }] }), now);
  expect(f.attempt.status).toBe("REFUNDED");
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
});

it("solicitar el saldo después de parciales usa FULL con el importe restante", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: 2200n }), now);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: 2200n }));
  f.gateway.refundOrder.mockResolvedValue({ providerRefundId: "remaining", providerStatus: "submitted" });
  const service = new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(f.client as unknown as PrismaClient),
    new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient), f.gateway);
  await expect(service.execute({ orderId, actorUserId: "admin", amountInCents: 2400n }, now)).resolves.toMatchObject({ kind: "FULL", amountInCents: 2400n });
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "refunded", refundedAmountInCents: 4600n, refunds: [{ providerRefundId: "remaining", amountInCents: 2400n, status: "processed" }] }), now);
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
  expect(f.attempt.refundedAmountInCents).toBe(4600n);
  expect(f.sales).toHaveLength(1);
});

it.each([-1n, 4601n])("refund externo incoherente %s requiere revisión y conserva acumulado válido", async (amount) => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  expect(await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: amount }), now)).toMatchObject({ kind: "requires_review" });
  expect(f.attempt.refundedAmountInCents).toBe(0n);
  expect(f.sales).toHaveLength(1);
});

it("mensajes distinguen solicitud, confirmación y parcial sin detalles internos", async () => {
  const { f } = await fixture();
  expect(paymentRefundStatusMessage("SUBMITTED")).toContain("Esperamos la confirmación");
  expect(paymentRefundStatusMessage("CREATED")).toContain("solicitado");
  expect(paymentRefundStatusMessage("REQUIRES_REVIEW")).toContain("revisando");
  expect(paymentStatusMessage({ ...f.attempt, status: "REFUNDED" })).toContain("confirmó el reembolso total");
  expect(paymentStatusMessage({ ...f.attempt, status: "PARTIALLY_REFUNDED" })).toContain("confirmó un reembolso parcial");
});

it("repetir un formulario después de confirmarse el parcial no envía un segundo refund", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ paymentTransactionId: "pay" }));
  f.gateway.refundOrder.mockResolvedValue({ providerRefundId: "one", providerStatus: "submitted" });
  const service = new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(f.client as unknown as PrismaClient),
    new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient), f.gateway);
  const input = { orderId, actorUserId: "admin", amountInCents: 1000n, expectedRemainingInCents: 4600n };
  await service.execute(input, now);
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: 1000n, refunds: [{ providerRefundId: "one", amountInCents: 1000n, status: "processed" }] }), now);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: 1000n, paymentTransactionId: "pay" }));
  await expect(service.execute(input, now)).rejects.toThrow("El saldo cambió");
  expect(f.gateway.refundOrder).toHaveBeenCalledTimes(1);
  expect(f.client.paymentRefund.rows).toHaveLength(1);
});

it("refund externo sin webhook bloquea nuevas solicitudes hasta conciliar el acumulado", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerStatusDetail: "partially_refunded", refundedAmountInCents: 1000n }));
  const service = new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(f.client as unknown as PrismaClient),
    new PrismaPaymentRefundRepository(f.client as unknown as PrismaClient), f.gateway);
  await expect(service.execute({ orderId, actorUserId: "admin", amountInCents: null }, now)).rejects.toThrow("requiere revisión");
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
  expect(f.client.paymentRefund.rows).toHaveLength(0);
});

it("auto-refund confirmado durante POST demorado no vuelve a SUBMITTED", async () => {
  const { f, finalizer } = await fixture();
  f.order.status = "CANCELLED"; f.order.reservationReleasedAt = now;
  const entered = deferred<void>(), release = deferred<void>();
  f.gateway.refundOrder.mockImplementation(async () => {
    entered.resolve(); await release.promise;
    return { providerRefundId: "late", providerStatus: "submitted" };
  });
  const submission = finalizer.execute(f.attempt.id, authoritative(), now);
  await entered.promise;
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "refunded", refundedAmountInCents: 4600n }), now);
  release.resolve(); await submission;
  await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "refunded", refundedAmountInCents: 4600n, refunds: [{ providerRefundId: "late", amountInCents: 4600n, status: "processed" }] }), now);
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
  expect(f.attempt.status).toBe("REFUNDED");
  expect(f.sales).toHaveLength(0);
});

it("un refund FULL no se confirma sólo por su tipo si el delta no coincide", async () => {
  const { f, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, authoritative(), now);
  await f.client.paymentRefund.create({ data: createPaymentRefund({ paymentAttemptId: f.attempt.id,
    provider: "MERCADO_PAGO", providerResourceId: "MP-RACE-1", kind: "FULL", amountInCents: 1000n, paymentTransactionId: null }, now) });
  expect(await finalizer.execute(f.attempt.id, authoritative({ providerStatusDetail: "refunded", refundedAmountInCents: 4600n }), now))
    .toMatchObject({ kind: "requires_review", reasonCode: "refund_correlation_unproven" });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("REQUIRES_REVIEW");
  expect(f.attempt.refundedAmountInCents).toBe(4600n);
});
