// Asocia un respaldo verificado a una ventana de Lauril.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const [vps, window] = process.argv.slice(2);
const local = vps === "--local" && process.platform === "linux" && process.getuid() === 0 &&
  process.env.DOTENV_CONFIG_PATH === "/root/lauril-releases/backup.env";
const database = "lauril_ecommerce";

try {
  if (vps === "--check" && process.platform === "linux" && process.getuid() === 0 &&
      process.env.DOTENV_CONFIG_PATH === "/root/lauril-releases/backup.env") {
    const { parse } = createRequire(path.join(process.cwd(), "package.json"))("dotenv");
    const source = new URL(process.env.BACKUP_MONGODB_URI);
    const identities = process.argv.slice(3).map(file => new URL(parse(readFileSync(file)).MONGODB_URI));
    if (identities.length !== 2 || !source.username || !source.password ||
        source.protocol !== "mongodb+srv:" || source.pathname !== "/" + database ||
        !identities.every(uri => uri.protocol === source.protocol && uri.host === source.host && uri.pathname === source.pathname &&
          decodeURIComponent(uri.username) !== decodeURIComponent(source.username))) {
      console.error("El respaldo requiere una identidad separada de runtime y DDL para el mismo destino.");
      process.exit(1);
    }
    if (!process.env.RCLONE_CONFIG_PASS?.trim()) {
      console.error("Falta RCLONE_CONFIG_PASS en backup.env.");
      process.exit(1);
    }
    process.exit(0);
  }
  if (process.argv.length !== 4 || !(local || /^root@[A-Za-z0-9][A-Za-z0-9.-]*$/.test(vps))
      || !/^\/root\/lauril-releases\/deploy\/run\.[A-Za-z0-9]+$/.test(window)) {
    throw new Error("Uso: node scripts/backup-window.mjs root@vps RUTA_DE_VENTANA");
  }
  const directory = local ? window : mkdtempSync(path.join(process.env.LOCALAPPDATA || tmpdir(), "lauril-a1-"));
  const ticketPath = path.join(directory, "a1-ticket.json");
  if (!local) execFileSync("scp", [vps + ":" + window + "/a1-ticket.json", ticketPath], { stdio: "inherit" });
  const ticket = JSON.parse(readFileSync(ticketPath, "utf8"));
  if (!local) {
    const { config } = createRequire(import.meta.url)("dotenv");
    config({ path: fileURLToPath(new URL("../.env.backup.local", import.meta.url)), quiet: true });
  }
  const source = new URL(process.env.BACKUP_MONGODB_URI);
  const sourceSha256 = createHash("sha256").update(source.hostname.toLowerCase() + "/" + database).digest("hex");
  if (source.protocol !== "mongodb+srv:" || source.pathname !== "/" + database
      || ticket.database !== database || !ticket.nonce || ticket.sourceSha256 !== sourceSha256) throw new Error();

  const backupRoot = path.join(local ? window : process.env.LOCALAPPDATA || tmpdir(), "Lauril", "backup-runs");
  const runs = () => existsSync(backupRoot) ? readdirSync(backupRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("run-")).map((entry) => entry.name) : [];
  const previous = new Set(runs());
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("./backup-mongodb.mjs", import.meta.url)), local ? "cut" : "manual"], {
    stdio: "inherit",
    env: { ...process.env, BACKUP_CONSISTENCY_MODE: "writes_paused", BACKUP_RESTORE_URI: "",
      ...(local ? { LOCALAPPDATA: window } : {}) },
  });
  if (result.status !== 0) throw new Error();
  const newRuns = runs().filter((entry) => !previous.has(entry));
  if (newRuns.length !== 1) throw new Error();
  const proof = JSON.parse(readFileSync(path.join(backupRoot, newRuns[0], "result.json"), "utf8"));
  if (proof.stage !== "integrity_verified" || proof.result !== "restore_pending" || !proof.sourceStable
      || !(Date.parse(proof.startedAt) >= Date.parse(ticket.drainedAt))) throw new Error();
  const proofPath = path.join(directory, "a1-window-result.json");
  const staged = local ? proofPath + "." + ticket.nonce : proofPath;
  writeFileSync(staged, JSON.stringify({ nonce: ticket.nonce, sourceSha256, database, result: proof }) + "\n", {
    mode: 0o600, flag: "wx",
  });
  if (local) renameSync(staged, proofPath);
  else {
    execFileSync("scp", [proofPath, vps + ":" + window + "/a1-window-result.json"], { stdio: "inherit" });
    console.log("A1 verificado y asociado a la ventana. Podés continuar en el VPS.");
  }
} catch (error) {
  console.error(error instanceof Error && error.message.startsWith("Uso:")
    ? error.message : vps === "--check" ? "Configuración de respaldo inválida. Revisá la identidad y RCLONE_CONFIG_PASS en backup.env." : "No se acreditó A1. Revisá el registro privado de la copia y mantené la pausa.");
  process.exitCode = 1;
}
