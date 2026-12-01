import { expect, it, vi } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { scopedManifestSchema, validateScopedEnvironment, scopedUnitOfWork, scopedCandidateClient,
  independentCheckpoint, reconcileScopedFixture, type ScopedManifest } from "../scripts/validate-b1-scoped-reconciliation";
import { getOnlyTransport } from "../scripts/validate-b1-staging";
import { PrismaPaymentConfirmationUnitOfWork } from "@/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { FinalizeMercadoPagoPayment } from "@/modules/payments/application/finalize-mercado-pago-payment";
import { createPaymentRefund } from "@/modules/payments/domain/payment-refund";
import { PaymentGatewayError } from "@/modules/payments/infrastructure/mercado-pago-orders-gateway";
import { authoritative, now, paymentRaceFixture, webhookInput } from "./helpers/payment-race-fixture";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const at = new Date(now.getTime() + 600_000);
const resourceId = "ORDTSTSCOPED";
const head = "a".repeat(40);
function manifest(t: ScopedManifest["allowlist"][number]): ScopedManifest {
  return { mode: "reconcile-scoped", approval: "LOCAL-TEST-ONLY", runId: randomUUID(), application: "Lauril Ecommerce",
    environment: "staging-test", testCredentialsAndUnchangedWebhooksConfirmed: true,
    database: "lauril_ecommerce_staging", appUrl: "https://staging.tecnoclean.shop", mongoHost: "staging.example.mongodb.net",
    sourceHead: head, expiresAt: new Date(at.getTime() + 3600_000).toISOString(), allowlist: [t] };
}
async function fixture(providerRefundId: string | null = "REFKNOWN") {
  const f = paymentRaceFixture(); await f.start();
  Object.assign(f.client.paymentAttempt.rows[0]!, { providerResourceId: resourceId });
  const external = authoritative({ providerResourceId: resourceId });
  await new FinalizeMercadoPagoPayment(f.gateway, new PrismaPaymentConfirmationUnitOfWork(f.client as unknown as PrismaClient)).execute(f.attempt.id, external, now);
  const refund = { ...createPaymentRefund({ paymentAttemptId: f.attempt.id, provider: "MERCADO_PAGO", providerResourceId: resourceId,
    kind: "FULL", amountInCents: 4600n, paymentTransactionId: null }, now), status: "SUBMITTED", providerRefundId };
  await f.client.paymentRefund.create({ data: refund });
  const t = { orderId: f.attempt.orderId, orderNumber: "10001", attemptId: f.attempt.id, attemptNumber: 1,
    resourceId, totalInCents: "4600", refundId: refund.id, refundInCents: "4600", keySha256: hash(refund.idempotencyKey), providerRefundId };
  const m = manifest(t);
  f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerResourceId: resourceId, providerStatus: "refunded", providerStatusDetail: "refunded",
    refundedAmountInCents: 4600n, refunds: [{ providerRefundId: "REFKNOWN", amountInCents: 4600n, status: "processed" }] }));
  // Model Prisma's query extension, preserving the fixture's evaluated WHERE clauses.
  type Args = Parameters<typeof f.client.paymentAttempt.findMany>[0];
  type Extension = { query: { paymentAttempt: { findMany: (input: { args: Args; query: typeof f.client.paymentAttempt.findMany }) => unknown } } };
  const prisma = { ...f.client, $extends: (e: Extension) => ({ ...f.client, paymentAttempt: { ...f.client.paymentAttempt,
    findMany: (args: Args) => e.query.paymentAttempt.findMany({ args, query: f.client.paymentAttempt.findMany }) } }) } as unknown as PrismaClient;
  return { f, t, m, prisma, uow: scopedUnitOfWork(new PrismaPaymentConfirmationUnitOfWork(prisma), t, () => {}) };
}
function all(f: Awaited<ReturnType<typeof fixture>>["f"]) {
  return structuredClone({ orders: f.client.order.rows, attempts: f.client.paymentAttempt.rows, refunds: f.client.paymentRefund.rows,
    inventory: f.client.inventory.rows, sales: f.sales, history: f.client.orderStatusHistory.rows, events: f.client.paymentEvent.rows,
    audit: f.client.auditLog.rows, checkpoint: f.client.paymentReconciliationCheckpoint.rows });
}

it("guardas de staging rechazan entorno, identidad, autorización y pedidos protegidos antes de conectar", async () => {
  const { m } = await fixture();
  const env = { NODE_ENV: "test" as const, B1_STAGING_MONGODB_URI: "mongodb+srv://private:secret@staging.example.mongodb.net/lauril_ecommerce_staging",
    B1_STAGING_APP_URL: m.appUrl, B1_STAGING_MP_ACCESS_TOKEN: "TEST-PRIVATE" };
  const release = "/root/ecommerce-lauril-staging/releases/b1-candidate";
  expect(validateScopedEnvironment(m, env, head, release, at.getTime())).toEqual(m);
  for (const bad of [{ ...env, B1_STAGING_APP_URL: "https://tecnoclean.shop" }, { ...env, B1_STAGING_MP_ACCESS_TOKEN: "" },
    { ...env, B1_STAGING_MONGODB_URI: "mongodb://127.0.0.1/lauril_ecommerce_staging" },
    { ...env, B1_STAGING_MONGODB_URI: env.B1_STAGING_MONGODB_URI.replace("/lauril_ecommerce_staging", "/production") },
    { ...env, B1_STAGING_MONGODB_URI: env.B1_STAGING_MONGODB_URI.replace("staging.example", "other.example") },
    { ...env, B1_STAGING_MONGODB_URI: env.B1_STAGING_MONGODB_URI + "?tlsInsecure=true" }]) {
    expect(() => validateScopedEnvironment(m, bad, head, release, at.getTime())).toThrow();
  }
  expect(() => validateScopedEnvironment(m, env, "b".repeat(40), release, at.getTime())).toThrow("B1_SOURCE_MISMATCH");
  expect(() => validateScopedEnvironment(m, env, head, "/root/ecommerce-lauril", at.getTime())).toThrow("B1_RELEASE_MISMATCH");
  expect(() => validateScopedEnvironment(m, env, head, release, at.getTime() + 3600_000)).toThrow("B1_APPROVAL_EXPIRED");
  for (const n of ["10021", "10033", "010021"]) expect(() => scopedManifestSchema.parse({ ...m, allowlist: [{ ...m.allowlist[0], orderNumber: n }] })).toThrow();
  expect(() => scopedManifestSchema.parse({ ...m, allowlist: [m.allowlist[0], m.allowlist[0]] })).toThrow();
  expect(() => scopedManifestSchema.parse({ ...m, environment: "production" })).toThrow();
});

it("guarda transaccional revierte escritura autorizada si se intenta tocar otro pedido o efectos físicos", async () => {
  const { f, uow, t } = await fixture(); const before = all(f);
  const forbidden: Array<(tx: Parameters<Parameters<typeof uow.run>[0]>[0]) => Promise<unknown>> = [
    tx => tx.transitionOrderRefund({ orderId: randomUUID(), fromStatus: "PAID", toStatus: "REFUNDED", changedAt: at, reason: "test" }),
    tx => tx.updateRefund({ id: randomUUID(), status: "CONFIRMED" }),
    tx => tx.updateAttempt({ ...f.attempt, id: randomUUID(), providerStatus: "refunded" }),
    tx => tx.findAttempt(randomUUID()), tx => tx.findOrder(randomUUID()), tx => tx.findActiveRefund(randomUUID()),
    tx => tx.convertInventory({ id: "inventory-1", expectedVersion: 8, stockOnHand: 1, stockReserved: 0 }),
    tx => tx.markOrderPaid(t.orderId, at), tx => tx.createPaidHistory(t.orderId, at),
    tx => tx.finishEvent("event", t.attemptId, at), tx => tx.findEvent("event"),
    tx => tx.createSaleMovement({ inventoryId: "inventory-1", quantity: -1, stockBefore: 98, stockAfter: 97, orderId: t.orderId, createdAt: at }),
    tx => tx.createRefund(createPaymentRefund({ paymentAttemptId: t.attemptId, provider: "MERCADO_PAGO", providerResourceId: resourceId, kind: "FULL", amountInCents: 4600n, paymentTransactionId: null })),
  ];
  for (const action of forbidden) {
    await expect(uow.run(async tx => { await tx.updateRefund({ id: t.refundId, status: "CONFIRMED" }); await action(tx); })).rejects.toThrow("B1_SCOPE_VIOLATION");
    expect(all(f)).toEqual(before);
  }
});

it("relee identidad real dentro de la transacción y bloquea pedidos protegidos y refund ajeno", async () => {
  for (const n of [10021n, 10033n]) {
    const { f, uow } = await fixture(); f.order.number = n; const before = all(f);
    await expect(uow.run(async () => {})).rejects.toThrow("B1_SCOPE_VIOLATION"); expect(all(f)).toEqual(before);
  }
  for (const change of ["orderId", "resourceId", "refundId", "refundKey"]) {
    const { f, uow } = await fixture();
    if (change === "orderId") f.client.paymentAttempt.rows[0]!.orderId = randomUUID();
    if (change === "resourceId") f.client.paymentAttempt.rows[0]!.providerResourceId = "ORDTSTOTHER";
    if (change === "refundId") f.client.paymentRefund.rows[0]!.id = randomUUID();
    if (change === "refundKey") f.client.paymentRefund.rows[0]!.idempotencyKey = "other";
    const before = all(f); await expect(uow.run(async () => {})).rejects.toThrow("B1_SCOPE_VIOLATION"); expect(all(f)).toEqual(before);
  }
});

it("vencimiento durante transacción revierte incluso una actualización permitida", async () => {
  const { f, prisma, t } = await fixture(); let valid = true; const before = all(f);
  const uow = scopedUnitOfWork(new PrismaPaymentConfirmationUnitOfWork(prisma), t, () => { if (!valid) throw Error("B1_APPROVAL_EXPIRED"); });
  await expect(uow.run(async tx => { await tx.updateRefund({ id: t.refundId, status: "CONFIRMED" }); valid = false; })).rejects.toThrow("B1_APPROVAL_EXPIRED");
  expect(all(f)).toEqual(before);
});

it("selector Prisma se restringe antes del límite y checkpoint es independiente con CAS", async () => {
  const { t } = await fixture(); const query = vi.fn().mockResolvedValue([]);
  const source = { $extends: (e: { query: { paymentAttempt: { findMany: (i: unknown) => unknown } } }) => e.query.paymentAttempt.findMany({ args: { where: { provider: "MERCADO_PAGO" }, take: 25 }, query }) };
  await scopedCandidateClient(source as unknown as PrismaClient, t);
  expect(query).toHaveBeenCalledWith({ where: { AND: [{ provider: "MERCADO_PAGO" }, { id: t.attemptId, orderId: t.orderId, providerResourceId: resourceId }] }, take: 25 });
  const a = independentCheckpoint(), b = independentCheckpoint(); await a.getOrCreate(now); await b.getOrCreate(at);
  expect(await a.compareAndSet(3, { cycleCutoff: null, cursor: null })).toBe(false);
  expect(await a.compareAndSet(0, { cycleCutoff: null, cursor: null })).toBe(true);
  expect(await b.get()).toMatchObject({ version: 0, cycleCutoff: at });
});

it("transporte del runner sólo permite GET al recurso autorizado y bloquea Request POST y destinos ajenos", async () => {
  const { t } = await fixture(); const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}")); const record = vi.fn(async () => {});
  const get = getOnlyTransport(t.resourceId, send, record); const url = "https://api.mercadopago.com/v1/orders/" + t.resourceId;
  for (const invoke of [() => get(url, { method: "POST" }), () => get(new Request(url, { method: "POST" })),
    () => get(url + "/refund", { method: "GET" }), () => get(url.replace(t.resourceId, "ORDTSTOTHER")),
    () => get(url.replace("api.mercadopago.com", "elsewhere.test")), () => get(url + "?token=PRIVATE")]) await expect(invoke()).rejects.toThrow();
  expect(send).not.toHaveBeenCalled(); expect(record).not.toHaveBeenCalled();
  await get(url, { method: "GET", redirect: "follow" }); expect(send).toHaveBeenCalledWith(url, { method: "GET", redirect: "error" });
});

it("bucle real recupera únicamente fixture conocido sin tocar centinelas, inventario ni checkpoint global", async () => {
  const { f, prisma, m } = await fixture();
  for (const n of [10021n, 10033n]) f.client.order.rows.push({ id: randomUUID(), number: n, status: "PAID" });
  f.client.paymentReconciliationCheckpoint.rows.push({ id: "mercado-pago-reconciliation", version: 42 });
  const before = all(f);
  expect((await reconcileScopedFixture(prisma, m, f.gateway, () => at)).summary).toMatchObject({ scanned: 1, reconciled: 1, failed: 0 });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED");
  expect(f.client.order.rows.slice(1)).toEqual(before.orders.slice(1)); expect(f.inventory).toEqual(before.inventory[0]);
  expect(f.sales).toEqual(before.sales); expect(f.client.paymentReconciliationCheckpoint.rows).toEqual(before.checkpoint);
  expect(f.gateway.refundOrder).not.toHaveBeenCalled(); expect(f.gateway.createCheckout).toHaveBeenCalledTimes(1);
});

it("timeout GET no altera fixture; sin ID externo la recuperación queda en revisión sin reenvío", async () => {
  const { f, prisma, m } = await fixture(null); const before = all(f);
  f.gateway.getPaymentState.mockRejectedValueOnce(new PaymentGatewayError("TIMEOUT", "safe"));
  expect((await reconcileScopedFixture(prisma, m, f.gateway, () => at)).summary).toMatchObject({ failed: 1 }); expect(all(f)).toEqual(before);
  expect((await reconcileScopedFixture(prisma, m, f.gateway, () => at)).summary).toMatchObject({ requiresReview: 1 });
  expect(f.client.paymentRefund.rows[0]).toMatchObject({ status: "REQUIRES_REVIEW", failureCode: "refund_correlation_unproven" });
  expect(f.gateway.refundOrder).not.toHaveBeenCalled(); expect(f.sales).toEqual(before.sales);
});

it("webhook que gana durante GET no se degrada; recurso externo ajeno aborta sin escribir", async () => {
  const { f, prisma, m } = await fixture();
  const external = await f.gateway.getPaymentState(resourceId);
  const gateway = { ...f.gateway, getPaymentState: async () => { await f.webhook.execute({ ...webhookInput("scoped-race"), providerResourceId: resourceId }); return external; } };
  expect((await reconcileScopedFixture(prisma, m, gateway, () => at)).summary).toMatchObject({ skipped: 1 });
  expect(f.client.paymentRefund.rows[0]!.status).toBe("CONFIRMED"); expect(f.sales).toHaveLength(1);
  const other = await fixture(); const before = all(other.f);
  other.f.gateway.getPaymentState.mockResolvedValue(authoritative({ providerResourceId: "ORDTSTOTHER" }));
  await expect(reconcileScopedFixture(other.prisma, other.m, other.f.gateway, () => at)).rejects.toThrow("B1_SCOPE_VIOLATION");
  expect(all(other.f)).toEqual(before);
});


it("Mongo efímero: selector y transacciones reales aíslan fixture de dos pedidos protegidos elegibles", async () => {
  const { assertLabConfiguration, startIsolatedMongo, createRunDirectory } = await import("../scripts/b1-reg03-lab");
  const { createFixture } = await import("../scripts/validate-b1-reg03");
  const { PrismaClient } = await import("../src/generated/prisma/client");
  const { PrismaPaymentAttemptRepository } = await import("../src/modules/payments/infrastructure/prisma-payment-attempt-repository");
  const { execFile } = await import("node:child_process"); const { promisify } = await import("node:util");
  const { writeFile } = await import("node:fs/promises"); const { join } = await import("node:path");
  assertLabConfiguration(process.env, []);
  const directory = await createRunDirectory(); const mongo = await startIsolatedMongo(directory);
  const prisma = new PrismaClient({ datasourceUrl: mongo.uri }); const exec = promisify(execFile);
  try {
    const env = { ...process.env, MONGODB_URI: mongo.uri };
    await exec(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], { env, windowsHide: true });
    await exec(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/ensure-mongodb-indexes.ts"], { env, windowsHide: true });
    const target = await createFixture(prisma);
    const attempts = new PrismaPaymentAttemptRepository(prisma);
    const attempt = await attempts.acquireActive({ orderId: target.orderId, provider: "MERCADO_PAGO", amountInCents: 450000n, currency: "ARS", createdAt: new Date() });
    await attempts.updateSnapshot({ id: attempt.id, status: "PENDING", providerResourceId: resourceId, checkoutUrl: null,
      providerStatus: "created", providerStatusDetail: null, approvedAt: null, rejectedAt: null, refundedAmountInCents: 0n });
    const state = authoritative({ providerResourceId: resourceId, externalReference: "lauril-order-1-attempt-1", totalAmountInCents: 450000n, totalPaidAmountInCents: 450000n });
    const gateway = { createCheckout: vi.fn(), refundOrder: vi.fn(), getPaymentState: vi.fn().mockResolvedValue(state) };
    await new FinalizeMercadoPagoPayment(gateway, new PrismaPaymentConfirmationUnitOfWork(prisma)).execute(attempt.id, state, new Date());
    const refund = createPaymentRefund({ paymentAttemptId: attempt.id, provider: "MERCADO_PAGO", providerResourceId: resourceId, kind: "FULL", amountInCents: 450000n, paymentTransactionId: null });
    await prisma.paymentRefund.create({ data: { ...refund, status: "SUBMITTED", providerRefundId: "REFKNOWN" } });
    const originalOrder = await prisma.order.findUniqueOrThrow({ where: { id: target.orderId } });
    const originalAttempt = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
    for (const n of [10021n, 10033n]) {
      const cart = await prisma.cart.create({ data: { expiresAt: new Date(Date.now() + 3600_000) } });
      const order = await prisma.order.create({ data: { ...originalOrder, id: randomUUID(), number: n, cartId: cart.id, checkoutKeyHash: randomUUID() } });
      const foreign = await prisma.paymentAttempt.create({ data: { ...originalAttempt, id: randomUUID(), orderId: order.id, providerResourceId: "ORDTSTPROTECTED" + n, idempotencyKey: randomUUID() } });
      await prisma.paymentRefund.create({ data: { ...refund, id: randomUUID(), paymentAttemptId: foreign.id, providerResourceId: foreign.providerResourceId!, status: "SUBMITTED", providerRefundId: "REF" + n, idempotencyKey: randomUUID() } });
    }
    await prisma.paymentReconciliationCheckpoint.create({ data: { id: "mercado-pago-reconciliation", version: 42 } });
    const outsiders = async () => ({
      orders: await prisma.order.findMany({ where: { id: { not: target.orderId } }, orderBy: { id: "asc" } }),
      attempts: await prisma.paymentAttempt.findMany({ where: { id: { not: attempt.id } }, orderBy: { id: "asc" } }),
      refunds: await prisma.paymentRefund.findMany({ where: { id: { not: refund.id } }, orderBy: { id: "asc" } }),
      inventory: await prisma.inventory.findMany({ orderBy: { id: "asc" } }),
      movements: await prisma.inventoryMovement.findMany({ orderBy: { id: "asc" } }),
      events: await prisma.paymentEvent.findMany(), audits: await prisma.auditLog.findMany(),
      globalCheckpoint: await prisma.paymentReconciliationCheckpoint.findMany(),
    });
    const before = await outsiders();
    const t = { orderId: target.orderId, orderNumber: "1", attemptId: attempt.id, attemptNumber: 1, resourceId,
      totalInCents: "450000", refundId: refund.id, refundInCents: "450000", keySha256: hash(refund.idempotencyKey), providerRefundId: "REFKNOWN" };
    const m = manifest(t); const testNow = new Date(Date.now() + 301000); m.expiresAt = new Date(testNow.getTime() + 60000).toISOString();
    // Injected local test clock only; the CLI has no time override and never edits dates.
    gateway.getPaymentState.mockResolvedValue({ ...state, providerStatus: "refunded", providerStatusDetail: "refunded", refundedAmountInCents: 450000n,
      refunds: [{ providerRefundId: "REFKNOWN", amountInCents: 450000n, status: "processed" }] });
    const rollback = scopedUnitOfWork(new PrismaPaymentConfirmationUnitOfWork(prisma), t, () => {});
    await expect(rollback.run(async tx => { await tx.updateRefund({ id: refund.id, status: "CONFIRMED" }); await tx.findOrder(before.orders[0]!.id); })).rejects.toThrow("B1_SCOPE_VIOLATION");
    expect((await prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe("SUBMITTED");
    const early = await reconcileScopedFixture(prisma, m, gateway);
    expect(early.summary.scanned).toBe(0); expect(gateway.getPaymentState).not.toHaveBeenCalled();
    expect(await outsiders()).toEqual(before);
    const result = await reconcileScopedFixture(prisma, m, gateway, () => testNow);
    expect(result.summary).toMatchObject({ scanned: 1, reconciled: 1, failed: 0 });
    expect((await prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe("CONFIRMED");
    expect(await outsiders()).toEqual(before); expect(gateway.refundOrder).not.toHaveBeenCalled(); expect(gateway.createCheckout).not.toHaveBeenCalled();
    expect(gateway.getPaymentState).toHaveBeenCalledExactlyOnceWith(resourceId);
    const stringify = (v: unknown) => JSON.stringify(v, (_, x: unknown) => typeof x === "bigint" ? x.toString() : x);
    const digest = (v: unknown) => hash(stringify(v));
    await writeFile(join(directory, "scoped-isolation-evidence.json"), stringify({ validationLevel: "isolated-real-mongodb-injected-local-clock-provider-stub", status: "passed",
      protectedOrdersSyntheticOnly: ["10021", "10033"], outsiderBeforeSha256: digest(before), outsiderAfterSha256: digest(await outsiders()),
      result, fixtureRefundConfirmed: true, physicalEffects: 0, financialPosts: 0, globalCheckpointUnchanged: true, rollbackVerified: true,
      limitations: ["No remote operations or real webhooks", "Local injected clock; not external grace evidence"] }) + "\n");
    console.info(JSON.stringify({ isolationEvidence: join(directory, "scoped-isolation-evidence.json") }));
  } finally { await prisma.$disconnect(); await mongo.close(); }
}, 90000);
