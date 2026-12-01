// Operational validation only: never imported by routes or production composition.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { PrismaClient } from "../src/generated/prisma/client";
import type { PaymentAttempt } from "../src/modules/payments/domain/payment";
import type { PaymentRefund } from "../src/modules/payments/domain/payment-refund";
import type { PaymentGateway } from "../src/modules/payments/application/payment-gateway";
import type { PaymentConfirmationTransaction, PaymentConfirmationUnitOfWork } from "../src/modules/payments/application/payment-confirmation-unit-of-work";
import type { PaymentReconciliationCheckpoint, PaymentReconciliationCheckpointRepository } from "../src/modules/payments/application/payment-reconciliation-checkpoint-repository";
import { ReconcileMercadoPagoPayments } from "../src/modules/payments/application/reconcile-mercado-pago-payments";
import { FinalizeMercadoPagoPayment } from "../src/modules/payments/application/finalize-mercado-pago-payment";
import { mercadoPagoExternalReference } from "../src/modules/payments/application/mercado-pago-reference";
import { PrismaPaymentAttemptRepository } from "../src/modules/payments/infrastructure/prisma-payment-attempt-repository";
import { PrismaPaymentConfirmationUnitOfWork } from "../src/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { MercadoPagoOrdersGateway } from "../src/modules/payments/infrastructure/mercado-pago-orders-gateway";
import { getOnlyTransport } from "./validate-b1-staging";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const json = (v: unknown) => JSON.stringify(v, (_, item: unknown) => typeof item === "bigint" ? item.toString() : item, 2);
const cents = z.string().regex(/^[1-9]\d*$/);
const fixtureSchema = z.object({
  orderId: z.uuid(), orderNumber: cents.refine(n => ![10021n, 10033n].includes(BigInt(n))),
  attemptId: z.uuid(), attemptNumber: z.number().int().positive(), resourceId: z.string().regex(/^ORDTST[A-Z0-9]+$/),
  totalInCents: cents, refundId: z.uuid(), refundInCents: cents, keySha256: z.string().regex(/^[a-f0-9]{64}$/),
  providerRefundId: z.string().regex(/^[A-Za-z0-9_-]{1,255}$/).nullable(),
}).strict();
export const scopedManifestSchema = z.object({
  mode: z.literal("reconcile-scoped"), approval: z.string().min(8), runId: z.uuid(),
  application: z.literal("Lauril Ecommerce"), environment: z.literal("staging-test"),
  testCredentialsAndUnchangedWebhooksConfirmed: z.literal(true),
  database: z.literal("lauril_ecommerce_staging"), appUrl: z.literal("https://staging.tecnoclean.shop"),
  mongoHost: z.string().regex(/^[a-z0-9.-]+\.mongodb\.net$/i),
  sourceHead: z.string().regex(/^[a-f0-9]{40}$/), expiresAt: z.iso.datetime(),
  allowlist: z.array(fixtureSchema).length(1),
}).strict();
export type ScopedManifest = z.infer<typeof scopedManifestSchema>;
export type ScopedFixture = z.infer<typeof fixtureSchema>;

export function validateScopedEnvironment(value: unknown, env: NodeJS.ProcessEnv, head: string, release: string, now = Date.now()) {
  const m = scopedManifestSchema.parse(value);
  assert.equal(m.sourceHead, head, "B1_SOURCE_MISMATCH");
  assert.ok(/^\/root\/ecommerce-lauril-staging\/releases\/[^/]+$/.test(release), "B1_RELEASE_MISMATCH");
  assert.equal(env.B1_STAGING_APP_URL, m.appUrl, "B1_APP_URL_MISMATCH");
  const uri = new URL(env.B1_STAGING_MONGODB_URI ?? "");
  assert.ok(uri.protocol === "mongodb+srv:" && uri.hostname === m.mongoHost && uri.pathname === "/" + m.database
    && !uri.hash && !uri.searchParams.has("authMechanismProperties")
    && [null, "true"].includes(uri.searchParams.get("tls"))
    && [null, "true"].includes(uri.searchParams.get("ssl"))
    && ["tlsInsecure", "tlsAllowInvalidCertificates", "tlsAllowInvalidHostnames"].every(key => !uri.searchParams.has(key)), "B1_DATABASE_MISMATCH");
  assert.ok(env.B1_STAGING_MP_ACCESS_TOKEN?.trim(), "B1_PRIVATE_TOKEN_REQUIRED");
  assertApproval(m, now);
  return m;
}
function assertApproval(m: ScopedManifest, now: number) {
  assert.ok(Date.parse(m.expiresAt) > now && Date.parse(m.expiresAt) - now <= 86400000, "B1_APPROVAL_EXPIRED");
}
function deny(): never { throw new Error("B1_SCOPE_VIOLATION"); }
function same(actual: unknown, expected: unknown) { if (actual !== expected) deny(); }
function assertFixture(t: ScopedFixture) { fixtureSchema.parse(t); }
function checkAttempt(a: PaymentAttempt | null, t: ScopedFixture): asserts a is PaymentAttempt {
  if (!a) deny();
  same(a.id, t.attemptId); same(a.orderId, t.orderId); same(a.provider, "MERCADO_PAGO");
  same(a.providerResourceId, t.resourceId); same(a.attemptNumber, t.attemptNumber);
  same(a.currency, "ARS"); same(a.amountInCents, BigInt(t.totalInCents));
}
function checkRefund(r: PaymentRefund | null, t: ScopedFixture) {
  if (!r) return;
  same(r.id, t.refundId); same(r.paymentAttemptId, t.attemptId); same(r.provider, "MERCADO_PAGO");
  same(r.providerResourceId, t.resourceId); same(r.amountInCents, BigInt(t.refundInCents));
  same(hash(r.idempotencyKey), t.keySha256); same(r.providerRefundId, t.providerRefundId);
}

// Guards run INSIDE the same transaction/retry as each real finalizer operation.
// Only refund-followup writes are allowed. No physical effects or new operations.
export function scopedUnitOfWork(inner: PaymentConfirmationUnitOfWork, t: ScopedFixture, check: () => void): PaymentConfirmationUnitOfWork {
  assertFixture(t);
  return { run: work => inner.run(async tx => {
    check();
    const order = await tx.findOrder(t.orderId);
    if (!order || [10021n, 10033n].includes(order.number)) deny();
    same(order.id, t.orderId); same(order.number, BigInt(t.orderNumber));
    same(order.currency, "ARS"); same(order.totalInCents, BigInt(t.totalInCents));
    if (!["PAID", "PARTIALLY_REFUNDED", "REFUNDED", "CANCELLED"].includes(order.status)) deny();
    checkAttempt(await tx.findAttempt(t.attemptId), t);
    checkRefund(await tx.findActiveRefund(t.attemptId), t);
    const readAttempt = async (id: string) => { check(); same(id, t.attemptId); const a = await tx.findAttempt(id); checkAttempt(a, t); return a; };
    const readRefund = async (id: string) => { check(); same(id, t.attemptId); const r = await tx.findActiveRefund(id); checkRefund(r, t); return r; };
    const scoped: PaymentConfirmationTransaction = {
      findEvent: async () => deny(),
      findAttempt: readAttempt,
      findOrder: async id => { check(); same(id, t.orderId); return order; },
      findActiveRefund: readRefund,
      findLateRefundInReview: async input => {
        check(); same(input.paymentAttemptId, t.attemptId); same(input.providerResourceId, t.resourceId);
        same(input.amountInCents, BigInt(t.refundInCents));
        const r = await tx.findLateRefundInReview(input); checkRefund(r, t); return r;
      },
      createRefund: async () => deny(),
      updateRefund: async input => {
        check(); same(input.id, t.refundId);
        if (!["CONFIRMED", "REQUIRES_REVIEW"].includes(input.status)) deny();
        if (input.providerRefundId !== undefined) same(input.providerRefundId, t.providerRefundId);
        await tx.updateRefund(input);
      },
      updateAttempt: async input => {
        check(); same(input.id, t.attemptId);
        if (!["PARTIALLY_REFUNDED", "REFUNDED", "REQUIRES_REVIEW"].includes(input.status)) deny();
        await tx.updateAttempt(input);
      },
      transitionOrderRefund: async input => { check(); same(input.orderId, t.orderId); return tx.transitionOrderRefund(input); },
      convertInventory: async () => deny(), createSaleMovement: async () => deny(),
      markOrderPaid: async () => deny(), createPaidHistory: async () => deny(), finishEvent: async () => deny(),
    };
    const result = await work(scoped);
    check(); // Expiration or interruption before commit rolls back this transaction.
    return result;
  }) };
}

export function independentCheckpoint(): PaymentReconciliationCheckpointRepository {
  let state: PaymentReconciliationCheckpoint | undefined;
  return {
    async getOrCreate(cutoff) { state ??= { cycleCutoff: cutoff, cursor: null, version: 0 }; return structuredClone(state); },
    async get() { assert.ok(state, "B1_CHECKPOINT_NOT_INITIALIZED"); return structuredClone(state); },
    async compareAndSet(version, progress) {
      if (!state || state.version !== version) return false;
      state = { ...structuredClone(progress), version: version + 1 }; return true;
    },
  };
}

// Narrow the real Prisma selector BEFORE sort/limit. Never scan global candidates.
export function scopedCandidateClient(prisma: PrismaClient, t: ScopedFixture) {
  assertFixture(t);
  return prisma.$extends({ query: { paymentAttempt: { async findMany({ args, query }) {
    return query({ ...args, where: { AND: [args.where ?? {}, { id: t.attemptId, orderId: t.orderId, providerResourceId: t.resourceId }] } });
  } } } });
}

export async function reconcileScopedFixture(prisma: PrismaClient, m: ScopedManifest, gateway: PaymentGateway,
  clock = () => new Date(), record: (entry: unknown) => void = () => {}) {
  // Dependency injection is for local tests; the CLI always validates real env/release first.
  scopedManifestSchema.parse(m);
  const t = m.allowlist[0]!;
  const check = () => assertApproval(m, clock().getTime());
  check();
  const uow = scopedUnitOfWork(new PrismaPaymentConfirmationUnitOfWork(prisma), t, check);
  // Preflight transaction verifies identities/protected numbers even if no candidate is eligible.
  await uow.run(async tx => { assert.ok(await tx.findActiveRefund(t.attemptId), "B1_REFUND_NOT_OPEN"); });
  const candidates = new PrismaPaymentAttemptRepository(scopedCandidateClient(prisma, t) as unknown as PrismaClient);
  let scopeFailure: unknown;
  const safeGateway: PaymentGateway = {
    createCheckout: async () => deny(), refundOrder: async () => deny(),
    async getPaymentState(id) {
      check(); same(id, t.resourceId);
      try {
        const external = await gateway.getPaymentState(id);
        check(); same(external.providerResourceId, t.resourceId); same(external.provider, "MERCADO_PAGO");
        same(external.currency, "ARS"); same(external.totalAmountInCents, BigInt(t.totalInCents));
        same(external.externalReference, mercadoPagoExternalReference(BigInt(t.orderNumber), t.attemptNumber));
        return external;
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("B1_")) scopeFailure = error;
        throw error;
      }
    },
  };
  const checkpoint = independentCheckpoint();
  const summary = await new ReconcileMercadoPagoPayments({ async listReconciliationCandidates(input) {
    check();
    const rows = await candidates.listReconciliationCandidates(input);
    for (const row of rows) { checkAttempt(row, t); if (!row.refundFollowup) deny(); }
    return rows;
  } }, safeGateway, new FinalizeMercadoPagoPayment(safeGateway, uow), checkpoint, entry => {
    if (scopeFailure) throw scopeFailure;
    same(entry.paymentAttemptId, t.attemptId); record(entry);
  }).execute(clock());
  check();
  return { summary, checkpoint: await checkpoint.get() };
}

async function snapshot(prisma: PrismaClient, t: ScopedFixture) {
  return {
    order: await prisma.order.findUniqueOrThrow({ where: { id: t.orderId }, select: { id: true, number: true, status: true } }),
    attempt: await prisma.paymentAttempt.findUniqueOrThrow({ where: { id: t.attemptId }, select: { id: true, status: true, refundedAmountInCents: true, updatedAt: true } }),
    refund: await prisma.paymentRefund.findUniqueOrThrow({ where: { id: t.refundId, paymentAttemptId: t.attemptId, providerResourceId: t.resourceId }, select: { id: true, paymentAttemptId: true, providerRefundId: true, amountInCents: true, status: true, confirmedAt: true, failureCode: true } }),
    sales: await prisma.inventoryMovement.findMany({ where: { referenceType: "ORDER", referenceId: t.orderId, type: "SALE" }, select: { id: true, inventoryId: true, quantity: true, stockBefore: true, stockAfter: true } }),
    inventory: await prisma.inventory.findMany({ where: { variant: { orderItems: { some: { orderId: t.orderId } } } }, select: { id: true, stockOnHand: true, stockReserved: true, version: true }, orderBy: { id: "asc" } }),
    events: await prisma.paymentEvent.findMany({ where: { provider: "MERCADO_PAGO", providerResourceId: t.resourceId }, select: { id: true, paymentAttemptId: true, processingStatus: true, receivedAt: true, processedAt: true }, orderBy: { receivedAt: "asc" } }),
    history: await prisma.orderStatusHistory.findMany({ where: { orderId: t.orderId }, select: { id: true, fromStatus: true, toStatus: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
  };
}

export async function runScopedReconciliation(args = process.argv.slice(2), env = process.env) {
  assert.ok(args.length === 2, "B1_ARGUMENTS");
  const [manifestFile, output] = args as [string, string];
  const release = await realpath(resolve(import.meta.dirname, ".."));
  assert.equal(await realpath(process.cwd()), release, "B1_RELEASE_MISMATCH");
  const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", windowsHide: true }).trim();
  assert.equal(execFileSync("git", ["diff", "HEAD", "--", "src", "scripts", "prisma", "package.json", "package-lock.json"], { encoding: "utf8", windowsHide: true }).trim(), "", "B1_DIRTY_SOURCE");
  const raw = await readFile(manifestFile, "utf8");
  const m = validateScopedEnvironment(JSON.parse(raw), env, head, release);
  const t = m.allowlist[0]!;
  const evidence: Record<string, unknown> = { runId: m.runId, mode: m.mode, sourceHead: head,
    scriptSha256: hash(await readFile(import.meta.filename, "utf8")), manifestSha256: hash(raw), approvalSha256: hash(m.approval),
    startedAt: new Date(), status: "running", regressionsApproved: [], http: [], logs: [],
    limitations: ["Only authorized refund followup; no payment approval, new refund or physical writes", "In-memory checkpoint; not the global checkpoint or scheduler", "Logs cover this process, not delivery/signature of real webhooks"] };
  await writeFile(output, json(evidence) + "\n", { flag: "wx", mode: 0o600 });
  const save = () => writeFile(output, json(evidence) + "\n", { mode: 0o600 });
  const prisma = new PrismaClient({ datasourceUrl: env.B1_STAGING_MONGODB_URI! });
  try {
    // Validate all identities before capturing or processing any fixture data.
    const check = () => assertApproval(m, Date.now());
    await scopedUnitOfWork(new PrismaPaymentConfirmationUnitOfWork(prisma), t, check).run(async tx => {
      assert.ok(await tx.findActiveRefund(t.attemptId), "B1_REFUND_NOT_OPEN");
    });
    evidence.before = await snapshot(prisma, t); await save();
    const gateway = new MercadoPagoOrdersGateway(env.B1_STAGING_MP_ACCESS_TOKEN!, m.appUrl, {
      fetchFn: getOnlyTransport(t.resourceId, fetch, async () => {
        check(); (evidence.http as unknown[]).push({ method: "GET", resourceSha256: hash(t.resourceId), at: new Date() }); await save();
      }),
    });
    Object.assign(evidence, await reconcileScopedFixture(prisma, m, gateway, () => new Date(), entry => (evidence.logs as unknown[]).push({ at: new Date(), ...entry as object })));
    evidence.after = await snapshot(prisma, t);
    const before = evidence.before as Awaited<ReturnType<typeof snapshot>>;
    const after = evidence.after as typeof before;
    assert.deepEqual(after.inventory, before.inventory, "B1_PHYSICAL_EFFECT");
    assert.deepEqual(after.sales, before.sales, "B1_PHYSICAL_EFFECT");
    evidence.status = "captured";
    const summary = evidence.summary as { failed: number; requiresReview: number; scanned: number; checkpointConflict: boolean };
    if (summary.failed || summary.requiresReview || summary.checkpointConflict || summary.scanned !== 1) process.exitCode = 1;
  } catch (error) {
    evidence.status = "stopped";
    evidence.reasonCode = error instanceof Error && /^B1_[A-Z_]+$/.test(error.message) ? error.message : "B1_RUN_FAILED";
    process.exitCode = 1;
  } finally {
    try { await prisma.$disconnect(); } catch {
      evidence.status = "stopped"; evidence.reasonCode = "B1_DISCONNECT_FAILED"; process.exitCode = 1;
    }
    evidence.finishedAt = new Date(); await save();
    console.info(JSON.stringify({ status: evidence.status, evidence: output, regressionsApproved: [] }));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runScopedReconciliation().catch(() => { console.error('{"status":"stopped","reasonCode":"B1_CONFIGURATION_OR_EVIDENCE_FAILED"}'); process.exitCode = 1; });
}
