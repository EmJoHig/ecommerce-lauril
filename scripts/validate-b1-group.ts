// GOAL-B1-03: real isolated MongoDB, simulated provider. No external mode.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { PrismaClient } from "../src/generated/prisma/client";
import { CheckoutService } from "../src/modules/orders/application/checkout-service";
import { PrismaOrderRepository } from "../src/modules/orders/infrastructure/prisma-order-repository";
import { CustomShippingProvider } from "../src/modules/shipping/application/custom-shipping-provider";
import { PrismaShippingRepository } from "../src/modules/shipping/infrastructure/prisma-shipping-repository";
import { FinalizeMercadoPagoPayment } from "../src/modules/payments/application/finalize-mercado-pago-payment";
import { ProcessMercadoPagoWebhook } from "../src/modules/payments/application/process-mercado-pago-webhook";
import { RequestPaymentRefund } from "../src/modules/payments/application/request-payment-refund";
import { RECONCILIATION_GRACE_MS, ReconcileMercadoPagoPayments, type ReconciliationLog } from "../src/modules/payments/application/reconcile-mercado-pago-payments";
import type { PaymentGateway } from "../src/modules/payments/application/payment-gateway";
import type { PaymentConfirmationUnitOfWork } from "../src/modules/payments/application/payment-confirmation-unit-of-work";
import { PrismaPaymentAttemptRepository } from "../src/modules/payments/infrastructure/prisma-payment-attempt-repository";
import { PrismaPaymentEventRepository } from "../src/modules/payments/infrastructure/prisma-payment-event-repository";
import { PrismaAdminPaymentRefundRepository } from "../src/modules/payments/infrastructure/prisma-admin-payment-refund-repository";
import { PrismaPaymentRefundRepository } from "../src/modules/payments/infrastructure/prisma-payment-refund-repository";
import { PrismaPaymentConfirmationUnitOfWork } from "../src/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { PrismaPaymentReconciliationCheckpointRepository } from "../src/modules/payments/infrastructure/prisma-payment-reconciliation-checkpoint-repository";
import { MercadoPagoOrdersGateway } from "../src/modules/payments/infrastructure/mercado-pago-orders-gateway";
import { assertLabConfiguration, createRunDirectory, createTransportGate, evidenceJson, fingerprint, startIsolatedMongo, startProviderSimulator } from "./b1-reg03-lab";
import { createFixture, snapshot } from "./validate-b1-reg03";

const names = ["R04_WEBHOOK_FIRST", "R04_JOB_FIRST", "R05_PARTIALS", "R06_EXPIRE_FIRST", "R06_PAYMENT_FIRST",
  "R07_DELAYED_POST", "R07_TIMEOUT", "R08_INDEXES_RACE", "R10_RECOVERY"] as const;
type Name = typeof names[number];
const total = 450000n;
const project = resolve(import.meta.dirname, "..");
function failureDetails(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (error instanceof assert.AssertionError) return { kind: "assertion", operator: error.operator,
    actualNumber: typeof error.actual === "number" ? error.actual : null,
    expectedNumber: typeof error.expected === "number" ? error.expected : null };
  return { kind: "exception", code: /^(P\d{4}|CONFLICT|VALIDATION_ERROR)$/.test(code) ? code : "REDACTED",
    type: error instanceof Error ? error.constructor.name : "unknown",
    reason: error instanceof Error && /^B1_[A-Z_]+$/.test(error.message) ? error.message : "REDACTED",
    hints: error instanceof Error ? ["transaction", "index", "cursor", "supported", "deserialize", "timeout", "aborted"]
      .filter((word) => error.message.toLowerCase().includes(word)) : [],
    writeConflict: error instanceof Error && error.message.includes("WriteConflict") };
}
function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
async function bounded<T>(work: Promise<T>, milliseconds = 15_000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("B1_CASE_TIMEOUT")), milliseconds); })]); }
  finally { clearTimeout(timer); }
}
function slowRead(gateway: PaymentGateway) {
  const entered = signal(), release = signal();
  return { entered, release, gateway: {
    createCheckout: gateway.createCheckout.bind(gateway), refundOrder: gateway.refundOrder.bind(gateway),
    async getPaymentState(id: string) { const state = await gateway.getPaymentState(id); entered.resolve(); await bounded(release.promise); return state; },
  } satisfies PaymentGateway };
}

async function createCase(uri: string, name: Name) {
  const env = { ...process.env, MONGODB_URI: uri };
  const run = promisify(execFile);
  // Reuse the schema and existing partial-index installer, only on our new DB.
  try {
    await run(process.execPath, [createRequire(import.meta.url).resolve("prisma/build/index.js"), "db", "push", "--skip-generate"],
      { cwd: project, env, windowsHide: true, timeout: 30_000 });
  } catch (error) {
    const output = error && typeof error === "object" && "stderr" in error ? String(error.stderr) : "";
    console.info(JSON.stringify({ phase: "isolated_schema_setup_failed", prismaCode: output.match(/\bP\d{4}\b/)?.[0] ?? "unknown" }));
    throw new Error("B1_SCHEMA_SETUP_FAILED", { cause: error });
  }
  await run(process.execPath, ["--import", "tsx", "scripts/ensure-mongodb-indexes.ts"],
    { cwd: project, env, windowsHide: true, timeout: 30_000 });
  const prisma = new PrismaClient({ datasources: { db: { url: uri } }, log: [] });
  let provider: Awaited<ReturnType<typeof startProviderSimulator>> | undefined;
  try {
    assert.equal(await prisma.order.count(), 0);
    const expired = name === "R06_EXPIRE_FIRST" || name === "R06_PAYMENT_FIRST";
    const target = await createFixture(prisma, expired ? 20 : 3600_000);
    const accepted = signal(), release = signal();
    provider = await startProviderSimulator("LAB-GROUP", "lauril-order-1-attempt-1", {
      beforeRefundReply: async () => {
        if (name === "R07_DELAYED_POST") { accepted.resolve(); await bounded(release.promise); }
        if (name === "R07_TIMEOUT") await delay(250);
      },
    });
    const gate = createTransportGate(provider.origin, "LAB-GROUP", fetch, name === "R05_PARTIALS" ? 3 : 1);
    const jobGate = createTransportGate(provider.origin, "LAB-GROUP"); jobGate.reconcile();
    const gateway = new MercadoPagoOrdersGateway("LOCAL-SIMULATOR-ONLY", "https://example.test", { baseUrl: provider.origin, fetchFn: gate.fetch });
    const jobGateway = new MercadoPagoOrdersGateway("LOCAL-SIMULATOR-ONLY", "https://example.test", { baseUrl: provider.origin, fetchFn: jobGate.fetch });
    const attempts = new PrismaPaymentAttemptRepository(prisma);
    const acquire = () => attempts.acquireActive({ orderId: target.orderId, provider: "MERCADO_PAGO", amountInCents: total, currency: "ARS", createdAt: new Date() });
    const acquired = name === "R08_INDEXES_RACE" ? await Promise.all([acquire(), acquire()]) : [await acquire()];
    assert.ok(acquired.every((row) => row.id === acquired[0]!.id));
    const attempt = acquired[0]!;
    await attempts.updateSnapshot({ id: attempt.id, status: "PENDING", providerResourceId: "LAB-GROUP", checkoutUrl: null,
      providerStatus: "created", providerStatusDetail: null, approvedAt: null, rejectedAt: null, refundedAmountInCents: 0n });
    const uow = new PrismaPaymentConfirmationUnitOfWork(prisma);
    const finalizer = new FinalizeMercadoPagoPayment(gateway, uow);
    const requestWith = (port: PaymentGateway) => new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(prisma), new PrismaPaymentRefundRepository(prisma), port);
    const request = (amount: bigint | null = null, remaining = total) => requestWith(gateway).execute({
      orderId: target.orderId, actorUserId: target.actorUserId, amountInCents: amount, expectedRemainingInCents: remaining,
    });
    const webhook = (id: string, port: PaymentGateway = gateway) => new ProcessMercadoPagoWebhook(attempts,
      new PrismaPaymentEventRepository(prisma), port, uow).execute({ providerEventId: id, providerResourceId: "LAB-GROUP",
      eventType: "order", action: "updated", requestId: `LAB-${id}` });
    const logs: ReconciliationLog[] = [];
    const reconcile = (port: PaymentGateway = jobGateway) => new ReconcileMercadoPagoPayments({
      listReconciliationCandidates: async (input) => {
        const rows = await attempts.listReconciliationCandidates(input);
        assert.ok(rows.every((row) => row.id === attempt.id && row.orderId === target.orderId), "B1_SCOPE_MISMATCH");
        return rows;
      },
    }, port, new FinalizeMercadoPagoPayment(port, uow), new PrismaPaymentReconciliationCheckpointRepository(prisma),
    (entry) => logs.push(entry)).execute();
    const expire = () => new CheckoutService(new PrismaOrderRepository(prisma),
      new CustomShippingProvider(new PrismaShippingRepository(prisma))).expirePendingOrder(target.orderId);
    return { name, uri, prisma, provider, target, attempt, attempts, gate, jobGate, gateway, jobGateway, uow, finalizer,
      request, requestWith, webhook, reconcile, expire, logs, accepted, release,
      snap: () => snapshot(prisma, target, attempt.id),
      approve: async () => assert.equal((await finalizer.execute(attempt.id, await gateway.getPaymentState("LAB-GROUP"), new Date())).kind, "approved"),
      close: async () => { release.resolve(); await prisma.$disconnect(); await provider!.close(); },
    };
  } catch (error) { await prisma.$disconnect(); await provider?.close(); throw error; }
}
type Case = Awaited<ReturnType<typeof createCase>>;
type Snapshot = Awaited<ReturnType<Case["snap"]>>;
function samePhysical(before: Snapshot, after: Snapshot) {
  assert.deepEqual(after.inventory, before.inventory);
  assert.deepEqual(after.movements, before.movements);
}
async function prepare(c: Case, record: Record<string, unknown>): Promise<{ verify: () => Promise<void>; needsGrace: boolean }> {
  if (c.name === "R06_EXPIRE_FIRST") {
    await delay(30); assert.equal(await c.expire(), true);
    record.before = await c.snap();
    return { needsGrace: true, verify: async () => {
      const summary = await c.reconcile(); record.summary = summary;
      assert.equal(summary.requiresReview, 1);
      assert.equal(c.gate.entries.filter((row) => row.method === "POST").length, 0);
      const prepared = await c.snap();
      assert.equal(prepared.refunds[0]!.status, "CREATED");
      assert.equal(c.logs.at(-1)!.reasonCode, "late_payment_refund_submission_required");
      record.prepared = prepared;
      await c.webhook("late-paid"); await c.webhook("late-refunded");
      const after = await c.snap();
      assert.equal(after.order.status, "CANCELLED"); assert.ok(after.order.reservationReleasedAt);
      assert.equal(after.refunds[0]!.id, prepared.refunds[0]!.id);
      assert.equal(after.refunds[0]!.status, "CONFIRMED");
      assert.equal(after.inventory.stockOnHand, 100); assert.equal(after.inventory.stockReserved, 0);
      assert.equal(after.movements.length, 0);
      assert.equal((await c.webhook("late-refunded")).kind, "duplicate");
      record.after = after;
    } };
  }
  if (c.name === "R08_INDEXES_RACE") {
    record.step = "transaction_race";
    const both = signal(); let reads = 0;
    const racing: PaymentConfirmationUnitOfWork = { run: (work) => c.uow.run((tx) => work({ ...tx,
      findAttempt: async (id) => { const row = await tx.findAttempt(id); reads += 1; if (reads === 2) both.resolve(); if (reads <= 2) await bounded(both.promise); return row; },
    })) };
    const finalizer = new FinalizeMercadoPagoPayment(c.gateway, racing);
    const external = await c.gateway.getPaymentState("LAB-GROUP");
    try { await bounded(Promise.all([finalizer.execute(c.attempt.id, external, new Date()), finalizer.execute(c.attempt.id, external, new Date())])); }
    finally { record.transactionReads = reads; }
    record.step = "race_assertions";
    assert.ok(reads >= 3, "B1_EXPECTED_REAL_TRANSACTION_RETRY");
    const after = await c.snap(); assert.equal(after.movements.length, 1); assert.equal(after.history.length, 1);
    assert.equal(after.inventory.stockOnHand, 99); assert.equal(after.inventory.version, 1);
    record.step = "index_metadata";
    // Metadata only, against this owned loopback URI. Avoid returning a command
    // cursor through Prisma's JSON raw-command interface.
    const result = await promisify(execFile)("mongosh", [c.uri, "--quiet", "--norc", "--eval",
      "JSON.stringify(['payment_attempts','payment_refunds','payment_events','inventory_movements'].map(collection=>({collection,names:db.getCollection(collection).getIndexes().map(index=>index.name)})))"],
    { timeout: 15_000, windowsHide: true });
    const indexes = JSON.parse(result.stdout.trim()) as Array<{ collection: string; names: string[] }>;
    record.indexes = indexes;
    assert.ok(indexes.find((row) => row.collection === "payment_attempts")!.names.includes("payment_attempts_reconciliation_cursor_idx"));
    assert.ok(indexes.find((row) => row.collection === "payment_refunds")!.names.includes("payment_refunds_one_active_per_attempt_key"));
    assert.ok(indexes.find((row) => row.collection === "inventory_movements")!.names.includes("inventory_movements_order_sale_once_key"));
    record.indexes = indexes; record.transactionReads = reads; record.after = after;
    return { needsGrace: false, verify: async () => {} };
  }
  await c.approve();
  const before = await c.snap(); record.before = before;
  if (c.name === "R06_PAYMENT_FIRST") {
    assert.equal(await c.expire(), false);
    const after = await c.snap(); samePhysical(before, after);
    assert.equal(after.order.status, "PAID"); assert.equal(after.refunds.length, 0);
    record.after = after;
    return { needsGrace: false, verify: async () => {} };
  }
  if (c.name === "R05_PARTIALS") {
    const steps = []; let remaining = total;
    for (const amount of [100000n, 150000n, 200000n]) {
      const submitted = await c.request(amount, remaining);
      const postCount = c.gate.entries.filter((row) => row.method === "POST").length;
      assert.equal((await c.request(amount, remaining)).id, submitted.id);
      assert.equal(c.gate.entries.filter((row) => row.method === "POST").length, postCount);
      await c.webhook(`partial-${remaining}`);
      remaining -= amount;
      const step = await c.snap(); assert.equal(step.remainingInCents, remaining); samePhysical(before, step);
      assert.equal(step.attempt.refundedAmountInCents + remaining, total); steps.push(step);
      if (remaining === 350000n) {
        await assert.rejects(c.request(150000n, total));
        assert.equal(c.gate.entries.filter((row) => row.method === "POST").length, postCount);
      }
    }
    const after = await c.snap(); assert.equal(after.order.status, "REFUNDED");
    assert.deepEqual(after.refunds.map((row) => row.status), ["CONFIRMED", "CONFIRMED", "CONFIRMED"]);
    assert.equal(after.audits, 3); assert.equal(after.history.length, 3);
    assert.equal(after.refunds.filter((row) => row.kind === "PARTIAL").length, 2);
    c.gate.reconcile(); record.steps = steps; record.after = after;
    return { needsGrace: false, verify: async () => {} };
  }
  if (c.name === "R07_DELAYED_POST") {
    const pending = c.request();
    try {
      await bounded(c.accepted.promise);
      assert.equal((await c.webhook("refund-before-post-response")).kind, "requires_review");
    } finally { c.release.resolve(); }
    const result = await pending;
    assert.equal(result.status, "REQUIRES_REVIEW"); assert.equal(result.providerRefundId, "LAB-REFUND");
  } else if (c.name === "R07_TIMEOUT") {
    const gateway = new MercadoPagoOrdersGateway("LOCAL-SIMULATOR-ONLY", "https://example.test",
      { baseUrl: c.provider.origin, fetchFn: c.gate.fetch, timeoutMs: 50 });
    await assert.rejects(c.requestWith(gateway).execute({ orderId: c.target.orderId, actorUserId: c.target.actorUserId,
      amountInCents: null, expectedRemainingInCents: total }), (error: unknown) => error instanceof Error && "code" in error && error.code === "TIMEOUT");
    const pending = await c.snap(); assert.equal(pending.refunds[0]!.status, "CREATED"); assert.equal(pending.refunds[0]!.providerRefundId, null);
  } else await c.request();
  record.pending = await c.snap();
  return { needsGrace: true, verify: async () => {
    if (c.name.startsWith("R04")) {
      const jobFirst = c.name === "R04_JOB_FIRST";
      const slow = slowRead(jobFirst ? c.gateway : c.jobGateway);
      const first = jobFirst ? c.webhook("race", slow.gateway) : c.reconcile(slow.gateway);
      try {
        await bounded(slow.entered.promise);
        record.winner = jobFirst ? await c.reconcile() : await c.webhook("race");
      } finally { slow.release.resolve(); }
      record.loser = await first;
      assert.equal((await c.webhook("race")).kind, "duplicate");
    } else {
      if (c.name === "R10_RECOVERY") {
        c.provider.failNextGet(404);
        const failure = await c.reconcile(); record.failureSummary = failure;
        assert.equal(failure.failed, 1); assert.equal(failure.status, "partial");
        assert.equal((await c.snap()).refunds[0]!.status, "SUBMITTED");
      }
      const summary = await c.reconcile(); record.summary = summary;
      assert.equal(c.name === "R07_TIMEOUT" ? summary.requiresReview : summary.reconciled, 1);
    }
    const after = await c.snap(); samePhysical(before, after);
    const pending = record.pending as Snapshot;
    assert.equal(after.refunds.length, 1); assert.equal(after.refunds[0]!.id, pending.refunds[0]!.id);
    assert.equal(after.refunds[0]!.keySha256, pending.refunds[0]!.keySha256);
    assert.equal(after.attempt.refundedAmountInCents, total); assert.equal(after.remainingInCents, 0n);
    assert.equal(after.history.length, 2); assert.equal(after.audits, 1);
    if (c.name === "R07_TIMEOUT") {
      assert.equal(after.refunds[0]!.status, "REQUIRES_REVIEW");
      assert.equal(after.refunds[0]!.failureCode, "refund_correlation_unproven");
      await assert.rejects(c.request());
    } else {
      assert.equal(after.refunds[0]!.status, "CONFIRMED");
      assert.equal(after.refunds[0]!.providerRefundId, pending.refunds[0]!.providerRefundId);
      record.repeatSummary = await c.reconcile();
      assert.deepEqual(await c.snap(), after);
    }
    record.after = after;
  } };
}

async function main() {
  assertLabConfiguration(process.env, []);
  const args = process.argv.slice(2);
  assert.ok(args.length <= names.length && new Set(args).size === args.length
    && args.every((name) => names.includes(name as Name)), "B1_INVALID_SCENARIO");
  const selected = args.length ? names.filter((name) => args.includes(name)) : names;
  const directory = await createRunDirectory(), file = join(directory, "group-evidence.json");
  const sourceFiles = ["scripts/validate-b1-group.ts", "scripts/validate-b1-reg03.ts", "scripts/b1-reg03-lab.ts",
    "src/modules/payments/infrastructure/mercado-pago-orders-gateway.ts"];
  const evidence: Record<string, unknown> = { goal: "GOAL-B1-03", startedAt: new Date(), status: "running",
    validationLevel: "isolated-mongodb-local-http-simulator", regressionsApproved: [],
    sourceHead: execFileSync("git", ["rev-parse", "HEAD"], { cwd: project, encoding: "utf8", windowsHide: true }).trim(),
    sourceFilesSha256: Object.fromEntries(await Promise.all(sourceFiles.map(async (name) => [name, fingerprint(await readFile(join(project, name), "utf8"))]))),
    limitations: ["No Mercado Pago/staging", "Processor de webhook sin HTTP/firma entrante", "Sin explain representativo ni aprobación de procedimientos humanos"],
  };
  const records: Record<string, unknown>[] = []; evidence.scenarios = records;
  const contexts: Case[] = [];
  const tasks: Array<{ c: Case; record: Record<string, unknown>; verify: () => Promise<void> }> = [];
  let mongo: Awaited<ReturnType<typeof startIsolatedMongo>> | undefined;
  const cancellation = new AbortController(), cancel = () => cancellation.abort();
  process.once("SIGINT", cancel); process.once("SIGTERM", cancel);
  let cleanupOk = true;
  const save = () => writeFile(file, evidenceJson(evidence) + "\n", { mode: 0o600 });
  try {
    mongo = await startIsolatedMongo(directory);
    let eligibleAt = 0;
    for (const name of selected) {
      cancellation.signal.throwIfAborted();
      const record: Record<string, unknown> = { name, status: "preparing" }; records.push(record);
      const uri = mongo.uri.replace("/b1_reg03?", `/b1_${name.toLowerCase()}?`);
      const c = await createCase(uri, name); contexts.push(c);
      evidence.runtime = { node: process.version, mongodb: (await c.prisma.$runCommandRaw({ buildInfo: 1 })).version };
      record.http = { request: c.gate.entries, reconciliation: c.jobGate.entries }; record.providerReceived = c.provider.received;
      record.logs = c.logs;
      try {
        const task = await prepare(c, record);
        if (task.needsGrace) {
          const row = await c.attempts.findById(c.attempt.id); assert.ok(row);
          eligibleAt = Math.max(eligibleAt, row.updatedAt.getTime() + RECONCILIATION_GRACE_MS + 1000);
        }
        tasks.push({ c, record, verify: task.verify }); record.status = "prepared";
      } catch (error) {
        record.status = "failed"; record.failure = failureDetails(error); record.failureSnapshot = await c.snap();
      }
      await save(); console.info(JSON.stringify({ scenario: name, phase: "prepared" }));
    }
    evidence.eligibleAt = new Date(eligibleAt || Date.now()); await save();
    console.info(JSON.stringify({ phase: "waiting_natural_grace", eligibleAt: evidence.eligibleAt, evidence: file }));
    while (Date.now() < eligibleAt) await delay(Math.min(30_000, eligibleAt - Date.now()), undefined, { signal: cancellation.signal });
    for (const { c, record, verify } of tasks) {
      cancellation.signal.throwIfAborted();
      try {
        await bounded(verify(), 30_000);
        assert.ok(c.jobGate.entries.every((row) => row.allowed && row.method === "GET"));
        const sent = [...c.gate.entries, ...c.jobGate.entries];
        assert.ok(sent.every((row) => row.allowed));
        for (const method of ["GET", "POST"]) {
          assert.equal(sent.filter((row) => row.method === method).length, c.provider.received.filter((row) => row.method === method).length);
        }
        record.counts = { GET: sent.filter((row) => row.method === "GET").length, POST: sent.filter((row) => row.method === "POST").length, reconciliationPOST: 0 };
        record.status = "passed";
      } catch (error) { record.status = "failed"; record.failureCode = "B1_SCENARIO_ASSERTION_FAILED"; record.failure = failureDetails(error); record.failureSnapshot = await c.snap(); }
      await save(); console.info(JSON.stringify({ scenario: c.name, status: record.status }));
    }
    evidence.status = records.every((row) => row.status === "passed") ? "passed" : "failed";
  } catch (error) {
    evidence.status = "failed"; evidence.failureCode = "B1_GROUP_SETUP_OR_EXECUTION_FAILED";
    evidence.safeReason = error instanceof Error && /^B1_[A-Z_]+$/.test(error.message) ? error.message : "B1_UNCLASSIFIED_FAILURE";
  } finally {
    for (const c of contexts) { try { await c.close(); } catch { cleanupOk = false; } }
    try { await mongo?.close(); } catch { cleanupOk = false; }
    evidence.cleanupOk = cleanupOk; if (!cleanupOk) evidence.status = "failed";
    evidence.finishedAt = new Date(); await save();
    process.removeListener("SIGINT", cancel); process.removeListener("SIGTERM", cancel);
    if (evidence.status !== "passed") process.exitCode = 1;
    console.info(JSON.stringify({ status: evidence.status, cleanupOk, evidence: file, regressionsApproved: [] }));
  }
}
main().catch(() => { process.exitCode = 1; console.error(JSON.stringify({ status: "failed", failureCode: "B1_UNSAFE_CONFIGURATION_OR_ARGUMENTS" })); });
