import { expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { FinalizeMercadoPagoPayment } from "@/modules/payments/application/finalize-mercado-pago-payment";
import { ReconcileMercadoPagoPayments } from "@/modules/payments/application/reconcile-mercado-pago-payments";
import { createPaymentRefund, type PaymentRefundStatus } from "@/modules/payments/domain/payment-refund";
import { PrismaPaymentConfirmationUnitOfWork } from "@/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { PrismaPaymentReconciliationCheckpointRepository } from "@/modules/payments/infrastructure/prisma-payment-reconciliation-checkpoint-repository";
import { MercadoPagoOrdersGateway, PaymentGatewayError } from "@/modules/payments/infrastructure/mercado-pago-orders-gateway";
import { authoritative, deferred, now, paymentRaceFixture, webhookInput } from "./helpers/payment-race-fixture";

const runAt = new Date(now.getTime() + 10 * 60_000);
const refunded = (amount = 4600n, id: string | null = "REF-KNOWN", operationAmount = amount) => authoritative({
  providerStatusDetail: amount === 4600n ? "refunded" : "partially_refunded", refundedAmountInCents: amount,
  refunds: [{ providerRefundId: id, amountInCents: operationAmount, status: "processed" }],
});

async function fixture() {
  const f = paymentRaceFixture(); await f.start();
  const prisma = f.client as unknown as PrismaClient;
  const finalizer = new FinalizeMercadoPagoPayment(f.gateway, new PrismaPaymentConfirmationUnitOfWork(prisma));
  await finalizer.execute(f.attempt.id, authoritative(), now);
  const log = vi.fn();
  const run = (at = runAt) => new ReconcileMercadoPagoPayments(f.attempts, f.gateway, finalizer,
    new PrismaPaymentReconciliationCheckpointRepository(prisma), log).execute(at);
  const add = async (status: PaymentRefundStatus = "SUBMITTED", amount = 4600n, id: string | null = "REF-KNOWN") => {
    const row = { ...createPaymentRefund({ paymentAttemptId: f.attempt.id, provider: "MERCADO_PAGO",
      providerResourceId: "MP-RACE-1", kind: amount === 4600n ? "FULL" : "PARTIAL", amountInCents: amount,
      paymentTransactionId: amount === 4600n ? null : "pay" }, now), status, providerRefundId: id };
    await f.client.paymentRefund.create({ data: row }); return row;
  };
  return { f, run, add, finalizer, log };
}

it.each(["CREATED", "SUBMITTED", "REQUIRES_REVIEW"] as const)("recupera refund conocido %s sin webhook ni POST", async (status) => {
  const { f, run, add } = await fixture(); await add(status);
  const inventory = structuredClone(f.inventory);
  f.gateway.getPaymentState.mockResolvedValue(refunded());
  expect(await run()).toMatchObject({ scanned: 1, reconciled: 1, cycleCompleted: true });
  expect(f.attempt).toMatchObject({ status: "REFUNDED", refundedAmountInCents: 4600n });
  expect(f.client.paymentRefund.rows[0]).toMatchObject({ status: "CONFIRMED", failureCode: null });
  expect(f.inventory).toEqual(inventory); expect(f.sales).toHaveLength(1);
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
  expect(await run()).toMatchObject({ scanned: 0 });
});

it("no barre históricos APPROVED/PARTIALLY_REFUNDED sin solicitud local sin resolver", async () => {
  const { f, run, add } = await fixture(); await add("CONFIRMED");
  expect(await run()).toMatchObject({ scanned: 0 });
  expect(f.gateway.getPaymentState).not.toHaveBeenCalled();
  f.client.paymentAttempt.rows[0]!.status = "PARTIALLY_REFUNDED";
  expect(await run()).toMatchObject({ scanned: 0 });
});

it("timeout con ID externo desconocido conserva el saldo autoritativo y exige correlación manual", async () => {
  const { f, run, add } = await fixture(); await add("CREATED", 4600n, null);
  f.gateway.getPaymentState.mockResolvedValue(refunded());
  expect(await run()).toMatchObject({ requiresReview: 1 });
  expect(f.client.paymentRefund.rows[0]).toMatchObject({ status: "REQUIRES_REVIEW", failureCode: "refund_correlation_unproven", providerRefundId: null });
  expect(f.attempt.refundedAmountInCents).toBe(4600n);
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it("un refund remoto de igual importe y distinto ID no confirma la solicitud local", async () => {
  const { f, run, add } = await fixture(); await add();
  f.gateway.getPaymentState.mockResolvedValue(refunded(4600n, "REF-OTHER"));
  expect(await run()).toMatchObject({ requiresReview: 1 });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("REQUIRES_REVIEW");
  expect(f.attempt.status).toBe("REFUNDED");
});

it("parciales adicionales sobre PARTIALLY_REFUNDED se recuperan y completan el total", async () => {
  const { f, run, add, finalizer } = await fixture();
  await finalizer.execute(f.attempt.id, refunded(1000n, "DIRECT"), now);
  await add("SUBMITTED", 1200n);
  f.gateway.getPaymentState.mockResolvedValue(refunded(2200n, "REF-KNOWN", 1200n));
  expect(await run()).toMatchObject({ reconciled: 1 });
  expect(f.attempt.refundedAmountInCents).toBe(2200n);
  await add("SUBMITTED", 2400n, "REF-LAST");
  f.gateway.getPaymentState.mockResolvedValue(refunded(4600n, "REF-LAST", 2400n));
  expect(await run()).toMatchObject({ reconciled: 1 });
  expect(f.client.paymentRefund.rows.map((r) => r.status)).toEqual(["CONFIRMED", "CONFIRMED"]);
  expect(f.order.status).toBe("REFUNDED"); expect(f.sales).toHaveLength(1);
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it.each(["webhook-first", "reconciliation-first"])("confirmación duplicada %s no duplica historial ni refund", async (sequence) => {
  const { f, run, add } = await fixture(); await add();
  const entered = deferred<void>(), release = deferred<void>();
  f.gateway.getPaymentState.mockImplementationOnce(async () => { entered.resolve(); await release.promise; return refunded(); });
  f.gateway.getPaymentState.mockResolvedValue(refunded());
  const first = sequence === "webhook-first" ? run() : f.webhook.execute(webhookInput("refund-race"));
  await entered.promise;
  await (sequence === "webhook-first" ? f.webhook.execute(webhookInput("refund-race")) : run());
  release.resolve(); await first;
  expect(f.client.paymentRefund.rows).toHaveLength(1);
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
  expect(f.client.orderStatusHistory.rows.filter((r) => r.toStatus === "REFUNDED")).toHaveLength(1);
  expect(f.sales).toHaveLength(1); expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it("auto-refund de pedido cancelado se confirma sin reconstruir reserva ni venta", async () => {
  const { f, run, add } = await fixture(); await add();
  f.order.status = "CANCELLED"; f.order.reservationReleasedAt = now;
  f.client.paymentAttempt.rows[0]!.status = "REQUIRES_REVIEW";
  f.client.paymentAttempt.rows[0]!.refundedAmountInCents = 0n;
  f.client.inventoryMovement.rows.splice(0); f.inventory.stockOnHand = 100; f.inventory.stockReserved = 0;
  f.gateway.getPaymentState.mockResolvedValue(refunded());
  expect(await run()).toMatchObject({ reconciled: 1 });
  expect(f.order.status).toBe("CANCELLED"); expect(f.sales).toHaveLength(0);
  expect(f.inventory).toMatchObject({ stockOnHand: 100, stockReserved: 0 });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
  expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it("pago sin inventario: confirma el dinero devuelto y mantiene reserva/pedido en revisión", async () => {
  const { f, run, add } = await fixture(); await add();
  f.order.status = "PENDING_PAYMENT"; f.client.paymentAttempt.rows[0]!.status = "REQUIRES_REVIEW";
  f.client.inventoryMovement.rows.splice(0); f.inventory.stockOnHand = 0;
  const inventory = structuredClone(f.inventory);
  f.gateway.getPaymentState.mockResolvedValue(refunded());
  expect(await run()).toMatchObject({ requiresReview: 1 });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
  expect(f.attempt).toMatchObject({ status: "REQUIRES_REVIEW", refundedAmountInCents: 4600n });
  expect(f.inventory).toEqual(inventory); expect(f.sales).toHaveLength(0);
});

it("seguimiento pendiente no acredita, vende ni reenvía; escala a revisión a las 24 horas", async () => {
  const { f, run, add, log } = await fixture(); await add("CREATED");
  const inventory = structuredClone(f.inventory);
  f.gateway.getPaymentState.mockResolvedValue(authoritative());
  expect(await run()).toMatchObject({ requiresReview: 1 });
  expect(f.attempt.status).toBe("APPROVED");
  expect(await run(new Date(now.getTime() + 25 * 60 * 60_000))).toMatchObject({ requiresReview: 1 });
  expect(f.client.paymentRefund.rows[0]).toMatchObject({ status: "REQUIRES_REVIEW", failureCode: "refund_confirmation_overdue" });
  expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ reasonCode: "refund_confirmation_overdue" }));
  expect(f.inventory).toEqual(inventory); expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it("404 individual mantiene operación y checkpoint; 503 global no adelanta candidato", async () => {
  const { f, run, add } = await fixture(); await add();
  f.gateway.getPaymentState.mockRejectedValueOnce(new PaymentGatewayError("NOT_FOUND", "safe"));
  expect(await run()).toMatchObject({ failed: 1, cycleCompleted: true });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("SUBMITTED");
  f.gateway.getPaymentState.mockRejectedValue(new PaymentGatewayError("UNAVAILABLE", "safe"));
  await expect(run()).rejects.toMatchObject({ code: "UNAVAILABLE" });
  expect(f.client.paymentReconciliationCheckpoint.rows[0]!.cursorId).toBeNull();
});

it("acreditación repetida con auto-refund iniciado no vende aunque vuelva a haber stock", async () => {
  const { f, finalizer, add } = await fixture(); await add();
  f.order.status = "PENDING_PAYMENT"; f.client.paymentAttempt.rows[0]!.status = "REQUIRES_REVIEW";
  f.client.inventoryMovement.rows.splice(0);
  await finalizer.execute(f.attempt.id, authoritative(), now);
  expect(f.sales).toHaveLength(0); expect(f.gateway.refundOrder).not.toHaveBeenCalled();
});

it.each([undefined, "processing", "failed"])("refund sin status processed (%s) no se cuenta como confirmado", async (status) => {
  const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "mp", status: "processed", status_detail: "partially_refunded",
    currency: "ARS", total_amount: "46.00", transactions: { refunds: [{ id: "ref", amount: "10.00", status }] } })));
  const gateway = new MercadoPagoOrdersGateway("TEST_ONLY", "https://example.test", { fetchFn: fetchFn as typeof fetch });
  expect((await gateway.getPaymentState("mp")).refundedAmountInCents).toBeNull();
});

it("REFUNDED no retrocede cuando una respuesta vieja omite el acumulado", async () => {
  const { f, finalizer, add } = await fixture(); await add();
  await finalizer.execute(f.attempt.id, refunded(), now);
  await finalizer.execute(f.attempt.id, authoritative({ providerStatus: "processing", providerStatusDetail: "in_process", refundedAmountInCents: null }), now);
  expect(f.attempt).toMatchObject({ status: "REFUNDED", refundedAmountInCents: 4600n });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
  expect(f.order.status).toBe("REFUNDED");
});

it("150 auto-refunds conocidos respetan límite 100, paginación y checkpoint entre corridas", async () => {
  const { f, run } = await fixture();
  const attempt = structuredClone(f.attempt), order = structuredClone(f.order);
  f.client.paymentAttempt.rows.splice(0); f.client.order.rows.splice(0); f.client.inventoryMovement.rows.splice(0);
  for (let i = 0; i < 150; i++) {
    const attemptId = randomUUID(), orderId = randomUUID();
    f.client.order.rows.push({ ...order, id: orderId, number: BigInt(10001 + i), status: "CANCELLED", reservationReleasedAt: now });
    f.client.paymentAttempt.rows.push({ ...attempt, id: attemptId, orderId, providerResourceId: `MP-${i}`,
      idempotencyKey: randomUUID(), status: "REQUIRES_REVIEW", updatedAt: now });
    await f.client.paymentRefund.create({ data: { ...createPaymentRefund({ paymentAttemptId: attemptId, provider: "MERCADO_PAGO",
      providerResourceId: `MP-${i}`, kind: "FULL", amountInCents: 4600n, paymentTransactionId: null }, now),
      status: "SUBMITTED", providerRefundId: `REF-${i}` } });
  }
  f.gateway.getPaymentState.mockImplementation(async (id) => {
    const index = Number(id.slice(3));
    return { ...refunded(4600n, `REF-${index}`), providerResourceId: id, externalReference: `lauril-order-${10001 + index}-attempt-1` };
  });
  expect(await run()).toMatchObject({ scanned: 100, reconciled: 100, cycleCompleted: false });
  expect(await run()).toMatchObject({ scanned: 50, reconciled: 50, cycleCompleted: true });
  expect(f.client.paymentRefund.rows.every((r) => r.status === "CONFIRMED")).toBe(true);
  expect(f.gateway.getPaymentState).toHaveBeenCalledTimes(150);
  expect(f.gateway.refundOrder).not.toHaveBeenCalled(); expect(f.sales).toHaveLength(0);
  expect(await run()).toMatchObject({ scanned: 0 });
});
