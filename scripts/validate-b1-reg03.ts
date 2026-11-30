import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaClient } from "../src/generated/prisma/client";
import { FinalizeMercadoPagoPayment } from "../src/modules/payments/application/finalize-mercado-pago-payment";
import { RequestPaymentRefund } from "../src/modules/payments/application/request-payment-refund";
import { RECONCILIATION_GRACE_MS, ReconcileMercadoPagoPayments, type ReconciliationLog } from "../src/modules/payments/application/reconcile-mercado-pago-payments";
import { PrismaPaymentAttemptRepository } from "../src/modules/payments/infrastructure/prisma-payment-attempt-repository";
import { PrismaAdminPaymentRefundRepository } from "../src/modules/payments/infrastructure/prisma-admin-payment-refund-repository";
import { PrismaPaymentRefundRepository } from "../src/modules/payments/infrastructure/prisma-payment-refund-repository";
import { PrismaPaymentConfirmationUnitOfWork } from "../src/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { PrismaPaymentReconciliationCheckpointRepository } from "../src/modules/payments/infrastructure/prisma-payment-reconciliation-checkpoint-repository";
import { MercadoPagoOrdersGateway } from "../src/modules/payments/infrastructure/mercado-pago-orders-gateway";
import { assertLabConfiguration, createRunDirectory, createTransportGate, evidenceJson, fingerprint,
  startIsolatedMongo, startProviderSimulator } from "./b1-reg03-lab";

const total = 450000n;
const project = resolve(import.meta.dirname, "..");

// Only creates synthetic initial PENDING_PAYMENT data in a newly owned database.
// PAID, SALE, refund creation and confirmation go through the real use cases.
export async function createFixture(prisma: PrismaClient, orderLifetimeMs = 3600_000) {
  const product = await prisma.product.create({ data: { name: "REG03 ficticio", slug: randomUUID() } });
  const variant = await prisma.productVariant.create({ data: { productId: product.id, sku: randomUUID(), name: "LAB", priceInCents: total } });
  const inventory = await prisma.inventory.create({ data: { variantId: variant.id, stockOnHand: 100, stockReserved: 1 } });
  const cart = await prisma.cart.create({ data: { expiresAt: new Date(Date.now() + 3600_000) } });
  const shipping = await prisma.shippingMethod.create({ data: { code: randomUUID(), name: "LAB", type: "PICKUP", requiresAddress: false } });
  const actor = await prisma.user.create({ data: { email: "actor@example.test", firstName: "LAB", lastName: "REG03", passwordHash: "DISABLED-LAB-ONLY" } });
  const order = await prisma.order.create({ data: {
    number: 1n, cartId: cart.id, shippingMethodId: shipping.id, checkoutKeyHash: randomUUID(),
    buyerFirstName: "LAB", buyerLastName: "REG03", buyerEmail: "buyer@example.test", buyerPhone: "000",
    shippingMethodName: "LAB", shippingMethodType: "PICKUP", shippingRequiresAddress: false,
    itemsSubtotalInCents: total, shippingAmountInCents: 0n, totalInCents: total,
    paymentExpiresAt: new Date(Date.now() + orderLifetimeMs), reservationReleasedAt: null,
    items: { create: { productId: product.id, productVariantId: variant.id, productName: "LAB", variantName: "LAB",
      sku: variant.sku, unitPriceInCents: total, quantity: 1, subtotalInCents: total } },
  } });
  return { orderId: order.id, inventoryId: inventory.id, actorUserId: actor.id };
}

export async function snapshot(prisma: PrismaClient, target: { orderId: string; inventoryId: string }, attemptId: string) {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: target.orderId },
    select: { id: true, status: true, totalInCents: true, currency: true, reservationReleasedAt: true } });
  const attempt = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId },
    select: { id: true, orderId: true, status: true, providerResourceId: true, amountInCents: true, refundedAmountInCents: true } });
  const refunds = await prisma.paymentRefund.findMany({ where: { paymentAttemptId: attemptId }, orderBy: { id: "asc" },
    select: { id: true, paymentAttemptId: true, providerResourceId: true, providerRefundId: true, kind: true,
      amountInCents: true, status: true, confirmedAt: true, failureCode: true, idempotencyKey: true } });
  return { order, attempt, remainingInCents: attempt.amountInCents - attempt.refundedAmountInCents,
    refunds: refunds.map(({ idempotencyKey, ...row }) => ({ ...row, keySha256: fingerprint(idempotencyKey) })),
    history: await prisma.orderStatusHistory.findMany({ where: { orderId: target.orderId }, orderBy: { id: "asc" },
      select: { id: true, fromStatus: true, toStatus: true, createdAt: true } }),
    inventory: await prisma.inventory.findUniqueOrThrow({ where: { id: target.inventoryId },
      select: { id: true, stockOnHand: true, stockReserved: true, version: true } }),
    movements: await prisma.inventoryMovement.findMany({ where: { inventoryId: target.inventoryId }, orderBy: { id: "asc" },
      select: { id: true, type: true, quantity: true, stockBefore: true, stockAfter: true, referenceType: true, referenceId: true } }),
    events: await prisma.paymentEvent.count(),
    audits: await prisma.auditLog.count({ where: { entityId: target.orderId, action: "payment.refund_request" } }),
  };
}

export async function validateReg03() {
  assertLabConfiguration(process.env, process.argv.slice(2));
  const sourceHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: project, encoding: "utf8", windowsHide: true }).trim();
  const sourceDirty = execFileSync("git", ["status", "--porcelain"], { cwd: project, encoding: "utf8", windowsHide: true }).trim().length > 0;
  const sourceFilesSha256 = Object.fromEntries(await Promise.all(["scripts/validate-b1-reg03.ts", "scripts/b1-reg03-lab.ts"]
    .map(async (name) => [name, fingerprint(await readFile(join(project, name), "utf8"))])));
  const trackedDiffSha256 = fingerprint(execFileSync("git", ["diff", "HEAD", "--", "src", "prisma", "package.json"],
    { cwd: project, encoding: "utf8", windowsHide: true }));
  const directory = await createRunDirectory();
  const file = join(directory, "evidence.json");
  const evidence: Record<string, unknown> = { schemaVersion: 1, goal: "GOAL-B1-02", scenario: "REG-03-FULL-known",
    validationLevel: "isolated-mongodb-local-http-simulator", sourceHead, sourceDirty, sourceFilesSha256, trackedDiffSha256, startedAt: new Date(),
    status: "running", reg03Approved: false,
    limitations: ["No Mercado Pago ni staging", "No entrega ni retención de webhooks reales",
      "No prueba de índices, concurrencia o rendimiento productivos", "Un FULL conocido; no cubre REG-04 a REG-08 ni REG-10"] };
  let mongo: Awaited<ReturnType<typeof startIsolatedMongo>> | undefined;
  let provider: Awaited<ReturnType<typeof startProviderSimulator>> | undefined;
  let prisma: PrismaClient | undefined;
  let cleanupOk = true;
  const cancellation = new AbortController();
  const cancel = () => cancellation.abort();
  process.once("SIGINT", cancel);
  process.once("SIGTERM", cancel);
  const record = async () => writeFile(file, evidenceJson(evidence) + "\n", { mode: 0o600 });
  try {
    await record();
    mongo = await startIsolatedMongo(directory);
    cancellation.signal.throwIfAborted();
    // Explicit override: never use ambient datasource configuration.
    prisma = new PrismaClient({ datasources: { db: { url: mongo.uri } }, log: [] });
    evidence.runtime = { node: process.version, mongodb: (await prisma.$runCommandRaw({ buildInfo: 1 })).version };
    assert.equal(await prisma.order.count(), 0, "REG03_DATABASE_NOT_EMPTY");
    const target = await createFixture(prisma);
    const resourceId = "LAB-REG03";
    provider = await startProviderSimulator(resourceId, "lauril-order-1-attempt-1");
    const gate = createTransportGate(provider.origin, resourceId);
    evidence.http = gate.entries;
    evidence.providerReceived = provider.received;
    const gateway = new MercadoPagoOrdersGateway("LOCAL-SIMULATOR-ONLY", "https://example.test",
      { baseUrl: provider.origin, fetchFn: gate.fetch });
    const attempts = new PrismaPaymentAttemptRepository(prisma);
    const refunds = new PrismaPaymentRefundRepository(prisma);
    const finalizer = new FinalizeMercadoPagoPayment(gateway, new PrismaPaymentConfirmationUnitOfWork(prisma));
    const attempt = await attempts.acquireActive({ orderId: target.orderId, provider: "MERCADO_PAGO", amountInCents: total, currency: "ARS", createdAt: new Date() });
    await attempts.updateSnapshot({ id: attempt.id, status: "PENDING", providerResourceId: resourceId, checkoutUrl: null,
      providerStatus: "created", providerStatusDetail: null, approvedAt: null, rejectedAt: null, refundedAmountInCents: 0n });
    assert.equal((await finalizer.execute(attempt.id, await gateway.getPaymentState(resourceId), new Date())).kind, "approved");
    const before = await snapshot(prisma, target, attempt.id);
    assert.equal(before.order.status, "PAID");
    assert.equal(before.movements.length, 1);
    assert.equal(before.movements[0]!.type, "SALE");
    assert.equal(before.movements[0]!.quantity, -1);
    assert.equal(before.inventory.stockOnHand, 99);
    assert.equal(before.inventory.stockReserved, 0);
    assert.equal(before.inventory.version, 1);
    const request = new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(prisma), refunds, gateway);
    const submitted = await request.execute({ orderId: target.orderId, actorUserId: target.actorUserId,
      amountInCents: null, expectedRemainingInCents: total });
    assert.equal(submitted.status, "SUBMITTED");
    assert.equal(submitted.providerRefundId, "LAB-REFUND");
    gate.reconcile();
    const external = await gateway.getPaymentState(resourceId);
    const pending = await snapshot(prisma, target, attempt.id);
    assert.equal(external.refundedAmountInCents, total);
    assert.equal(pending.attempt.refundedAmountInCents, 0n);
    assert.equal(pending.refunds[0]!.status, "SUBMITTED");
    evidence.before = before;
    evidence.pending = pending;
    evidence.external = { resourceId, refundId: external.refunds?.[0]?.providerRefundId,
      status: external.refunds?.[0]?.status, refundedAmountInCents: external.refundedAmountInCents };
    const logs: ReconciliationLog[] = [];
    evidence.reconciliationLogs = logs;
    // Reuse real selection and pagination. Check every returned row before the
    // reconciler can issue GET or mutate it; no global operational job invoked.
    const candidates = { listReconciliationCandidates: async (input: Parameters<typeof attempts.listReconciliationCandidates>[0]) => {
      const rows = await attempts.listReconciliationCandidates(input);
      assert.ok(rows.every((row) => row.id === attempt.id && row.orderId === target.orderId && row.refundFollowup), "REG03_SCOPE_MISMATCH");
      return rows;
    } };
    const run = () => new ReconcileMercadoPagoPayments(candidates, gateway, finalizer,
      new PrismaPaymentReconciliationCheckpointRepository(prisma!), (entry) => logs.push(entry)).execute();
    const initialSummary = await run(); // Must respect the real grace period.
    assert.equal(initialSummary.scanned, 0);
    evidence.initialSummary = initialSummary;
    const current = await attempts.findById(attempt.id);
    assert.ok(current);
    const eligibleAt = current.updatedAt.getTime() + RECONCILIATION_GRACE_MS + 1000;
    evidence.eligibleAt = new Date(eligibleAt);
    await record();
    console.info(JSON.stringify({ phase: "waiting_natural_grace", eligibleAt: new Date(eligibleAt), evidence: file }));
    while (Date.now() < eligibleAt) await delay(Math.min(30_000, eligibleAt - Date.now()), undefined, { signal: cancellation.signal });
    cancellation.signal.throwIfAborted();
    const summary = await run();
    assert.equal(summary.scanned, 1);
    assert.equal(summary.reconciled, 1);
    assert.equal(summary.failed, 0);
    assert.equal(summary.requiresReview, 0);
    const after = await snapshot(prisma, target, attempt.id);
    assert.equal(after.order.id, before.order.id);
    assert.equal(after.attempt.id, before.attempt.id);
    assert.equal(after.attempt.providerResourceId, before.attempt.providerResourceId);
    assert.equal(after.order.status, "REFUNDED");
    assert.equal(after.attempt.status, "REFUNDED");
    assert.equal(after.attempt.refundedAmountInCents, total);
    assert.equal(after.remainingInCents, 0n);
    assert.equal(after.refunds.length, 1);
    assert.equal(after.refunds[0]!.status, "CONFIRMED");
    assert.ok(after.refunds[0]!.confirmedAt);
    assert.equal(after.refunds[0]!.failureCode, null);
    for (const key of ["id", "providerRefundId", "providerResourceId", "keySha256", "amountInCents"] as const) {
      assert.equal(after.refunds[0]![key], pending.refunds[0]![key]);
    }
    assert.deepEqual(after.inventory, before.inventory);
    assert.deepEqual(after.movements, before.movements);
    assert.equal(after.events, 0);
    assert.equal(after.audits, 1);
    assert.equal(after.history.length, before.history.length + 1);
    assert.equal(after.history.filter((row) => row.toStatus === "REFUNDED").length, 1);
    const repeat = await run();
    assert.equal(repeat.scanned, 0);
    assert.deepEqual(await snapshot(prisma, target, attempt.id), after);
    assert.equal(gate.entries.filter((entry) => entry.method === "POST").length, 1);
    assert.ok(gate.entries.every((entry) => entry.allowed && (entry.phase !== "reconciliation" || entry.method === "GET")));
    assert.deepEqual(provider.received, gate.entries.map(({ method, path }) => ({ method, path })));
    evidence.after = after;
    evidence.summary = summary;
    evidence.repeatSummary = repeat;
    evidence.counts = { GET: gate.entries.filter((entry) => entry.method === "GET").length, POST: 1,
      reconciliationPOST: 0, providerRefunds: 1 };
    evidence.status = "passed";
  } catch {
    evidence.status = "failed";
    // No raw exceptions: drivers/HTTP errors can contain credentials or bodies.
    evidence.failureCode = "REG03_VALIDATION_FAILED";
    process.exitCode = 1;
  } finally {
    try { await prisma?.$disconnect(); } catch { cleanupOk = false; }
    try { await provider?.close(); } catch { cleanupOk = false; }
    try { await mongo?.close(); } catch { cleanupOk = false; }
    evidence.cleanupOk = cleanupOk;
    if (!cleanupOk) { evidence.status = "failed"; process.exitCode = 1; }
    evidence.finishedAt = new Date();
    await record();
    process.removeListener("SIGINT", cancel);
    process.removeListener("SIGTERM", cancel);
    console.info(JSON.stringify({ status: evidence.status, evidence: file, cleanupOk, reg03Approved: false }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  validateReg03().catch(() => {
    console.error(JSON.stringify({ status: "failed", failureCode: "REG03_UNSAFE_OR_UNAVAILABLE", reg03Approved: false }));
    process.exitCode = 1;
  });
}
