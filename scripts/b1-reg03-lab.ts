// Local validation only. Never imported by application composition or routes.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createTcpServer, connect } from "node:net";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";

export function assertLabConfiguration(env: Readonly<Record<string, string | undefined>>, args: string[]) {
  assert.equal(args.length, 0, "REG03_ARGUMENTS_FORBIDDEN");
  assert.notEqual(env.NODE_ENV, "production", "REG03_PRODUCTION_FORBIDDEN");
  for (const key of ["MONGODB_URI", "DATABASE_URL", "MERCADO_PAGO_ACCESS_TOKEN", "MERCADO_PAGO_WEBHOOK_SECRET"]) {
    assert.ok(!env[key], "REG03_EXTERNAL_CONFIGURATION_FORBIDDEN");
  }
  assert.notEqual(env.MERCADO_PAGO_ENABLED, "true", "REG03_EXTERNAL_CONFIGURATION_FORBIDDEN");
}

export const fingerprint = (value: string) => createHash("sha256").update(value).digest("hex");
export const evidenceJson = (value: unknown) => JSON.stringify(value, (_, item: unknown) =>
  typeof item === "bigint" ? item.toString() : item, 2);

async function freePort() {
  const server = createTcpServer();
  await new Promise<void>((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  await new Promise<void>((done, reject) => server.close((error) => error ? reject(error) : done()));
  return address.port;
}

// No URI input, no dotenv, no existing database. Own mongod, fresh directory,
// loopback only, explicit datasource override, no shell and bounded startup.
export async function startIsolatedMongo(runDirectory: string) {
  const dbDirectory = join(runDirectory, "mongo");
  await mkdir(dbDirectory);
  const expectedDirectory = await realpath(dbDirectory);
  const port = await freePort();
  const uri = `mongodb://127.0.0.1:${port}/b1_reg03?directConnection=true`;
  const childEnv: NodeJS.ProcessEnv = { NODE_ENV: "test", ...Object.fromEntries(["PATH", "Path", "SystemRoot", "TEMP", "TMP", "HOME", "USERPROFILE"]
    .flatMap((key) => process.env[key] ? [[key, process.env[key]!]] : [])) };
  const child = spawn("mongod", ["--bind_ip", "127.0.0.1", "--port", String(port), "--replSet", "b1reg03",
    "--dbpath", dbDirectory, "--logpath", join(runDirectory, "mongo.log"), "--oplogSize", "32"],
  { stdio: "ignore", windowsHide: true, env: childEnv });
  let failed = false;
  child.once("error", () => { failed = true; });
  let exited = false;
  const exit = new Promise<void>((done) => child.once("close", () => { exited = true; done(); }));
  const close = async () => {
    if (!exited) { child.kill(); await exit; }
    // Delete only the fresh child database directory, never a supplied path.
    assert.equal(await realpath(dbDirectory), expectedDirectory);
    assert.equal(relative(await realpath(runDirectory), expectedDirectory), "mongo");
    await rm(expectedDirectory, { recursive: true });
  };
  try {
    const deadline = Date.now() + 30_000;
    while (true) {
      assert.ok(!failed && !exited && Date.now() < deadline, "REG03_MONGOD_START_FAILED");
      const listening = await new Promise<boolean>((done) => {
        const socket = connect(port, "127.0.0.1");
        socket.setTimeout(200);
        socket.once("connect", () => { socket.destroy(); done(true); });
        socket.once("error", () => { socket.destroy(); done(false); });
        socket.once("timeout", () => { socket.destroy(); done(false); });
      });
      if (listening) break;
      await delay(100);
    }
    await promisify(execFile)("mongosh", [uri, "--quiet", "--norc", "--eval",
      `if(Number(db.serverStatus().pid)!==${child.pid})quit(3);` +
      `rs.initiate({_id:'b1reg03',members:[{_id:0,host:'127.0.0.1:${port}'}]});` +
      "let ready=false; for(let i=0;i<200;i++){if(db.hello().isWritablePrimary){ready=true;break;}sleep(100);}if(!ready)quit(2);"],
    { timeout: 30_000, windowsHide: true, env: childEnv });
    return { uri, close };
  } catch {
    await close();
    throw new Error("REG03_ISOLATED_MONGO_UNAVAILABLE");
  }
}

export async function createRunDirectory() {
  const root = resolve(import.meta.dirname, "../tmp/b1-reg03");
  await mkdir(root, { recursive: true });
  return mkdtemp(join(root, "run-"));
}

export type LabPhase = "request" | "reconciliation";
type HttpEntry = { phase: LabPhase; method: string; path: string; allowed: boolean };

export function createTransportGate(origin: string, resourceId: string, send: typeof fetch = fetch, maxPosts = 1) {
  assert.ok(Number.isInteger(maxPosts) && maxPosts >= 1 && maxPosts <= 3, "REG03_INVALID_POST_BUDGET");
  const base = new URL(origin);
  assert.equal(base.hostname, "127.0.0.1", "REG03_NONLOCAL_TRANSPORT");
  assert.equal(base.protocol, "http:", "REG03_NONLOCAL_TRANSPORT");
  assert.ok(base.port && base.pathname === "/" && !base.username && !base.password && !base.search && !base.hash,
    "REG03_INVALID_TRANSPORT");
  assert.match(resourceId, /^LAB-[A-Z0-9-]+$/, "REG03_INVALID_RESOURCE");
  const path = `/v1/orders/${resourceId}`;
  const entries: HttpEntry[] = [];
  let phase: LabPhase = "request";
  let posts = 0;
  return {
    entries,
    reconcile() { phase = "reconciliation"; },
    fetch: (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      // The real gateway passes URL strings. Reject other inputs before I/O.
      assert.equal(typeof input, "string", "REG03_INVALID_REQUEST");
      const url = new URL(input as string);
      const method = init?.method ?? "GET";
      const allowed = url.origin === base.origin && !url.username && !url.password && !url.search && !url.hash
        && ((method === "GET" && url.pathname === path)
          || (phase === "request" && method === "POST" && url.pathname === `${path}/refund` && posts < maxPosts));
      // Only allowlisted paths enter evidence; rejected URLs may contain secrets.
      entries.push({ phase, method: ["GET", "POST"].includes(method) ? method : "OTHER",
        path: url.pathname === path || url.pathname === `${path}/refund` ? url.pathname : "REDACTED", allowed });
      assert.ok(allowed, "REG03_HTTP_BLOCKED");
      if (method === "POST") posts += 1;
      return send(input, { ...init, redirect: "error" });
    }) as typeof fetch,
  };
}

// A local provider simulator, not Mercado Pago. No webhook sender or public route.
// Confirmation is immediate externally; the local app sees it only on GET.
export async function startProviderSimulator(resourceId: string, externalReference: string,
  options: { beforeRefundReply?: () => Promise<void> } = {}) {
  const path = `/v1/orders/${resourceId}`;
  const received: Array<{ method: string; path: string }> = [];
  const refunds: Array<{ id: string; amount: string; status: string }> = [];
  let refunded = 0n;
  let nextGetError = 0;
  const server = createServer((request, response) => {
    const method = request.method;
    const route = request.url;
    const reply = (status: number, data: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(data));
    };
    if (method === "GET" && route === path) {
      received.push({ method, path: route });
      if (nextGetError) { const status = nextGetError; nextGetError = 0; reply(status, {}); return; }
      reply(200, { id: resourceId, status: "processed", status_detail: refunded === 450000n ? "refunded" : refunded ? "partially_refunded" : "accredited",
        external_reference: externalReference, currency: "ARS", total_amount: "4500.00", total_paid_amount: "4500.00",
        transactions: { payments: [{ id: "LAB-PAYMENT" }], refunds } });
    } else if (method === "POST" && route === `${path}/refund` && refunded < 450000n
      && request.headers["x-idempotency-key"]) {
      let body = "";
      request.on("data", (chunk: Buffer) => { body += chunk.toString(); if (body.length > 4096) request.destroy(); });
      request.on("end", () => {
        let amount = 450000n - refunded;
        try {
          if (body) {
            const parsed: unknown = JSON.parse(body);
            assert.ok(parsed && typeof parsed === "object" && "transactions" in parsed);
            const transactions = parsed.transactions as Array<{ id: string; amount: string }>;
            assert.equal(transactions.length, 1);
            assert.equal(transactions[0]!.id, "LAB-PAYMENT");
            assert.match(transactions[0]!.amount, /^\d+\.\d{2}$/);
            amount = BigInt(transactions[0]!.amount.replace(".", ""));
            assert.ok(amount > 0n && amount <= 450000n - refunded);
          }
        } catch { reply(400, {}); return; }
        received.push({ method, path: route });
        const refund = { id: refunds.length ? `LAB-REFUND-${refunds.length + 1}` : "LAB-REFUND",
          amount: `${amount / 100n}.${(amount % 100n).toString().padStart(2, "0")}`, status: "processed" };
        refunds.push(refund); refunded += amount;
        void (async () => {
          await options.beforeRefundReply?.();
          reply(200, { status: "processed", transactions: { refunds: [refund] } });
        })().catch(() => reply(500, {}));
      });
    } else reply(409, {});
  });
  await new Promise<void>((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { origin: `http://127.0.0.1:${address.port}`, received,
    failNextGet(status: 404 | 503) { nextGetError = status; },
    close: () => new Promise<void>((done, reject) => {
      server.close((error) => error ? reject(error) : done()); server.closeAllConnections();
    }) };
}
