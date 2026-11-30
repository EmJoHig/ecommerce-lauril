import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { z } from "zod";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPaymentAttemptRepository } from "../src/modules/payments/infrastructure/prisma-payment-attempt-repository";
import { PrismaPaymentConfirmationUnitOfWork } from "../src/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { FinalizeMercadoPagoPayment } from "../src/modules/payments/application/finalize-mercado-pago-payment";
import { RECONCILIATION_GRACE_MS } from "../src/modules/payments/application/reconcile-mercado-pago-payments";
import { mercadoPagoExternalReference } from "../src/modules/payments/application/mercado-pago-reference";
import { MercadoPagoOrdersGateway } from "../src/modules/payments/infrastructure/mercado-pago-orders-gateway";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const json = (v: unknown) => JSON.stringify(v, (_, v: unknown) => typeof v === "bigint" ? v.toString() : v, 2);
export const manifestSchema = z.object({
  approval: z.string().min(8), application: z.literal("Lauril Ecommerce"), environment: z.literal("staging-test"),
  testCredentialsAndUnchangedWebhooksConfirmed: z.literal(true), database: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  sourceHead: z.string().regex(/^[a-f0-9]{40}$/), expiresAt: z.iso.datetime(),
  samples: z.number().int().min(1).max(20).default(1),
  mode: z.enum(["audit", "observe", "recover"]), maxQueryMs: z.number().int().min(100).max(10000),
  target: z.object({ orderNumber: z.string().regex(/^\d+$/), attemptId: z.uuid(), resourceId: z.string().regex(/^[A-Za-z0-9]+$/),
    totalInCents: z.string().regex(/^[1-9]\d*$/), refundId: z.uuid().optional(), providerRefundId: z.string().regex(/^[A-Za-z0-9_-]+$/).optional(),
    refundInCents: z.string().regex(/^[1-9]\d*$/).optional(), keySha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).strict().optional(),
}).strict();
export function validateManifest(value: unknown, head: string, uri: string, now = Date.now()) {
  const m = manifestSchema.parse(value);
  assert.equal(m.sourceHead, head, "B1_SOURCE_MISMATCH");
  assert.ok(Date.parse(m.expiresAt) > now && Date.parse(m.expiresAt) - now <= 86400000, "B1_APPROVAL_EXPIRED");
  assert.equal(new URL(uri).pathname, `/${m.database}`, "B1_DATABASE_MISMATCH");
  assert.ok(m.mode === "audit" || m.target, "B1_TARGET_REQUIRED");
  if (m.mode === "recover") assert.ok(m.target?.refundId && m.target.providerRefundId && m.target.refundInCents && m.target.keySha256, "B1_KNOWN_REFUND_REQUIRED");
  return m;
}
// Prisma's Mongo query log is JS-like, not JSON. Parse only the emitted selector;
// never eval query text and never persist it (it contains private identifiers).
export function selectorPipeline(query: string) {
  assert.ok(query.startsWith("db.payment_attempts.aggregate(") && query.endsWith(")"), "B1_QUERY_FORMAT");
  const body = query.slice("db.payment_attempts.aggregate(".length, -1)
    .replace(/DateTime\("([^"]+)"\)/g, (_, date: string) => {
      assert.ok(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)? \+00:00:00$/.test(date), "B1_DATE_FORMAT");
      return JSON.stringify({ $date: date.replace(" ", "T").replace(" +00:00:00", "Z") });
    }).replace(/([{,]\s*)([$A-Za-z_][$\w]*)\s*:/g, '$1"$2":').replace(/,\s*([}\]])/g, "$1");
  const pipeline = JSON.parse(body) as Array<Record<string, unknown>>;
  assert.ok(Array.isArray(pipeline) && pipeline.length > 0, "B1_QUERY_FORMAT");
  for (const stage of pipeline) assert.ok(Object.keys(stage).length === 1 && ["$lookup", "$match", "$sort", "$limit", "$project"].includes(Object.keys(stage)[0]!), "B1_QUERY_STAGE");
  assert.ok(body.includes('"payment_refunds"'), "B1_RELATIONAL_FILTER_REQUIRED");
  return pipeline;
}

export function getOnlyTransport(resourceId: string, send: typeof fetch, record: () => Promise<void>): typeof fetch {
  return async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.ok(url.origin === "https://api.mercadopago.com" && url.pathname === `/v1/orders/${resourceId}`
      && !url.search && !url.hash && !url.username && !url.password
      && (init?.method ?? (input instanceof Request ? input.method : "GET")) === "GET", "B1_POST_OR_FOREIGN_RESOURCE_BLOCKED");
    await record();
    return send(input, { ...init, redirect: "error" });
  };
}
export async function runStagingCapture(args = process.argv.slice(2), env = process.env, send: typeof fetch = fetch) {
  const [manifestFile, output] = args;
  assert.ok(manifestFile && output && args.length === 2, "B1_ARGUMENTS");
  const uri = env.B1_STAGING_MONGODB_URI;
  assert.ok(uri, "B1_PRIVATE_CONNECTION_REQUIRED");
  const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", windowsHide: true }).trim();
  const m = validateManifest(JSON.parse(await readFile(manifestFile, "utf8")), head, uri);
  const evidence: Record<string, unknown> = { approvalSha256: hash(m.approval), manifestSha256: hash(await readFile(manifestFile, "utf8")),
    sourceHead: head, scriptSha256: hash(await readFile(import.meta.filename, "utf8")), mode: m.mode,
    scope: "single-process-observation",
    application: m.application, environment: m.environment, startedAt: new Date(), status: "running", regressionsApproved: [], http: [] };
  // Exclusive create: do not overwrite or accidentally repeat a recovery run.
  await writeFile(output, json(evidence) + "\n", { flag: "wx", mode: 0o600 });
  const save = () => writeFile(output, json(evidence) + "\n", { mode: 0o600 });
  let query = "";
  const prisma = new PrismaClient({ datasourceUrl: uri, log: [{ emit: "event", level: "query" }] });
  prisma.$on("query", (event) => { if (event.query.startsWith("db.payment_attempts.aggregate(")) query = event.query; });
  try {
    if (m.mode === "audit") {
      const checkpoint = await prisma.paymentReconciliationCheckpoint.findUnique({ where: { id: "mercado-pago-reconciliation" } });
      const before = checkpoint?.cycleCutoff ?? new Date(Date.now() - RECONCILIATION_GRACE_MS);
      assert.ok(!checkpoint || ((checkpoint.cursorId === null) === (checkpoint.cursorUpdatedAt === null)
        && (checkpoint.cycleCutoff !== null || checkpoint.cursorId === null)), "B1_CHECKPOINT_INCONSISTENT");
      const start = performance.now();
      const candidates = await new PrismaPaymentAttemptRepository(prisma).listReconciliationCandidates({ before, limit: 25,
        ...(checkpoint?.cursorId && checkpoint.cursorUpdatedAt ? { after: { id: checkpoint.cursorId, updatedAt: checkpoint.cursorUpdatedAt } } : {}) });
      evidence.selector = { durationMs: performance.now() - start, returned: candidates.length, cutoff: before,
        checkpointVersion: checkpoint?.version ?? null, cursorPresent: !!checkpoint?.cursorId };
      assert.ok((evidence.selector as {durationMs: number}).durationMs <= m.maxQueryMs, "B1_LATENCY_LIMIT");
      const pipeline = selectorPipeline(query);
      const script = `const c=new Mongo(process.env.B1_STAGING_MONGODB_URI).getDB(process.env.B1_AUDIT_DATABASE);
const cols=['payment_attempts','payment_refunds','payment_events','inventory_movements','payment_reconciliation_checkpoints'];
const indexes=cols.map(collection=>({collection,indexes:c.getCollection(collection).getIndexes().map(({name,key,unique,partialFilterExpression})=>({name,key,unique:!!unique,partialFilterExpression}))}));
const plan=c.payment_attempts.explain('executionStats').aggregate(EJSON.parse(process.env.B1_AUDIT_PIPELINE),{maxTimeMS:Number(process.env.B1_AUDIT_MAX_MS)});
const stats=[];function walk(v){if(!v||typeof v!=='object')return;const s={};for(const k of ['stage','indexName','nReturned','executionTimeMillis','totalDocsExamined','totalKeysExamined','usedDisk','spills'])if(typeof v[k]==='string'||typeof v[k]==='number'||typeof v[k]==='boolean')s[k]=v[k];if(Object.keys(s).length)stats.push(s);for(const x of Object.values(v))walk(x);}walk(plan);
print(JSON.stringify({indexes,stats,attemptCount:c.payment_attempts.estimatedDocumentCount(),refundCount:c.payment_refunds.estimatedDocumentCount()}));`;
      const result = await promisify(execFile)("mongosh", ["--nodb", "--quiet", "--norc", "--eval", script], {
        windowsHide: true, timeout: m.maxQueryMs + 20000, maxBuffer: 1024 * 1024,
        env: { ...env, B1_AUDIT_DATABASE: m.database, B1_AUDIT_PIPELINE: JSON.stringify(pipeline), B1_AUDIT_MAX_MS: String(m.maxQueryMs) } });
      evidence.audit = JSON.parse(result.stdout.trim());
      const observed = evidence.audit as {indexes:Array<{collection:string;indexes:Array<{name:string;key:Record<string,number>;unique:boolean;partialFilterExpression?:unknown}>}>};
      for (const [collection, name] of [["payment_attempts","payment_attempts_reconciliation_cursor_idx"],
        ["payment_attempts","payment_attempts_provider_resource_id_key"],["payment_attempts","payment_attempts_one_active_per_order_key"],
        ["payment_refunds","payment_refunds_one_active_per_attempt_key"],["payment_refunds","payment_refunds_provider_refund_id_key"],
        ["inventory_movements","inventory_movements_order_sale_once_key"]]) {
        const index = observed.indexes.find(c=>c.collection===collection)?.indexes.find(i=>i.name===name);
        assert.ok(index && (name==="payment_attempts_reconciliation_cursor_idx" || index.unique && index.partialFilterExpression), "B1_REQUIRED_INDEX_MISSING");
      }
      const financialIndexes = [
        ["payment_attempts", {provider:1,updated_at:1,_id:1}, false, undefined],
        ["payment_attempts", {provider:1,provider_resource_id:1}, true, {provider_resource_id:{$type:"string"}}],
        ["payment_attempts", {order_id:1}, true, {status:{$in:["CREATED","PENDING"]}}],
        ["payment_refunds", {payment_attempt_id:1}, true, {status:{$in:["CREATED","SUBMITTED"]}}],
        ["payment_refunds", {provider:1,provider_refund_id:1}, true, {provider_refund_id:{$type:"string"}}],
        ["inventory_movements", {inventory_id:1,type:1,reference_type:1,reference_id:1}, true,
          {type:"SALE",reference_type:"ORDER",reference_id:{$type:"string"}}],
        ["payment_events", {provider:1,provider_event_id:1}, true, undefined],
        ["payment_refunds", {idempotency_key:1}, true, undefined],
        ["payment_attempts", {idempotency_key:1}, true, undefined],
      ] as const;
      for (const [collection,key,unique,partial] of financialIndexes) {
        const index = observed.indexes.find(c=>c.collection===collection)?.indexes.find(i=>JSON.stringify(i.key)===JSON.stringify(key));
        assert.ok(index, "B1_REQUIRED_INDEX_MISSING"); assert.equal(index.unique,unique,"B1_INDEX_UNIQUENESS_MISMATCH");
        assert.deepEqual(index.partialFilterExpression,partial,"B1_INDEX_FILTER_MISMATCH");
      }
      evidence.limitations = ["No carga sintética; volumen observado", "No prueba locks/carreras del scheduler; requiere registro operativo del propietario", "No aprobación automática por latencia o presencia de índices"];
      assert.ok((evidence.selector as {durationMs: number}).durationMs <= m.maxQueryMs, "B1_LATENCY_LIMIT");
    } else {
      const t = m.target!;
      const order = await prisma.order.findUniqueOrThrow({ where: { number: BigInt(t.orderNumber) },
        select: { id: true, number: true, status: true, currency: true, totalInCents: true, reservationReleasedAt: true } });
      const read = async () => ({ order: await prisma.order.findUniqueOrThrow({ where: { id: order.id },
        select: { status: true, totalInCents: true, reservationReleasedAt: true } }),
        attempt: await prisma.paymentAttempt.findUniqueOrThrow({ where: { id: t.attemptId },
          select: { id: true, orderId: true, attemptNumber: true, provider: true, providerResourceId: true, status: true, amountInCents: true, currency: true, refundedAmountInCents: true, updatedAt: true } }),
        refunds: (await prisma.paymentRefund.findMany({ where: { paymentAttemptId: t.attemptId }, orderBy: { id: "asc" },
          select: { id: true, providerRefundId: true, providerResourceId: true, amountInCents: true, status: true, idempotencyKey: true, confirmedAt: true } }))
          .map(({idempotencyKey,...r})=>({...r,keySha256:hash(idempotencyKey)})),
        history: await prisma.orderStatusHistory.findMany({ where: { orderId: order.id }, select: { fromStatus: true, toStatus: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
        sales: await prisma.inventoryMovement.findMany({ where: { referenceType: "ORDER", referenceId: order.id, type: "SALE" },
          select: { id: true, inventoryId: true, quantity: true, stockBefore: true, stockAfter: true } }),
        inventory: await prisma.inventory.findMany({ where: { variant: { orderItems: { some: { orderId: order.id } } } }, select: { id: true, stockOnHand: true, stockReserved: true, version: true }, orderBy: { id: "asc" } }),
        events: await prisma.paymentEvent.findMany({ where: { paymentAttemptId: t.attemptId }, select: { id: true, processingStatus: true, receivedAt: true, processedAt: true } }),
        audits: await prisma.auditLog.count({ where: { entityId: order.id, action: "payment.refund_request" } }),
      });
      const baseline = await read(); evidence.before = baseline; await save();
      assert.equal(baseline.attempt.orderId, order.id, "B1_TARGET_MISMATCH");
      assert.equal(baseline.attempt.providerResourceId, t.resourceId, "B1_TARGET_MISMATCH");
      assert.equal(baseline.attempt.provider, "MERCADO_PAGO");
      assert.equal(order.currency, "ARS"); assert.equal(baseline.attempt.currency, "ARS");
      assert.equal(String(order.totalInCents), t.totalInCents); assert.equal(String(baseline.attempt.amountInCents), t.totalInCents);
      const token = env.B1_STAGING_MP_ACCESS_TOKEN; assert.ok(token, "B1_PRIVATE_TOKEN_REQUIRED");
      const gateway = new MercadoPagoOrdersGateway(token, "https://example.invalid", { fetchFn: getOnlyTransport(t.resourceId, send, async () => {
        (evidence.http as unknown[]).push({method:"GET",resourceSha256:hash(t.resourceId),at:new Date()}); await save();
      }) });
      const external = await gateway.getPaymentState(t.resourceId);
      assert.equal(external.providerResourceId, t.resourceId); assert.equal(external.externalReference, mercadoPagoExternalReference(order.number, baseline.attempt.attemptNumber));
      assert.equal(external.currency, "ARS"); assert.equal(external.totalAmountInCents, order.totalInCents);
      const { paymentTransactionId, externalReference, ...safeExternal } = external;
      evidence.external = { ...safeExternal, paymentTransactionSha256: paymentTransactionId ? hash(paymentTransactionId) : null, externalReferenceSha256: externalReference ? hash(externalReference) : null }; await save();
      if (m.mode === "recover") {
        const refund = baseline.refunds.find(r=>r.id===t.refundId);
        assert.ok(refund && refund.status === "SUBMITTED" && refund.providerRefundId === t.providerRefundId
          && refund.providerResourceId === t.resourceId && String(refund.amountInCents) === t.refundInCents && refund.keySha256 === t.keySha256, "B1_REFUND_IDENTITY_MISMATCH");
        assert.equal(baseline.refunds.filter(r=>["CREATED","SUBMITTED"].includes(r.status)).length,1,"B1_MULTIPLE_OPEN_REFUNDS");
        assert.ok(!baseline.refunds.some(r=>r.status==="REQUIRES_REVIEW"),"B1_REQUIRES_REVIEW");
        assert.equal(external.totalPaidAmountInCents,order.totalInCents,"B1_PAID_AMOUNT_MISMATCH");
        assert.equal(external.paymentTransactionCount,1,"B1_MULTIPLE_PAYMENT_TRANSACTIONS");
        assert.equal(external.refundedAmountInCents,baseline.attempt.refundedAmountInCents+refund.amountInCents,"B1_REFUND_DELTA_MISMATCH");
        assert.ok(external.refunds?.every(r=>baseline.refunds.some(local=>local.providerRefundId===r.providerRefundId)),"B1_UNKNOWN_EXTERNAL_REFUND");
        assert.ok(baseline.attempt.updatedAt.getTime() < Date.now() - RECONCILIATION_GRACE_MS, "B1_GRACE_REQUIRED");
        assert.ok(external.refunds?.some(r=>r.providerRefundId===t.providerRefundId && r.amountInCents===refund.amountInCents && r.status==="processed"), "B1_REFUND_NOT_CONFIRMED_EXTERNALLY");
        assert.ok(Date.parse(m.expiresAt)>Date.now(),"B1_APPROVAL_EXPIRED");
        // Same finalizer/CAS as the job, no global candidate scan or checkpoint write.
        evidence.outcome = await new FinalizeMercadoPagoPayment(gateway, new PrismaPaymentConfirmationUnitOfWork(prisma))
          .execute(t.attemptId, external, new Date(), null, baseline.attempt.updatedAt, { refundFollowup: true });
        const after = await read(); evidence.after = after; await save();
        assert.deepEqual(after.inventory, baseline.inventory, "B1_PHYSICAL_INVENTORY_CHANGED");
        assert.deepEqual(after.sales, baseline.sales, "B1_SALES_CHANGED");
        assert.equal(after.audits, baseline.audits, "B1_NEW_REFUND_REQUEST");
        assert.equal(after.refunds.length, baseline.refunds.length, "B1_NEW_REFUND_REQUEST");
        assert.ok(after.refunds.some(r=>r.id===t.refundId && r.providerRefundId===t.providerRefundId && r.keySha256===t.keySha256 && r.status==="CONFIRMED"), "B1_REFUND_NOT_RECOVERED");
        assert.ok(["partially_refunded", "refunded", "duplicate"].includes((evidence.outcome as {kind:string}).kind), "B1_RECOVERY_REQUIRES_REVIEW");
      } else {
        const observations: unknown[] = []; evidence.observations = observations;
        let previousRefunded = baseline.attempt.refundedAmountInCents;
        for (let i = 0; i < m.samples; i++) {
          if (i) await new Promise(done=>setTimeout(done,30000));
          const state = i ? await gateway.getPaymentState(t.resourceId) : external;
          assert.equal(state.providerResourceId,t.resourceId); assert.equal(state.currency,"ARS");
          assert.equal(state.externalReference,mercadoPagoExternalReference(order.number,baseline.attempt.attemptNumber));
          assert.equal(state.totalAmountInCents,order.totalInCents);
          const current = await read();
          observations.push({at:new Date(),providerStatus:state.providerStatus,providerStatusDetail:state.providerStatusDetail,
            refundedAmountInCents:state.refundedAmountInCents,refunds:state.refunds,snapshot:current});
          evidence.after = current; await save();
          assert.ok(current.attempt.refundedAmountInCents >= previousRefunded && current.attempt.refundedAmountInCents <= order.totalInCents, "B1_REFUND_BALANCE_INCONSISTENT");
          assert.ok(current.attempt.status!=="REQUIRES_REVIEW" && !current.refunds.some(r=>r.status==="REQUIRES_REVIEW"), "B1_REQUIRES_REVIEW");
          previousRefunded = current.attempt.refundedAmountInCents;
        }
      }
      evidence.limitations = ["Ledger cubre sólo este proceso; no POST del servidor administrativo ni entrega de webhooks", "Snapshots sucesivos no son una transacción; concurrencia requiere correlación por IDs/horas", "No prueba consumo total ni reservas por variante; contrastar inventario con evidencia administrativa"];
    }
    evidence.status = "captured";
  } catch (error) {
    evidence.failure = { reason: error instanceof Error && /^B1_[A-Z_]+$/.test(error.message) ? error.message : "REDACTED", code: error instanceof Error && "code" in error && /^(P\d{4}|TIMEOUT|NETWORK|INVALID_RESPONSE|NOT_FOUND|AUTHENTICATION)$/.test(String(error.code)) ? String(error.code) : null };
    evidence.status = "stopped"; evidence.reasonCode = "B1_INCONSISTENCY_OR_OPERATION_FAILED"; process.exitCode = 1;
  } finally {
    await prisma.$disconnect(); evidence.finishedAt = new Date(); await save();
    console.info(JSON.stringify({ status: evidence.status, evidence: output, regressionsApproved: [] }));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runStagingCapture().catch(() => { console.error('{"status":"stopped","reasonCode":"B1_CONFIGURATION_OR_EVIDENCE_FAILED"}'); process.exitCode = 1; });
}
