import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const [mongosh, operation, from, to, runtimeFile] = process.argv.slice(2);
const writeIdentity = ["authorize", "apply"].includes(operation);
const versions = ["base", "promotions", "combos"];

function atlasUri(raw) {
  const uri = new URL(raw);
  if (uri.protocol !== "mongodb+srv:" || uri.pathname !== "/lauril_ecommerce" ||
      !uri.hostname.endsWith(".mongodb.net") || !uri.username) throw new Error();
  return uri;
}

function run() {
  if (!["plan", "recover", "authorize", "apply", "verify"].includes(operation) ||
      !versions.includes(from) || !versions.includes(to)) throw new Error();
  const { parse } = require(require.resolve("dotenv", { paths: [process.cwd()] }));
  let runtime, connection;
  try { runtime = atlasUri(parse(fs.readFileSync(runtimeFile)).MONGODB_URI); }
  catch { return fail("No se pudo leer una URI de Atlas válida del runtime."); }
  try { connection = atlasUri(process.env.MONGODB_URI); }
  catch { return fail("La URI de Atlas de la identidad seleccionada es inválida."); }
  if (runtime.host !== connection.host ||
      (decodeURIComponent(runtime.username) !== decodeURIComponent(connection.username)) !== writeIdentity) {
    return fail("La identidad seleccionada no coincide con el destino o la separación de usuarios requerida.");
  }
  const file = new URL("./lauril-migrations.mongosh.js", import.meta.url);
  const result = spawnSync(mongosh, ["--nodb", "--quiet", "--norc", "--file", fileURLToPath(file)], {
    encoding: "utf8",
    env: {
      PATH: process.env.PATH, HOME: "/root", MONGODB_URI: process.env.MONGODB_URI,
      LAURIL_MIGRATION: operation, LAURIL_SCHEMA_FROM: from, LAURIL_SCHEMA_TO: to,
    },
  });
  if (result.error) return fail("No se pudo iniciar mongosh con el runtime de Lauril.");
  const messages = (result.stdout ?? "").split("\n").filter(line => line.startsWith("LAURIL "));
  for (const line of messages) (result.status === 0 ? console.log : console.error)(line.slice(7));
  if (result.status !== 0 || !messages.length) {
    if (!messages.length) console.error("mongosh no devolvió un resultado válido de la migración.");
    process.exitCode = 1;
  }
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

try { run(); }
catch { fail("Falló la preparación local de la migración de Atlas."); }
