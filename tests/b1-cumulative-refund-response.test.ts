import { expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { RequestPaymentRefund } from "@/modules/payments/application/request-payment-refund";
import { FinalizeMercadoPagoPayment } from "@/modules/payments/application/finalize-mercado-pago-payment";
import { PrismaAdminPaymentRefundRepository } from "@/modules/payments/infrastructure/prisma-admin-payment-refund-repository";
import { PrismaPaymentRefundRepository } from "@/modules/payments/infrastructure/prisma-payment-refund-repository";
import { PrismaPaymentConfirmationUnitOfWork } from "@/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { MercadoPagoOrdersGateway } from "@/modules/payments/infrastructure/mercado-pago-orders-gateway";
import { authoritative, now, orderId, paymentRaceFixture } from "./helpers/payment-race-fixture";

it("REG-05: respuesta acumulativa confirma el nuevo parcial y permite FULL sin crear solicitudes por el formulario obsoleto", async () => {
  const f = paymentRaceFixture();
  await f.start();
  f.order.totalInCents = 450000n;
  f.client.paymentAttempt.rows[0]!.amountInCents = 450000n;
  const prisma = f.client as unknown as PrismaClient;
  const remoteRefunds = [{ id: "REF-OLD", amount: "1500.00", status: "processed" }];
  const remote = () => authoritative({
    totalAmountInCents: 450000n, totalPaidAmountInCents: 450000n,
    paymentTransactionId: "PAY", providerStatusDetail: remoteRefunds.length === 3 ? "refunded" : "partially_refunded",
    refundedAmountInCents: remoteRefunds.length === 1 ? 150000n : remoteRefunds.length === 2 ? 250000n : 450000n,
    refunds: remoteRefunds.map(r => ({ providerRefundId: r.id, amountInCents: BigInt(r.amount.split(".")[0]!) * 100n, status: r.status })),
  });
  const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "POST") remoteRefunds.push(remoteRefunds.length === 1
      ? { id: "REF-NEW", amount: "1000.00", status: "processed" }
      : { id: "REF-LAST", amount: "2000.00", status: "processed" });
    return new Response(JSON.stringify({
      id: "MP-RACE-1", status: "processed", status_detail: remote().providerStatusDetail,
      external_reference: "lauril-order-10001-attempt-1", currency: "ARS",
      total_amount: "4500.00", total_paid_amount: "4500.00",
      transactions: { payments: [{ id: "PAY" }], refunds: [...remoteRefunds].reverse() },
    }));
  });
  const gateway = new MercadoPagoOrdersGateway("TEST_ONLY", "https://example.test", { fetchFn });
  const finalizer = new FinalizeMercadoPagoPayment(gateway, new PrismaPaymentConfirmationUnitOfWork(prisma));
  await finalizer.execute(f.attempt.id, authoritative({ totalAmountInCents: 450000n, totalPaidAmountInCents: 450000n }), now);
  await finalizer.execute(f.attempt.id, remote(), now);
  const inventory = structuredClone(f.inventory);
  const service = new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(prisma), new PrismaPaymentRefundRepository(prisma), gateway);
  const input = { orderId, actorUserId: "admin", amountInCents: 100000n, expectedRemainingInCents: 300000n };
  const submitted = await service.execute(input, now);
  expect(submitted).toMatchObject({ status: "SUBMITTED", providerRefundId: "REF-NEW" });
  await expect(service.execute({ ...input, amountInCents: 50000n }, now)).rejects.toThrow("solicitud de reembolso activa");
  expect(f.client.paymentRefund.rows).toHaveLength(1);
  await finalizer.execute(f.attempt.id, await gateway.getPaymentState("MP-RACE-1"), now);
  expect(f.client.paymentRefund.rows[0]).toMatchObject({ status: "CONFIRMED", providerRefundId: "REF-NEW" });
  expect(f.attempt.refundedAmountInCents).toBe(250000n);
  await expect(service.execute(input, now)).rejects.toThrow("El saldo cambió");
  expect(f.client.paymentRefund.rows).toHaveLength(1);
  const full = await service.execute({ ...input, amountInCents: null, expectedRemainingInCents: 200000n }, now);
  expect(full).toMatchObject({ kind: "FULL", amountInCents: 200000n, providerRefundId: "REF-LAST" });
  await finalizer.execute(f.attempt.id, await gateway.getPaymentState("MP-RACE-1"), now);
  expect(f.attempt).toMatchObject({ status: "REFUNDED", refundedAmountInCents: 450000n });
  expect(f.client.paymentRefund.rows.map(r => r.status)).toEqual(["CONFIRMED", "CONFIRMED"]);
  expect(f.client.auditLog.rows).toHaveLength(2);
  expect(fetchFn.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2);
  expect(f.inventory).toEqual(inventory);
  expect(f.sales).toHaveLength(1);
});

it.each([
  { name: "sólo aparece un ID anterior aunque coincida el importe", rows: [{ id: "OLD", amount: "1000.00" }], previous: ["OLD"] },
  { name: "dos IDs nuevos del mismo importe", rows: [{ id: "A", amount: "1000.00" }, { id: "B", amount: "1000.00" }], previous: [] },
  { name: "dos IDs nuevos aunque sólo un importe coincida", rows: [{ id: "A", amount: "1000.00" }, { id: "B", amount: "1500.00" }], previous: [] },
  { name: "un ID nuevo con importe distinto", rows: [{ id: "NEW", amount: "1500.00" }], previous: [] },
])("no atribuye el refund cuando $name", async ({ rows, previous }) => {
  const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ transactions: { refunds: rows } })));
  const gateway = new MercadoPagoOrdersGateway("TEST_ONLY", "https://example.test", { fetchFn });
  expect(await gateway.refundOrder({ providerResourceId: "MP", idempotencyKey: "test-key", kind: "PARTIAL",
    amountInCents: 100000n, paymentTransactionId: "PAY", previousProviderRefundIds: previous })).toMatchObject({ providerRefundId: null });
  expect(fetchFn).toHaveBeenCalledTimes(1);
});
