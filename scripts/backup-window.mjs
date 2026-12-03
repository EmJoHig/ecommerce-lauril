// Ejecutado por el propietario en el equipo que ya tiene A1 configurado.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const [vps, window] = process.argv.slice(2);
const database = "lauril_ecommerce";

try {
  if (process.argv.length !== 4 || !/^root@[A-Za-z0-9][A-Za-z0-9.-]*$/.test(vps)
      || !/^\/root\/lauril-releases\/deploy\/run\.[A-Za-z0-9]+$/.test(window)) {
    throw new Error("Uso: node scripts/backup-window.mjs root@vps RUTA_DE_VENTANA");
  }
  const directory = mkdtempSync(path.join(process.env.LOCALAPPDATA || tmpdir(), "lauril-a1-"));
  const ticketPath = path.join(directory, "a1-ticket.json");
  execFileSync("scp", [vps + ":" + window + "/a1-ticket.json", ticketPath], { stdio: "inherit" });
  const ticket = JSON.parse(readFileSync(ticketPath, "utf8"));
  config({ path: fileURLToPath(new URL("../.env.backup.local", import.meta.url)), quiet: true });
  const source = new URL(process.env.BACKUP_MONGODB_URI);
  const sourceSha256 = createHash("sha256").update(source.hostname.toLowerCase() + "/" + database).digest("hex");
  if (source.protocol !== "mongodb+srv:" || source.pathname !== "/" + database
      || ticket.database !== database || !ticket.nonce || ticket.sourceSha256 !== sourceSha256) throw new Error();

  const backupRoot = path.join(process.env.LOCALAPPDATA || tmpdir(), "Lauril", "backup-runs");
  const runs = () => existsSync(backupRoot) ? readdirSync(backupRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("run-")).map((entry) => entry.name) : [];
  const previous = new Set(runs());
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("./backup-mongodb.mjs", import.meta.url)), "manual"], {
    stdio: "inherit",
    env: { ...process.env, BACKUP_CONSISTENCY_MODE: "writes_paused", BACKUP_RESTORE_URI: "" },
  });
  if (result.status !== 0) throw new Error();
  const newRuns = runs().filter((entry) => !previous.has(entry));
  if (newRuns.length !== 1) throw new Error();
  const proof = JSON.parse(readFileSync(path.join(backupRoot, newRuns[0], "result.json"), "utf8"));
  if (proof.stage !== "integrity_verified" || proof.result !== "restore_pending" || !proof.sourceStable
      || !(Date.parse(proof.startedAt) >= Date.parse(ticket.drainedAt))) throw new Error();
  const proofPath = path.join(directory, "a1-window-result.json");
  writeFileSync(proofPath, JSON.stringify({ nonce: ticket.nonce, sourceSha256, database, result: proof }) + "\n", {
    mode: 0o600, flag: "wx",
  });
  execFileSync("scp", [proofPath, vps + ":" + window + "/a1-window-result.json"], { stdio: "inherit" });
  console.log("A1 verificado y asociado a la ventana. Podés continuar en el VPS.");
} catch (error) {
  console.error(error instanceof Error && error.message.startsWith("Uso:")
    ? error.message : "No se acreditó A1. Revisá el registro privado de la copia y mantené la pausa.");
  process.exitCode = 1;
}
