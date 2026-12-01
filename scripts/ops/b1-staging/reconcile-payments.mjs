// Prepared locally only. Installation and activation require separate authorization.
import fs from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";

const base = "/root/ecommerce-lauril-staging";
const bin = "/root/.nvm/versions/node/v22.23.2/bin";
const name = "lauril-staging-b1";
const commandEnv = { PATH: `${bin}:/usr/local/bin:/usr/bin:/bin`,
  HOME: "/root", PM2_HOME: "/root/.pm2" };
let stage = "configuration";
const requireCondition = (ok, code) => { if (!ok) throw new Error(code); };
const active = () => {
  const daemon = Number(fs.readFileSync("/root/.pm2/pm2.pid", "utf8").trim());
  requireCondition(daemon > 1, "PM2_UNAVAILABLE");
  process.kill(daemon, 0);
  const result = spawnSync(`${bin}/pm2`, ["jlist"], { env: commandEnv,
    encoding: "utf8", timeout: 10000, maxBuffer: 8 * 1024 * 1024 });
  requireCondition(result.status === 0 && !result.error, "PM2_READ_FAILED");
  const apps = JSON.parse(result.stdout).filter(app => app.name === name);
  requireCondition(apps.length === 1 && apps[0].pid > 0 &&
    apps[0].pm2_env.status === "online", "STAGING_NOT_ONLINE");
  const app = apps[0], release = fs.realpathSync(app.pm2_env.pm_cwd);
  requireCondition(release.startsWith(`${base}/releases/`) &&
    fs.realpathSync(`/proc/${app.pid}/cwd`) === release, "RELEASE_MISMATCH");
  return { app, release };
};

try {
  const { app, release } = active();
  const runtime = Object.fromEntries(fs.readFileSync(`/proc/${app.pid}/environ`, "utf8")
    .split("\0").filter(Boolean).map(value => {
      const i = value.indexOf("="); return [value.slice(0, i), value.slice(i + 1)];
    }));
  const config = { ...runtime };
  for (const source of [app.pm2_env.env || {}, app.pm2_env])
    for (const key of ["MONGODB_URI", "APP_URL", "NODE_ENV", "MERCADO_PAGO_ENABLED", "MERCADO_PAGO_ACCESS_TOKEN"])
      if (config[key] === undefined && typeof source[key] === "string") config[key] = source[key];
  requireCondition((config.NODE_ENV || "production") === "production", "NODE_ENV_MISMATCH");
  for (const file of [".env.production.local", ".env.local", ".env.production", ".env"]) {
    const full = path.join(release, file);
    if (!fs.existsSync(full)) continue;
    for (const [key, value] of Object.entries(parseEnv(fs.readFileSync(full, "utf8"))))
      if (config[key] === undefined) config[key] = value;
  }
  requireCondition(config.MONGODB_URI && config.APP_URL &&
    !config.MONGODB_URI.includes("${") && !config.APP_URL.includes("${"), "ENV_UNRESOLVED");
  requireCondition(config.MERCADO_PAGO_ENABLED === "true" && config.MERCADO_PAGO_ACCESS_TOKEN?.trim()
    && !config.MERCADO_PAGO_ACCESS_TOKEN.includes("${"), "PAYMENT_CONFIGURATION_MISMATCH");
  const uri = new URL(config.MONGODB_URI), host = new URL(config.APP_URL);
  requireCondition(["mongodb:", "mongodb+srv:"].includes(uri.protocol) &&
    decodeURIComponent(uri.pathname) === "/lauril_ecommerce_staging", "DATABASE_MISMATCH");
  requireCondition(host.protocol === "https:" && host.hostname === "staging.tecnoclean.shop",
    "APP_URL_MISMATCH");
  const pkg = JSON.parse(fs.readFileSync(path.join(release, "package.json"), "utf8"));
  requireCondition(pkg.scripts?.["db:reconcile-payments"] === "tsx scripts/reconcile-payments.ts",
    "RECONCILIATION_COMMAND_MISMATCH");
  const again = active();
  requireCondition(again.app.pid === app.pid && again.release === release, "RELEASE_CHANGED");
  stage = "execution";
  const result = spawnSync(`${bin}/npm`, ["run", "db:reconcile-payments"], {
    cwd: release, env: { ...commandEnv, NODE_ENV: "production", TZ: "UTC",
      MONGODB_URI: config.MONGODB_URI, APP_URL: config.APP_URL,
      MERCADO_PAGO_ENABLED: "true", MERCADO_PAGO_ACCESS_TOKEN: config.MERCADO_PAGO_ACCESS_TOKEN },
    encoding: "utf8", timeout: 210000, maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });
  // Re-emit only a fixed scalar allowlist, never raw stdout/stderr.
  const rows = [result.stdout || "", result.stderr || ""].join("\n").split(/\r?\n/).flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
  const fields = ["event", "requestId", "method", "operation", "resourceSha256", "keySha256", "phase", "status", "providerCode", "elapsedMs",
    "source", "paymentAttemptId", "outcome", "reasonCode", "scope", "job", "scanned", "reconciled", "unchanged", "skipped", "requiresReview", "failed",
    "cycleCutoff", "cycleCompleted", "checkpointAdvanced", "checkpointConflict", "checkpointVersion", "category"];
  for (const row of rows) {
    if (!row || !(row.event === "payment.provider_http" || row.source === "reconciliation" || row.job === "mercado-pago-reconciliation")) continue;
    console.info(JSON.stringify(Object.fromEntries(fields.filter(key => row[key] === null || ["string", "number", "boolean"].includes(typeof row[key])).map(key => [key, row[key]]))));
  }
  const summary = rows.findLast(row => row?.job === "mercado-pago-reconciliation");
  requireCondition(!result.error && result.status === 0 && summary?.status === "ok" && summary.failed === 0
    && summary.requiresReview === 0 && summary.checkpointConflict === false, "RECONCILIATION_FAILED");
  console.info(JSON.stringify({ job: "staging-b1-reconcile-payments", status: "ok", release, at: new Date().toISOString() }));
} catch (error) {
  console.error(JSON.stringify({ job: "staging-b1-reconcile-payments", status: "error", stage,
    reasonCode: /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : "REDACTED",
    at: new Date().toISOString() }));
  process.exitCode = 1;
}
