# Operación de Lauril Ecommerce

El estado productivo restringido vigente, las rutas efectivas, el respaldo A1 y
el rollback con v2 están documentados en el [cierre técnico del 2 de diciembre de 2026](DEPLOY-PRODUCTIVO-RESTRINGIDO.md#cierre-técnico-del-2-de-diciembre-de-2026).
Ese procedimiento también registra las autorizaciones requeridas antes de
retirar el control financiero o abrir el acceso comercial.

## Antes de desplegar checkout exclusivamente autenticado

Visitantes conservan navegación y carrito; confirmar Order e iniciar Mercado Pago
requieren customer autenticado y activo. No se reasignan pedidos guest históricos.

En la consola MongoDB autorizada de producción, sobre la base de la aplicación,
ejecutar esta consulta de sólo lectura y registrar el conteo:

```javascript
db.orders.countDocuments({
  customer_id: null,
  status: "PENDING_PAYMENT",
  payment_expires_at: { $gt: new Date() }
})
```

Si el resultado es mayor que cero, requieren una decisión operativa antes del
deploy o esperar su expiración automática y verificar nuevamente. No asociarlos
silenciosamente a cuentas. Esta consulta no fue ejecutada desde Codex.
La lectura histórica se conserva, pero el token guest no inicia nuevos pagos.
Los enlaces de Mercado Pago emitidos previamente no son revocados por este cambio;
su tratamiento sigue en el webhook autoritativo y la lógica existente de pago tardío.

## Referencias de producción

- Repositorio en el VPS: `/root/ecommerce-lauril`.
- Rama productiva: `main`.
- Proceso PM2 de la aplicación: `lauril-ecommerce`.
- Comando efectivo del proceso PM2: `npm start`.
- Health check: `/api/health`.
- Job de expiración: `npm run db:expire-orders`.
- Servicio systemd: `lauril-expire-orders.service`.
- Timer systemd: `lauril-expire-orders.timer`.

Los comandos dirigidos al VPS de este runbook los ejecuta manualmente y
exclusivamente el propietario, con los permisos indicados. Codex prepara los
procedimientos y analiza los resultados; no accede ni administra el servidor.
La política completa está en [AGENTS.md](../AGENTS.md#acceso-y-administración-del-vps).
En cada intervención, distinguir comandos de lectura de los que modifican
recursos y explicitar su autorización; el runbook no autoriza cambios productivos.
PM2 administra la aplicación; systemd ejecuta el job de expiración.
Staging no usa este timer de producción: sus validaciones de expiración se
ejecutan por separado en su propio entorno.

## Consultar estado y logs

```bash
cd /root/ecommerce-lauril
pm2 status lauril-ecommerce
pm2 logs lauril-ecommerce --lines 100 --nostream
```

Consultar el health check usando el dominio HTTPS de producción:

```bash
curl --fail --show-error --silent https://tecnoclean.shop/api/health
```

Comprobar la respuesta del endpoint junto con el estado y los logs de PM2.

```bash
systemctl status lauril-expire-orders.timer
systemctl list-timers --all | grep lauril-expire-orders
systemctl status lauril-expire-orders.service
journalctl -u lauril-expire-orders.service
```

Para acotar los logs del job o seguir las próximas ejecuciones:

```bash
journalctl -u lauril-expire-orders.service --since "30 minutes ago" --no-pager
journalctl -u lauril-expire-orders.service -f
```

El servicio es `oneshot`: puede figurar inactivo después de completar una
ejecución correctamente. Revisar el resultado y los logs, además de confirmar
que el timer permanece activo y tiene una próxima ejecución programada.
`expired: 0` es un resultado válido cuando no hay pedidos elegibles para expirar.

### A2: diagnóstico básico de errores

En el VPS, comprobar HTTPS y proceso. `/api/health` confirma que responde la
aplicación; no consulta MongoDB en producción. Si falla una operación concreta,
revisar los logs de esa operación aunque el health responda `ok`.

```bash
curl --fail --show-error --silent https://tecnoclean.shop/api/health
pm2 status lauril-ecommerce
pm2 logs lauril-ecommerce --err --lines 100 --nostream
journalctl -u lauril-expire-orders.service -n 100 --no-pager
systemctl status lauril-expire-orders.timer
systemctl status lauril-reconcile-payments.timer
journalctl -u lauril-reconcile-payments.service -n 100 --no-pager
```

Tras el backup del 17/11/2026, el operador comprobó en el VPS PM2 `online`,
ambos timers `active` y health HTTP 200. Comprobar el estado actual antes de
interpretar la ausencia de entradas. En PM2 buscar `payment.webhook_failed`,
`payment.checkout_start_failed` y `payment.requires_review`; en journal buscar
`status":"error"` o `status":"partial"`. Los fallos de webhook y jobs indican
`category` (`application`, `database` o `payment_provider`); los jobs incluyen
`job` y, cuando corresponde, `reasonCode`. Las excepciones completas no se
imprimen porque podrían contener URIs, tokens o datos personales.

Ante un error crítico, anotar hora UTC, proceso/job, categoría y código seguro;
comprobar si se repite y si afecta pedidos o pagos. Revisar configuración,
conectividad y estado del proveedor por canales privados. Para pagos con
`requires_review` o conciliación parcial, seguir el procedimiento manual de
[PAYMENTS.md](PAYMENTS.md) antes de reintentar o intervenir datos. No compartir
logs sin revisar y ocultar cualquier dato sensible presente.

## Propuesta de expiración automática de staging B1 — no instalada

Propuesta preparada el 30/11/2026 para evaluación del propietario. No autoriza
instalación, activación ni ejecución manual. El diagnóstico de staging no halló
unidades/cron de expiración identificables; #10033 sigue pendiente tras vencer.
La programación productiva descrita más abajo no se reutiliza ni se modifica.

### 1. Alcance previo: sólo lectura

En la sesión mongosh existente, consultar exclusivamente la base de staging. El
filtro replica el selector de `db:expire-orders`: pendiente, vencido y reserva
no liberada (null o campo ausente). Se listan todos los elegibles al corte, aunque
el job toma como máximo 100 por ejecución. La programación permanente procesará
también los que venzan después: la autorización debe contemplar ambos alcances.
No activar si aparecen pedidos inesperados o estados locales contradictorios.

```javascript
(() => {
  const d = db.getSiblingDB("lauril_ecommerce_staging");
  const cutoff = new Date();
  const candidates = d.orders.aggregate([
    {$match: {status: "PENDING_PAYMENT", payment_expires_at: {$lte: cutoff},
      reservation_released_at: null}},
    {$sort: {payment_expires_at: 1, _id: 1}},
    {$project: {_id: 1, order_number: 1, status: 1, total_in_cents: 1,
      payment_expires_at: 1, reservation_released_at: 1}},
    {$lookup: {from: "order_items", localField: "_id", foreignField: "order_id",
      pipeline: [{$project: {_id: 0, sku: 1, quantity: 1}}], as: "items"}},
    {$lookup: {from: "payment_attempts", localField: "_id", foreignField: "order_id",
      pipeline: [{$project: {_id: 0, status: 1, amount_in_cents: 1,
        refunded_amount_in_cents: 1, approved_at: 1}}], as: "payments"}},
    {$lookup: {from: "inventory_movements", localField: "_id", foreignField: "reference_id",
      pipeline: [{$match: {reference_type: "ORDER", type: "SALE"}},
        {$project: {_id: 0, quantity: 1, created_at: 1}}], as: "sales"}}
  ], {maxTimeMS: 5000}).toArray();
  print(EJSON.stringify({database: d.getName(), cutoff, count: candidates.length,
    maxPerExecution: 100, candidates}, null, 2));
})();
```

Conservar #10033: no pagar, cancelar, editar ni invocar el expirador manualmente.
Si aparece elegible, sin acreditación local ni SALE, puede servir para observar
la primera cancelación programada tras instalar el timer. La acreditación tardía
posterior depende de que su checkout original siga admitiendo el flujo de Prueba.
Una programación creada ahora no acredita que existiera antes de este diagnóstico.

### 2. Definición revisable del lanzador operativo

Sólo después de autorización, el propietario guardará el contenido siguiente en
`/root/ecommerce-lauril-staging/expire-orders.mjs`, root:root y modo 0700. No
sobrescribir un archivo existente sin revisarlo. Es un lanzador del script actual,
sin reglas nuevas de cancelación ni llamadas al proveedor de pagos.

Resuelve el directorio real del proceso PM2 exacto en cada ejecución; no depende
de `current`, de un symlink ni de un SHA fijo. Lee privadamente la configuración
del proceso y los archivos dotenv de ese release, sin ejecutar archivos como
shell. Aborta si el proceso no está online, cambia durante la preparación, la
ruta no pertenece a releases de staging, faltan datos, o la URI/APP_URL no
corresponden a la base y host exactos de staging. No modifica credenciales.

```javascript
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
    for (const key of ["MONGODB_URI", "APP_URL", "NODE_ENV"])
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
  const uri = new URL(config.MONGODB_URI), host = new URL(config.APP_URL);
  requireCondition(["mongodb:", "mongodb+srv:"].includes(uri.protocol) &&
    decodeURIComponent(uri.pathname) === "/lauril_ecommerce_staging", "DATABASE_MISMATCH");
  requireCondition(host.protocol === "https:" && host.hostname === "staging.tecnoclean.shop",
    "APP_URL_MISMATCH");
  const pkg = JSON.parse(fs.readFileSync(path.join(release, "package.json"), "utf8"));
  requireCondition(pkg.scripts?.["db:expire-orders"] === "tsx scripts/expire-pending-orders.ts",
    "EXPIRATION_COMMAND_MISMATCH");
  const again = active();
  requireCondition(again.app.pid === app.pid && again.release === release, "RELEASE_CHANGED");
  stage = "execution";
  const result = spawnSync(`${bin}/npm`, ["run", "db:expire-orders"], {
    cwd: release, env: { ...commandEnv, NODE_ENV: "production", TZ: "UTC",
      MONGODB_URI: config.MONGODB_URI, APP_URL: config.APP_URL },
    encoding: "utf8", timeout: 210000, maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });
  const summaries = (result.stdout || "").split(/\r?\n/).flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  }).filter(value => value && value.job === "expire-pending-orders");
  const summary = summaries.at(-1);
  requireCondition(!result.error && result.status === 0 && summary?.status === "ok" &&
    Number.isInteger(summary.expired) && summary.expired >= 0, "EXPIRATION_FAILED");
  console.info(JSON.stringify({ job: "staging-b1-expire-orders", status: "ok",
    release, expired: summary.expired, at: new Date().toISOString() }));
} catch (error) {
  console.error(JSON.stringify({ job: "staging-b1-expire-orders", status: "error", stage,
    reasonCode: /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : "REDACTED",
    at: new Date().toISOString() }));
  process.exitCode = 1;
}
```

No copiar URI/tokens a los archivos systemd, argumentos ni registros. Dotenv se
interpreta sin expansión; si la configuración requiere interpolación `${...}`, el
lanzador se detiene y debe revisarse esa dependencia antes de autorizarlo. Las
llamadas capturan stdout/stderr y publican sólo el resumen permitido; un error no
imprime mensajes del proveedor, Prisma, variables ni payloads. Se preservan los
errores por código/etapa y exit status. No ejecutarlo para «probar» su configuración:
ejecutarlo ya procesa pedidos. La validación previa de abajo sólo comprueba sintaxis.

### 3. Unidades nuevas, exclusivas de staging

Después de autorización, crear root:root, modo 0644, sin sobrescribir unidades
existentes. Archivo `/etc/systemd/system/lauril-staging-b1-expire-orders.service`:

```ini
[Unit]
Description=Lauril staging B1 - Expirar pedidos pendientes
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=root
WorkingDirectory=/root/ecommerce-lauril-staging
Environment="PATH=/root/.nvm/versions/node/v22.23.2/bin:/usr/local/bin:/usr/bin:/bin"
Environment="PM2_HOME=/root/.pm2"
UMask=0077
ExecStart=/usr/bin/flock --verbose -n -E 75 /run/lauril-staging-b1-expire-orders.lock /root/.nvm/versions/node/v22.23.2/bin/node /root/ecommerce-lauril-staging/expire-orders.mjs
SuccessExitStatus=75
TimeoutStartSec=240
KillMode=control-group
StandardOutput=journal
StandardError=journal
SyslogIdentifier=lauril-staging-b1-expire-orders
```

Archivo `/etc/systemd/system/lauril-staging-b1-expire-orders.timer`:

```ini
[Unit]
Description=Lauril staging B1 - Expiracion cada cinco minutos

[Timer]
OnActiveSec=5min
OnUnitActiveSec=5min
AccuracySec=30s
RandomizedDelaySec=0
Unit=lauril-staging-b1-expire-orders.service

[Install]
WantedBy=timers.target
```

La primera ejecución será programada aproximadamente cinco minutos después de
activar el timer, con precisión de 30 s; no ejecutar el servicio manualmente.
Luego la referencia es la última activación. El bloqueo y el nombre de unidad
son distintos de producción; una ejecución ya activa no se solapa por systemd y
`flock` protege otras invocaciones que utilicen ese mismo lock. Exit 75 significa
omisión por bloqueo, no cancelación comprobada. No se reutiliza el lock productivo.

### 4. Comprobación e instalación: diferidas hasta autorización

Requisitos: paths de Node/npm/PM2 existentes, `flock`, PM2 de root ya activo,
release con tsx/Prisma generados y configuración de staging sin ambigüedad. No
instalar dependencias ni copiar credenciales. Revisar y autorizar el resultado
del paso 1 antes de crear archivos; refrescar esa lectura antes de activar si el
alcance pudo cambiar. Si hay interpolación dotenv, unidad/archivo previo, proceso
ambiguo o un candidato inesperado, detenerse sin cambiar estados/configuración.

Una vez autorizados y creados los tres archivos anteriores, el propietario hará:

```bash
(
set -euo pipefail
for file in /root/ecommerce-lauril-staging/expire-orders.mjs /etc/systemd/system/lauril-staging-b1-expire-orders.service /etc/systemd/system/lauril-staging-b1-expire-orders.timer; do
  test -f "$file" && test ! -L "$file"
  test "$(stat -c '%U:%G' "$file")" = root:root
done
test "$(stat -c '%a' /root/ecommerce-lauril-staging/expire-orders.mjs)" = 700
test "$(stat -c '%a' /etc/systemd/system/lauril-staging-b1-expire-orders.service)" = 644
test "$(stat -c '%a' /etc/systemd/system/lauril-staging-b1-expire-orders.timer)" = 644
/root/.nvm/versions/node/v22.23.2/bin/node --check /root/ecommerce-lauril-staging/expire-orders.mjs
systemd-analyze verify /etc/systemd/system/lauril-staging-b1-expire-orders.service /etc/systemd/system/lauril-staging-b1-expire-orders.timer
# Sólo si ambas comprobaciones son satisfactorias:
systemctl daemon-reload
systemctl enable --now lauril-staging-b1-expire-orders.timer
)
```

No ejecutar esta secuencia todavía. No se reinicia PM2 ni ninguna unidad
productiva. La recarga registra las unidades nuevas; no edita unidades de producción.

Después de su primera ejecución natural, comprobar sólo estas unidades y #10033:

```bash
systemctl show lauril-staging-b1-expire-orders.timer --property=ActiveState,LastTriggerUSec,NextElapseUSecMonotonic,TimersMonotonic
systemctl show lauril-staging-b1-expire-orders.service --property=Result,ExecMainStatus,ExecMainStartTimestamp,ExecMainExitTimestamp
journalctl -u lauril-staging-b1-expire-orders.service -n 30 --no-pager --utc
```

Esperado: timer activo; ejecución status ok con release dinámico y número de
expirados; #10033 CANCELLED, reserva liberada, historial de cancelación y cero
SALE. No pagar hasta comprobarlo. Si falla, detener sólo este timer mediante
`systemctl disable --now lauril-staging-b1-expire-orders.timer` y conservar logs;
ello no interrumpe un servicio ya en ejecución ni revierte cancelaciones. No
restaurar estados/reservas manualmente. Esperar que finalice antes de intervenir.

Los cambios futuros de release deben conservar el directorio elegido hasta que
termine cualquier ejecución en curso. La próxima activación resolverá de nuevo
el proceso activo; no hay ruta fija a `8fde510` ni dependencia de `current`.

## Expiración programada

El timer activa el servicio aproximadamente cada cinco minutos. `OnBootSec=2min`
programa la primera activación a los dos minutos del arranque. Si el timer se
habilita cuando el servidor ya lleva más de dos minutos encendido, systemd puede
disparar la primera ejecución inmediatamente. Las siguientes toman como
referencia la última activación del servicio. `AccuracySec=30s` permite una
ventana de precisión de 30 segundos; no es un cron alineado al reloj.

El servicio ejecuta `npm run db:expire-orders` desde el repositorio de producción.
`flock -n` obtiene un bloqueo exclusivo sobre `/run/lauril-expire-orders.lock`
sin esperar: si ya está ocupado, omite esa ejecución con código 75.
`SuccessExitStatus=75` trata esa omisión como un resultado aceptado por systemd.
La exclusión cubre las invocaciones que usan el mismo archivo de bloqueo;
ejecutar `npm run db:expire-orders` directamente no adquiere ese bloqueo.

Para una ejecución manual en producción que conserve la configuración y el
bloqueo del servicio:

```bash
systemctl start lauril-expire-orders.service
journalctl -u lauril-expire-orders.service -n 100 --no-pager
```

### Definiciones de referencia

La ruta de Node/npm corresponde a la instalación de producción indicada. Si se
actualiza Node, revisar tanto `Environment` como `ExecStart` antes de recargar
las unidades.

```ini
# /etc/systemd/system/lauril-expire-orders.service
[Unit]
Description=Lauril - Expirar pedidos pendientes
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=root
WorkingDirectory=/root/ecommerce-lauril
Environment="PATH=/root/.nvm/versions/node/v22.23.2/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
ExecStart=/usr/bin/flock -n -E 75 /run/lauril-expire-orders.lock /root/.nvm/versions/node/v22.23.2/bin/npm run db:expire-orders
SuccessExitStatus=75
```

```ini
# /etc/systemd/system/lauril-expire-orders.timer
[Unit]
Description=Lauril - Ejecutar expiración de pedidos cada 5 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
AccuracySec=30s
Unit=lauril-expire-orders.service

[Install]
WantedBy=timers.target
```

Después de instalar o modificar estas unidades, recargar la configuración de
systemd y habilitar el timer:

```bash
systemctl daemon-reload
systemctl enable --now lauril-expire-orders.timer
systemctl status lauril-expire-orders.timer
```

### Deshabilitar temporalmente y reactivar

Detener el timer y evitar que se active automáticamente en el próximo arranque:

```bash
systemctl disable --now lauril-expire-orders.timer
```

Esto no interrumpe una ejecución del servicio que ya esté en curso ni impide
iniciarlo manualmente. Durante la pausa no se programan nuevas expiraciones
automáticas desde este timer; comprobar el servicio y sus logs.

Reactivar la programación al finalizar la intervención:

```bash
systemctl enable --now lauril-expire-orders.timer
systemctl status lauril-expire-orders.timer
systemctl list-timers --all | grep lauril-expire-orders
```

## Reconciliación de pagos

La instalación no formó parte del cambio original descrito en esta sección.
Tras el backup del 17/11/2026, el operador comprobó en el VPS que
`lauril-reconcile-payments.timer` estaba `active`.
El 23/11/2026 se confirmó nuevamente que los timers de conciliación y
expiración estaban activos. Ambos servicios terminaron con `Result=success` y
`ExecMainStatus=0`: expiración informó `expired=0`; conciliación Mercado Pago
informó `status=ok`, `failed=0`, ciclo completado y checkpoint avanzado.
PM2 `lauril-ecommerce` permanecía online y estable durante tres días.

El job concilia la confirmación de pagos pendientes (pending payment settlement).
El progreso entre corridas se conserva en MongoDB mediante
`PaymentReconciliationCheckpoint`; no requiere cursor manual ni memoria del
proceso. La prueba de 150 candidatos confirma que, tras 100 errores persistentes,
la siguiente corrida alcanza las otras 50 aprobaciones.

El webhook es el mecanismo primario. Proponemos una corrida cada **10 minutos**,
con gracia de **5 minutos**, páginas de **25** y máximo **100** intentos secuenciales
por corrida. Es una red de seguridad, evita competir con startPayment y no agrega
tráfico cada minuto. A lo sumo realiza 100 GET por corrida. El job no envía POST
de refunds: prepara la operación local de pago tardío y sigue solicitudes abiertas.
Usa configuración Mercado Pago/DB
existente, sin variables nuevas. El modelo nuevo requiere la sincronización de
schema indicada abajo antes de la activación futura.

Selecciona intentos de Mercado Pago `CREATED/PENDING` o con refund local
`CREATED/SUBMITTED/REQUIRES_REVIEW`, con `updatedAt < cycleCutoff`, por
`(updatedAt, id)` ascendente. Los estados terminales/revisión sólo participan si
hay solicitud local abierta, en seguimiento sin nuevas ventas ni solicitudes
externas. No barre todos los históricos ni detecta necesariamente refunds
iniciados sólo en Mercado Pago. No puede recuperar automáticamente un intento
sin recurso externo: registra skip sin cambiarlo. Consultar las garantías
y limitaciones en [PAYMENTS.md](PAYMENTS.md#reconciliación-periódica-de-mercado-pago).

Ejecución manual en el entorno elegido y con su configuración ya verificada:

```bash
npm run db:reconcile-payments
```

Requiere `MONGODB_URI`, `MERCADO_PAGO_ENABLED=true`, `MERCADO_PAGO_ACCESS_TOKEN`
y `APP_URL` existentes. No es dry-run: puede confirmar ventas, preparar un
auto-refund FULL local y confirmar refunds conocidos mediante GET. El envío
inicial del auto-refund exige webhook auténtico o intervención autorizada con la
operación/clave persistidas; el job no lo envía. La ejecución remota corresponde
al propietario con autorización específica. Las pruebas de desarrollo ejecutan
el script con DB/gateway simulados, nunca contra producción.

Cada intento emite JSON con `source: "reconciliation"`, `paymentAttemptId`,
`outcome` y, cuando corresponde, `reasonCode`. No registra PII, tokens, firmas,
payloads ni mensajes crudos de excepciones. Ejemplo de resumen:

```json
{"job":"mercado-pago-reconciliation","status":"ok","scanned":4,"reconciled":1,"unchanged":1,"skipped":1,"requiresReview":1,"failed":0,"nextCursor":null,"cycleCutoff":"2026-09-27T12:00:00.000Z","cycleCompleted":true,"checkpointAdvanced":true,"checkpointConflict":false,"checkpointVersion":5}
```

Los contadores son excluyentes: `reconciled` incluye aprobación, rechazo,
cancelación o refund; `unchanged` corresponde a pendiente/duplicado; `skipped`
a falta de recurso o cambio concurrente; `requiresReview` a incoherencia o pago
tardío; `failed` a un error individual recuperable. Todos suman `scanned`.
`unchanged` no implica ausencia de actualización de metadata del proveedor.

Errores individuales de GET o conflictos permiten seguir con el siguiente.
`failed > 0` produce `status: "partial"` y exit 1. Fallos de consulta DB,
configuración, autenticación del proveedor, rate limit o errores inesperados
detienen la corrida, imprimen `status: "error"` y devuelven exit 1; los logs por
intento anteriores conservan el progreso. No hay retry HTTP agresivo. Prisma se
desconecta en `finally`. Revisar logs y credenciales/configuración sin publicarlas;
tras corregir la causa puede repetirse la corrida con seguridad.
Los fallos globales distinguen `reasonCode: "configuration_failed"` (argumentos,
variables o carga de configuración) de `"execution_failed"` sin revelar valores.
Importar el script no ejecuta el job: sólo el entrypoint CLI o una llamada explícita
a `runReconciliationJob` lo inicia.

### Ensayo local aislado de REG-03

Desde el worktree B1, con mongod y mongosh instalados en PATH:

```bash
npm run validate:b1:reg03
```

No requiere acceso al VPS, variables de pagos ni URI de base de datos. No carga
dotenv; rechaza configuración externa de DB/pagos, argumentos y modo producción.
Crea un mongod propio en loopback y un simulador HTTP local, solicita un FULL
ficticio por los casos de uso existentes y confirma sólo ese intento mediante
reconciliación. Espera los cinco minutos reales de gracia; no alterar timestamps
ni checkpoint para acelerarlo. No invocar `db:reconcile-payments` como sustituto.

Salida: ruta única `tmp/b1-reg03/run-*/evidence.json`, status passed/failed,
cleanupOk y reg03Approved=false. Un éxito exige 1 POST inicial, 0 POST de
reconciliación, GET correlacionado, identidad/acumulado/saldo correctos y SALE e
inventario intactos; exit 1 ante inconsistencia o limpieza fallida. El runner cierra
sus recursos y elimina únicamente su carpeta Mongo temporal verificada. La evidencia
queda disponible para revisión; no compartir mongo.log sin inspección previa.
Una terminación forzada puede dejar su proceso/directorio: comprobar el PID propio
y ruta del ensayo antes de cualquier limpieza manual, sin tocar otros mongod.

No tiene modo externo y no consume pedidos existentes. El resultado es integración
local con MongoDB y proveedor simulado, nunca aprobación de REG-03 ni de staging.
Ficha, riesgos, niveles y siguiente autorización:
[GOAL-B1-02](B1-PAYMENT-STATUS.md#goal-b1-02--recuperación-financiera-reg-03).

Preparación de integración externa: consultar
[decisión vigente y procedimiento consolidado](B1-PAYMENT-STATUS.md#goal-b1-03--regresiones-locales-agrupadas).
El runner aprobado NO tiene modo externo. No basta cambiar baseUrl o inyectar un
token: hacen falta aislamiento de notificaciones, creación de checkout real con
cuenta de prueba y conservación de la identidad/DB ante resultados inciertos.
La comprobación actual del propietario se limita al panel (Credenciales y
Configuración de Webhooks por entorno), agrupada en la ficha. No cambiar URLs,
rotar secretos ni ejecutar comandos VPS para esta preparación.

Ensayos agrupados locales, reutilizando ese laboratorio:

```bash
npm run validate:b1:group
```

GOAL-B1-03 ejecuta nueve escenarios con bases nuevas por caso en un mongod propio,
instala el schema/índices existentes sólo allí y espera una única gracia natural
para los candidatos preparados. No restaura datos reales ni modifica estados a
mano. Salida: `tmp/b1-reg03/run-*/group-evidence.json`, resultados por caso y
regressionsApproved=[]; un fallo individual no aprueba ni oculta los demás.
Se puede repetir sólo un nombre cerrado, por ejemplo
`npm run validate:b1:group -- R08_INDEXES_RACE`; no acepta URI ni pedidos externos.
No ejecutar en staging para sustituir validación integrada: sólo HTTP loopback y
datos sintéticos. Lauril Ecommerce es la única aplicación permitida para futuras
pruebas externas; no crear aplicaciones ni usar Tecnoclean Ecommerce.

### Ciclos y checkpoint persistente

El comando normal sin argumentos crea o lee un único checkpoint con ID
`mercado-pago-reconciliation`. Al abrir ciclo fija `cycleCutoff = now - 5 minutos`
y cursor nulo. Las corridas intermedias conservan ese cutoff y continúan después
de `(cursorUpdatedAt, cursorId)`, sin offsets. Al no encontrar más candidatos,
un CAS cierra el ciclo dejando cutoff/cursor nulos. Termina esa ejecución: sólo
la siguiente abre otro ciclo con un nuevo cutoff. Si el límite de 100 coincide
exactamente con el final, una corrida posterior puede cerrar el ciclo con cero
visitas; nunca abre y recorre otro ciclo inmediatamente.

Después de cada candidato evaluado persiste su cursor con `updateMany` por ID y
versión esperada, incrementando la versión. Visitado no significa pago exitoso:
avanza también sobre unchanged, revisión, skips y errores individuales (404,
5xx, timeout/red). Los fallidos que sigan CREATED/PENDING se reintentan al volver
a pasar por ellos en un ciclo posterior. Se conserva la selección de intentos
sin recurso para mantener su visibilidad operativa: producen skip sin mutar el
PaymentAttempt y ya no pueden bloquear a los siguientes ciclos/candidatos.

401/403, 429, configuración inválida o fallo global DB detienen la ejecución.
Los avances previos persisten; el candidato cuyo procesamiento fue interrumpido
no se adelanta. Si el proceso cae después de confirmar un pago pero antes de
guardar progreso, la próxima corrida puede repetir lecturas: las guardas de pago
mantienen una única venta. No existe transacción distribuida entre MP y checkpoint.

Si pierde un CAS, relee el checkpoint vigente y termina con
`checkpointConflict: true`, sin sobrescribir el cursor ajeno ni reintentar en
loop. Ese solapamiento no es un error global; conserva exit 1 si hubo fallos
individuales. La versión nunca se reinicia al cerrar/abrir ciclos.

`cycleCutoff` indica el límite de la corrida/ciclo; `cycleCompleted` confirma que
esta corrida cerró el ciclo; `checkpointAdvanced` indica que consiguió guardar
al menos una transición del checkpoint (visita, apertura o cierre).
`checkpointVersion` muestra la versión guardada u observada tras conflicto;
`nextCursor` queda como diagnóstico, no debe copiarse manualmente. La opción
anterior `--after` se retiró para que ninguna invocación normal omita el checkpoint.

### Preparación futura de base de datos

Cambio de schema: colección `payment_reconciliation_checkpoints`, una fila por
identidad fija de job/proveedor, con cutoff, cursor, versión y timestamp operativo.
No modifica PaymentAttempt ni guarda PII/secretos. Su clave primaria es suficiente;
no requiere nuevos índices parciales. Se conserva el índice de intentos
`(status, updatedAt)`; no se agregó un índice compuesto sin evidencia de necesidad.
Verificar el plan de consulta y el costo del sort por id en staging con volumen
representativo antes de producción; no hay un índice adicional demostrado como
requisito de esta implementación.

En el despliegue futuro, un operador deberá regenerar Prisma Client con
`npx prisma generate` y aplicar `npm run db:push` en el entorno autorizado (incluye
la verificación idempotente de índices existentes). Validar primero en staging.
MongoDB no utiliza Prisma Migrate; no hay migración SQL ni seed nuevo. No crear
manualmente el checkpoint: la primera corrida lo inicializa con unicidad por ID
y resuelve creaciones concurrentes. En este trabajo sólo se ejecutó generate;
no se hizo db push ni cambios de datos en producción.

### Relación con la expiración

Conviene ejecutar **reconcile primero y expire después** cuando se coordinan
ambos jobs: reduce cancelaciones de pagos ya aprobados cuyo webhook se perdió.
No elimina la carrera ni garantiza procesar todo un backlog antes de expirar.
El timer de expiración existente corre cada cinco minutos: el nuevo timer aislado
no lo ordena ni lo bloquea. Una futura coordinación debe usar el mismo lock
`/run/lauril-expire-orders.lock` y secuenciar ambas corridas en un wrapper revisado,
manteniendo la frecuencia de expiración necesaria. No activar sólo un `After=`
esperando que ordene timers independientes. Este cambio no modifica expire-orders
ni instala esa coordinación. Si expire gana, aplica el auto-refund tardío existente;
revisar sus estados `CREATED/SUBMITTED/REQUIRES_REVIEW` como indica PAYMENTS.

### Unidades de referencia para instalación futura

Verificar ruta de Node y entorno antes de copiar estos ejemplos. El lock evita
solapamientos entre invocaciones que lo compartan; la integridad también se
mantiene cuando alguien ejecuta el comando directamente. `flock` evita overlap
normal en el VPS; el CAS del checkpoint protege progreso entre procesos incluso
si no comparten ese lock. No es un lock distribuido del proveedor.

```ini
# /etc/systemd/system/lauril-reconcile-payments.service
[Unit]
Description=Lauril - Reconciliar Mercado Pago
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=root
WorkingDirectory=/root/ecommerce-lauril
Environment="PATH=/root/.nvm/versions/node/v22.23.2/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
ExecStart=/usr/bin/flock -n -E 75 /run/lauril-reconcile-payments.lock /root/.nvm/versions/node/v22.23.2/bin/npm run db:reconcile-payments
SuccessExitStatus=75
TimeoutStartSec=45min
```

```ini
# /etc/systemd/system/lauril-reconcile-payments.timer
[Unit]
Description=Lauril - Reconciliación de pagos cada 10 minutos

[Timer]
OnBootSec=5min
OnUnitInactiveSec=10min
AccuracySec=30s
Unit=lauril-reconcile-payments.service

[Install]
WantedBy=timers.target
```

`OnUnitInactiveSec` deja diez minutos entre el final de una corrida y la siguiente.
El timeout contempla hasta 100 GET y sus eventuales auto-refunds secuenciales.
La instalación manual requería validar primero en staging aislado,
sincronizar el schema del checkpoint, revisar backlog y coordinación con
expire-orders, copiar ambas unidades,
validarlas con `systemd-analyze verify`, ejecutar `systemctl daemon-reload` y
recién entonces `systemctl enable --now lauril-reconcile-payments.timer`.
Comprobar `systemctl list-timers --all` y
`journalctl -u lauril-reconcile-payments.service`. Para desactivar:
`systemctl disable --now lauril-reconcile-payments.timer` (no interrumpe una
corrida ya iniciada). Comprobar el estado actual antes de intervenir.

## Backup de base de datos

Registro operativo informado para el cierre productivo del 2026-09-22:

- `npm run db:verify` ejecutado en producción: exitoso.
- Backup lógico creado con `mongodump` el 2026-09-22.
- Archivo: `/root/backups/lauril/lauril_ecommerce-20260922T110809Z.archive.gz`.
- SHA-256: `c4a214897b1734bc0a4979b61048255fb2f045ca4b88d59eb0eb73a792f2ae3f`.
- Permisos del archivo: `600`.
- Integridad con `gzip -t`: correcta.
- Validación con `mongorestore --dryRun`: correcta, 0 fallos.

El dry run no equivale a una restauración real. Antes de una intervención futura,
confirmar que el backup disponible sea suficientemente reciente y esté accesible.
No registrar credenciales ni cadenas de conexión en la documentación o evidencias.

### A1.1: respaldo manual desde Windows con Google Drive

Esta preparación local ejecuta `scripts/backup-mongodb.mjs` bajo demanda. Usa
`mongodump --archive --gzip`, SHA-256 y el remoto Rclone Crypt
`lauril_crypt:`, que cifra nombres y contenido antes de subir a Google Drive.
Requiere Node.js, Rclone, MongoDB Database Tools y `mongosh` en `PATH`,
además de `npm install`. No modifica el VPS ni crea tareas programadas.

Copiar `.env.backup.example` a `.env.backup.local` (ignorado por Git).
Completar `BACKUP_MONGODB_URI` con una cuenta de Atlas de lectura suficiente.
Para A1 el script acepta una URI `mongodb+srv://` cuyo host termina en
`.mongodb.net` y cuya base es `lauril_ecommerce`; una URI estándar con varios
hosts requiere revisión antes de ampliar esta validación.
La URI se transmite a las herramientas MongoDB por archivo temporal privado,
nunca por argumento. El archivo local y el registro se crean bajo
`%LOCALAPPDATA%\Lauril\backup-runs\run-*`. No incluir secretos ni datos
personales en registros compartidos.

Rclone usa las conexiones Windows ya configuradas `lauril_drive` y
`lauril_crypt`. Su `rclone.conf` permanece fuera del repositorio y cifrado.
Cada invocación de Rclone puede pedir la contraseña de configuración en la
consola. El script no lee, imprime ni guarda esa contraseña, las claves Crypt
o el salt; tampoco los pasa por argumentos o variables persistentes. Se limpian
`RCLONE_CONFIG_PASS` y `RCLONE_PASSWORD_COMMAND` heredados para forzar la
entrada interactiva. Custodiar el archivo de configuración y sus claves
fuera del repositorio: perderlos impide descifrar los respaldos.

Datos informados y verificados para preparar A1: proyecto `ecommerce-lauril`,
`Cluster-lauril`, M0 Free, MongoDB 8.0.37, replica set de tres nodos,
aproximadamente 7 MB y backups nativos inactivos. Database Tools 100.20.1 (mismo número para dump
y restore) fueron informadas como instaladas; confirmarlas en la consola
Windows que vaya a ejecutar el comando. El script rechaza servidores de
origen o destino distintos de la serie 8.0 en A1.

Este script hace un dump de la base `lauril_ecommerce`, por lo que **no usa
`--oplog`**: MongoDB no admite `--oplog` junto con `--db`, y Atlas Free
también lo restringe. Se requiere una ventana con escrituras detenidas
durante todo el dump. Detener y comprobar aplicaciones, webhooks y jobs que
escriben; esperar las operaciones en curso; configurar
`BACKUP_CONSISTENCY_MODE=writes_paused` solo cuando esto sea cierto. Los
inventarios antes y después detectan cambios de conteos, índices y relaciones,
pero no prueban una instantánea temporal si hubo escrituras compensadas. Si no
puede garantizarse la pausa, posponer el backup hasta definir otra estrategia.
Esta intervención sobre producción requiere autorización separada.

Preflight autorizado del primer respaldo (sin imprimir URI ni datos):

1. Confirmar en la consola operativa `mongodump --version` y
   `mongorestore --version`: ambos 100.20.1; y que la URI SRV de lectura
   corresponde a `Cluster-lauril` y `lauril_ecommerce`. Autorizar la IP
   Windows en Atlas solo cuando se programe la ventana.
2. En Atlas, proyecto `ecommerce-lauril` > **Security > Database & Network
   Access > Database Users > Add New Database User**, crear una identidad
   exclusiva de respaldo con contraseña fuerte, rol integrado **read** solo
   sobre `lauril_ecommerce` y acceso restringido a `Cluster-lauril`.
   `read` incluye `find`, `listCollections` y `listIndexes`; confirmar
   que permite también las agregaciones de verificación antes de la corrida.
   No otorgar `readWrite`, `atlasAdmin` ni `backup` global por defecto.
   Guardar la URI únicamente en `.env.backup.local` ignorado por Git.
3. Identificar y pausar **todas** las escrituras: checkout y administración
   web, webhook de Mercado Pago, job de expiración de pedidos, cualquier
   reconciliación activada posteriormente y otros procesos que usen la URI.
   Una página estática visible no demuestra que no haya webhooks o jobs.
   Acordar cómo se retienen o reintentan eventos recibidos durante la pausa
   y cómo se verifica el drenaje de operaciones en curso.
4. Solo con la pausa efectiva, completar la configuración local y autorizar
   el comando. Mantener las escrituras detenidas hasta que termine el dump
   y el inventario posterior. Si no se puede garantizar, no ejecutar este
   mecanismo como copia consistente.

Secuencia de mantenimiento **futura, sujeta a autorización**: anunciar la
ventana y acordar cómo se recuperarán pagos y webhooks recibidos durante ella;
no responder éxito a un webhook que no quedó persistido. Bloquear nuevos
checkouts, pagos y cambios administrativos; esperar las operaciones en curso.
Deshabilitar el timer `lauril-expire-orders.timer` y esperar que su servicio
esté inactivo. Comprobar si se instaló después el timer de reconciliación y
pausarlo de la misma manera. Detener o aislar `lauril-ecommerce` y cualquier
otro proceso con la URI de producción, incluidos lanzamientos manuales de
jobs. Verificar con el equipo operativo que no quedan escritores activos.
Ejecutar el backup únicamente entonces. Después del inventario posterior al
dump, reactivar aplicación y timers que estaban activos, comprobar health,
logs y reintentos de webhooks, y conciliar pagos pendientes según el runbook
de pagos. Si no hay forma confirmada de recuperar eventos externos de la
ventana, no iniciar la pausa ni declarar la copia consistente.

Desde PowerShell, en la raíz del checkout:

```powershell
npm run backup:manual
```

También puede abrirse `backup-manual.cmd` con doble clic; invoca el mismo
comando. Se solicita escribir `RESPALDAR LAURIL` antes de acceder a Atlas o
Google Drive. Repetirlo solo en una nueva ventana con escrituras detenidas.

El flujo comprueba dependencias y remoto Crypt, inventaría origen, crea el
archivo comprimido, calcula SHA-256, vuelve a inventariar y rechaza cambios
detectados. Sube con nombre UTC y UUID; comprueba que no exista y usa
`--ignore-existing`. Luego verifica tamaño remoto, descarga a un archivo
nuevo y compara tamaño y SHA-256. Google Drive no ofrece en este flujo una
creación condicional atómica: no ejecutar dos corridas con la misma clave ni
modificar manualmente el objeto durante la copia. No usa `sync`, `move`
ni borrado automático. El límite de archivo es 5 GiB.

La restauración de prueba es opcional. Sin `BACKUP_RESTORE_URI`, el resultado
es `integrity_verified` / `restore_pending`, que acredita almacenamiento
íntegro pero **no** recuperación comprobada. Para restaurar, usar una
instancia local aislada de `mongod.exe`, enlazada a
`127.0.0.1:27018` con directorio de datos exclusivo, sin túnel ni
aplicaciones productivas. El servicio MongoDB habitual de este Windows ya
ocupa `27017`; no detenerlo ni usar su directorio de datos para la prueba.
Configurar
`BACKUP_RESTORE_URI=mongodb://127.0.0.1:27018/lauril_restore_...` y
`BACKUP_RESTORE_ALLOWED_TARGET=127.0.0.1:27018`. El script exige URI,
puerto y prefijo permitidos, proceso local `mongod` dueño del listener,
topología standalone, versión 8.0 y base vacía. Rechaza cualquier listener
adicional o externo en `27018`, y compara tanto el PID dueño del puerto como
el `processId` anunciado por MongoDB antes y después de restaurar.
Antes de la restauración real solicita
`RESTAURAR EN LOCAL`; ejecuta `mongorestore --dryRun` y después restaura
sin `--drop`. Compara colecciones, conteos, índices y relaciones comerciales.
El resultado `restore_verified` / `complete` solo aparece al pasar todo.
La comprobación del proceso reduce el riesgo de un túnel accidental; el
operador también debe confirmar el aislamiento de esa instancia.

### Preparar MongoDB 8.0 aislado

El servidor local instalado es 7.0.9 y **no** es destino compatible para el
archivo de Atlas 8.0.37: MongoDB exige la misma versión mayor o FCV
compatible y advierte especialmente sobre metadata de archivos `--archive`
entre versiones. Descargar MongoDB Community **8.0 para Windows x64 en ZIP**
desde el centro oficial, preferentemente 8.0.37, verificar el paquete según
la guía de MongoDB y extraerlo en una carpeta nueva fuera del servidor 7.0,
del repositorio y de su `dbPath`. No usar MSI ni registrar otro servicio.
Comprobar el ejecutable extraído con `& $mongo8 --version`.

En una futura consola PowerShell autorizada, ajustar solo la primera ruta y
preparar un directorio exclusivo:

```powershell
$mongo8 = 'C:\ruta\MongoDB-8.0\bin\mongod.exe'
$base = Join-Path $env:LOCALAPPDATA 'Lauril\restore-sandbox'
$run = Join-Path $base ('run-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $run -Force | Out-Null
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$grant = '*' + $sid + ':(OI)(CI)F'
icacls.exe $run /inheritance:r /grant:r $grant
$dbpath = Join-Path $run 'db'
New-Item -ItemType Directory -Path $dbpath | Out-Null
& $mongo8 --version
& $mongo8 --dbpath $dbpath --bind_ip 127.0.0.1 --port 27018
```

Mantener esa consola abierta. No agregar `--bind_ip_all`, no abrir el puerto
en Windows Firewall y no permitir otros usuarios o aplicaciones locales en
la estación durante la prueba: sin autenticación, cualquier proceso local
podría leer el contenido restaurado. Comprobar con
`Get-NetTCPConnection -LocalPort 27018 -State Listen` que hay **solo**
`127.0.0.1:27018`; verificar el PID y el directorio de datos del proceso.
El script también comprueba el listener y rechaza 27017, Atlas, versiones
distintas de 8.0 y bases no vacías. El operador debe conservar la identidad
del directorio `$run` para su limpieza posterior.

### Ensayo con datos ficticios, después de preparar 8.0

Crear en esa instancia local colecciones ficticias `lauril_fixture.orders`
y `lauril_fixture.order_items`, un índice único de prueba y una referencia
válida de item a pedido. Con Database Tools 100.20.1, generar un
`--archive --gzip` local, ejecutar primero `mongorestore --dryRun` y luego
restaurar con `--nsFrom=lauril_fixture.*` y
`--nsTo=lauril_restore_fixture.*` a una base vacía, sin `--drop`.
Ejecutar `backup-check.mongosh.js` contra ambas bases con URI local ficticia,
comparar colecciones, conteos, índice, suma comercial y referencia de pedido.
Este ensayo valida herramientas y formato en 8.0; no sustituye la posterior
restauración de una copia real autorizada.

Ejemplo para ejecutar **solo después** de iniciar la instancia 8.0 anterior:

```powershell
$archive = Join-Path $run 'fixture.archive.gz'
mongosh 'mongodb://127.0.0.1:27018/lauril_fixture' --quiet --eval 'db.orders.createIndex({order_number:1},{unique:true}); db.orders.insertOne({_id:"fixture-order",order_number:NumberLong("1"),total_in_cents:NumberLong("1000")}); db.order_items.insertOne({_id:"fixture-item",order_id:"fixture-order",subtotal_in_cents:NumberLong("1000")})'
mongosh 'mongodb://127.0.0.1:27018/lauril_restore_fixture' --quiet --eval 'printjson(db.getCollectionNames())'
mongodump --uri='mongodb://127.0.0.1:27018/lauril_fixture' --db=lauril_fixture --archive=$archive --gzip
mongorestore --uri='mongodb://127.0.0.1:27018/' --archive=$archive --gzip '--nsFrom=lauril_fixture.*' '--nsTo=lauril_restore_fixture.*' --dryRun
mongorestore --uri='mongodb://127.0.0.1:27018/' --archive=$archive --gzip '--nsFrom=lauril_fixture.*' '--nsTo=lauril_restore_fixture.*'
$env:BACKUP_CHECK_URI = 'mongodb://127.0.0.1:27018/'
$env:BACKUP_CHECK_DB = 'lauril_restore_fixture'
mongosh --nodb --quiet --file scripts/backup-check.mongosh.js
Remove-Item Env:BACKUP_CHECK_URI,Env:BACKUP_CHECK_DB
```

La segunda línea debe mostrar una lista vacía; el inventario final debe
mostrar un pedido, un item, el índice único, suma de 1000 centavos y cero
relaciones huérfanas. Si cualquier paso falla, no declarar restauración
validada y conservar los archivos ficticios para revisar antes de limpiar.

Al terminar, cerrar `mongod` con Ctrl+C en **su** consola y confirmar que
`Get-NetTCPConnection -LocalPort 27018 -State Listen` ya no devuelve
listeners. Comprobar que `$run` sigue bajo `$base` y es la carpeta creada
para esta prueba antes de eliminarla:

```powershell
$resolvedBase = [IO.Path]::GetFullPath($base).TrimEnd('\')
$resolvedRun = [IO.Path]::GetFullPath($run)
if (-not $resolvedRun.StartsWith($resolvedBase + '\',
    [StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($resolvedRun) -notlike 'run-*') {
  throw 'Ruta de limpieza inesperada'
}
Remove-Item -LiteralPath $resolvedRun -Recurse -Force
```

No eliminar el `dbPath` del servidor 7.0. Borrar archivos en SSD no garantiza
borrado forense; usar un volumen cifrado para cualquier restauración con
datos reales y aplicar la política local de retención y eliminación.

Cada corrida que supera el preflight guarda `result.json` sin secretos.
`failed` indica fallo antes
de completar las comprobaciones; `restore_pending` indica copia íntegra;
`complete` indica restauración comprobada. Si el proceso falla después de
subir, revisar la clave y el registro: puede haber un objeto remoto aunque la
verificación esté incompleta. Los archivos locales se conservan ante fallos
para investigación y se retiran manualmente tras verificar. No hay retención
ni eliminación automática; llevar un historial manual de fecha, clave, SHA-256,
tamaño, estado y restauración, y revisar periódicamente el espacio de Drive.

Para listar o descargar de forma manual:

```powershell
npm run backup:list
npm run backup:download -- "lauril/mongodb/CLAVE.archive.gz" "C:\ruta\privada\backup.archive.gz" "SHA256_DEL_RESULT_JSON"
```

La descarga requiere una ruta absoluta fuera del repositorio y el SHA-256 de
`result.json` de la corrida original. Crea un archivo nuevo y compara hash
y tamaño; Google Drive/Rclone no guarda el hash original como metadata.

Al interrumpir normalmente la consola, el proceso registra el último estado
y retira los archivos temporales con URI. Un apagado o terminación forzada
puede impedir esta limpieza: antes de una nueva corrida, revisar
`%LOCALAPPDATA%\Lauril\backup-runs` localmente y retirar con cuidado
`mongo.yml` y `restore.yml` residuales. No compartir su contenido.

### Cierre A1: recuperación verificada del respaldo manual

El 17/11/2026 se completaron la generación, el almacenamiento cifrado en
Google Drive, la descarga y la comprobación de integridad del respaldo manual.
Se reutilizó esa descarga local de 44 343 bytes.

- Ubicación cifrada:
  `lauril_crypt:lauril/mongodb/2026-11-17T16-44-05-041Z-faa20dcb-1b66-4397-8287-818f0003e837.archive.gz`.
- SHA-256 de la copia restaurada:
  `d916b9ebcf50cdb4f80e355641a4c865adbfa6988d55cb68e3a00ec520154228`.
- El 01/12/2026 se ejecutó la restauración real en MongoDB Community 8.0.37
  portátil en Windows, con Database Tools 100.20.1. La instancia
  autenticada era standalone, con directorio exclusivo en C: protegido por
  BitLocker y un único listener en `127.0.0.1:27018`. Se comprobó que el
  destino estaba vacío y se verificaron el PID y el identificador de proceso
  de MongoDB. El dry run pasó. La restauración remapeó sólo
  `lauril_ecommerce.*` a la base local `lauril_restore_a1_20261201`,
  sin `--drop`, con 629 documentos restaurados y 0 fallidos.
- El inventario leído del archivo con `bsondump` coincidió con el de la base
  restaurada: **31 colecciones, 629 documentos y 110 índices**, incluidos
  el orden de las claves, la unicidad y los filtros parciales. Coincidieron
  los cinco agregados de control de pedidos, pagos e inventario. El
  verificador de A1 registró cero incidencias en los siete controles de
  referencias e inventario. Para usar el `mongosh` 2.2.6 disponible se
  convirtió el `ObjectId` de `hello.topologyVersion.processId` con
  `String()` en una copia temporal del verificador.
- Se detuvo el proceso temporal, se confirmó que el puerto 27018 quedó sin
  listener y se eliminó su directorio de datos. El respaldo original y la
  descarga se conservaron. El registro `restore-evidence.json` y los
  inventarios quedaron en la carpeta privada local del ensayo, bajo
  `%LOCALAPPDATA%\Lauril\restore-sandbox\`.

**A1 cerrado el 01/12/2026.** Se mantiene el respaldo manual bajo demanda.

### C1: respaldo manual de imágenes del catálogo

**C1 cerrado y aprobado por el titular el 01/12/2026**, sobre el candidato
`ba7ff6e` de `codex/b2-storefront`.

**Dependencias.** Se cotejó el lockfile con `6cfc5fe` y `7cb0576`. Conserva
Next.js y `eslint-config-next` 16.4.6, Zod 4.6.7, Sharp 0.35.5 y los ajustes
de `source-map-js` 1.2.2 y `brace-expansion` 1.1.21 y 2.1.7. Los parches
previos cubren, entre otros, el DoS de Server Actions aplicable al ecommerce.
La auditoría del 01/12/2026 (`npm audit --json --package-lock-only`) informó
17 entradas (1 crítica, 5 altas y 11 moderadas), incluidas alertas propagadas
a dependientes. La evaluación de los usos documentados no identificó un
bloqueante de lanzamiento en el árbol npm. Los paquetes y el lockfile
quedaron intactos.

- En ejecución, ExcelJS procesa importaciones XLSX y genera la plantilla del
  catálogo en administración. La alerta residual de `uuid` 8.3.2 requiere
  v3, v5 o v6 con búfer externo. ExcelJS usa v4. La rama de
  `brace-expansion` de ExcelJS conserva el parche ya aprobado.
  [Aviso de uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq).
- En desarrollo, la crítica de `cross-spawn` 7.0.6 llega por ESLint y requiere
  ejecutar archivos por lotes en Windows con argumentos no confiables.
  Los avisos de Vite/Vitest corresponden a servidores o funciones de desarrollo
  y pruebas. Los de `minimatch` y `brace-expansion` 5.x llegan por el lint y
  dependen del procesamiento de patrones. `source-map-js` es transitiva de
  PostCSS en compilación y ya no figura en la auditoría del candidato.
  [Aviso de cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).
- En instalación y operación, Prisma CLI usa `@prisma/config` y Effect 3.21.0.
  El aviso alto de Effect requiere entrada no confiable en
  `Schema.TemplateLiteral`. Los jobs productivos documentados usan npm y
  `tsx` para cargar los scripts con el cliente generado de Prisma, con
  wrappers de Node en staging. `tsx` y su compilador son dependencias de
  operación de esos jobs aunque figuren en el árbol de desarrollo. La
  auditoría no señaló `tsx`, y la ruta vulnerable de Effect no se identificó
  en los jobs.
  [Aviso de Effect](https://github.com/advisories/GHSA-7589-6fvf-x4pw).

En mantenimiento, priorizar actualizaciones puntuales y compatibles de
`cross-spawn` cuando se use lint en Windows y de las ramas afectadas de
Vite/Vitest y ESLint. Revisar Prisma y ExcelJS cuando exista una vía compatible
y evitar degradarlos para reducir el conteo de `npm audit`. Antes de
producción, confirmar el binario efectivo de Node en PM2 y systemd y evaluar
el salto del 22.23.2 documentado a 22.23.5 o a un parche posterior de la serie
22. La operativa documentada usa Next.js en loopback detrás de Nginx y jobs
sin servidor público. Los avisos de Node sobre TLS/HTTP/2 y descompresión
Brotli requieren exposición a esas rutas o datos, que no se identificó en
los flujos documentados.
[Avisos de octubre](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases) ·
[Avisos de noviembre](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases/).

**Respaldo comprobado.** El 20/11/2026 se almacenó el archivo de 55 imágenes
en Google Drive mediante Rclone Crypt
(`lauril_crypt:lauril/catalogo/catalog-20261120-195426.tar.gz`).
La descarga `verificacion.tar.gz` y el original local tienen 82 388 840 bytes
y el mismo SHA-256, `47A719D722BF3AE31768F9F1E4DCF71E3115F23A9DC813D9E041DF4C3B9048B5`.
La extracción local registrada como satisfactoria contiene los 55 archivos.
El 01/12/2026 el titular comparó esa extracción con
`/var/lib/lauril/uploads/catalog/` en el VPS. Los 55 archivos vigentes
coincidieron por ruta relativa y SHA-256. Se registraron 0 archivos nuevos,
0 modificados y 0 eliminados. Cobertura al corte: **100%**. Se conserva
ese respaldo y el esquema manual bajo demanda.

El backup A1 de MongoDB no contiene `/var/lib/lauril/uploads/catalog/`.
Ejecutar este procedimiento desde Windows, con `ssh`, `scp`, `tar` y Rclone
disponibles. Usar la conexión Rclone Crypt `lauril_crypt:` ya configurada;
su archivo de configuración y clave permanecen fuera del repositorio.

1. En un momento sin edición de imágenes, crear una carpeta local privada fuera
   del repositorio. Sustituir `USUARIO@VPS` por el acceso SSH habitual. Descargar
   el directorio completo, incluidos los nombres de archivo:

   ```powershell
   $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
   $run = Join-Path $env:LOCALAPPDATA "Lauril\catalog-backups\$stamp"
   New-Item -ItemType Directory -Path $run -Force | Out-Null
   scp -r 'USUARIO@VPS:/var/lib/lauril/uploads/catalog' $run
   ```

2. Confirmar que `scp` terminó sin error y que `$run\catalog` contiene los
   archivos esperados. Crear y comprobar el archivo local:

   ```powershell
   tar -C $run -czf "$run\catalog.tar.gz" catalog
   tar -tzf "$run\catalog.tar.gz" | Measure-Object -Line
   Get-FileHash "$run\catalog.tar.gz" -Algorithm SHA256
   ```

   El listado debe recorrer el archivo completo y terminar sin error. Guardar
   fecha, tamaño, cantidad de entradas y SHA-256 en un registro privado.
   Si `scp` o `tar` falla, descartar esa copia y repetir; no subirla como backup.

3. Subir el archivo a Google Drive cifrado y descargarlo a otra ruta para
   comparar el SHA-256 con el original:

   ```powershell
   rclone copyto "$run\catalog.tar.gz" "lauril_crypt:lauril/catalogo/catalog-$stamp.tar.gz"
   rclone copyto "lauril_crypt:lauril/catalogo/catalog-$stamp.tar.gz" "$run\verificacion.tar.gz"
   Get-FileHash "$run\verificacion.tar.gz" -Algorithm SHA256
   ```

   Conservar el respaldo en Drive y el registro SHA-256 fuera del VPS. Se puede
   retirar la descarga de verificación y la copia intermedia local después de
   comprobar que coinciden los hashes; conservarlos temporalmente si se va a
   ensayar la recuperación.

4. Para recuperar, descargar el archivo de Drive con `rclone copyto`, comprobar
   su SHA-256 contra el registro y listar su contenido con `tar -tzf`. Extraer
   primero en una carpeta local vacía con `tar -C CARPETA -xzf ARCHIVO` y revisar
   imágenes de muestra. En un incidente, evaluar los archivos actuales y hacer
   una copia de ellos antes de copiar el directorio recuperado al VPS mediante
   `scp -r CARPETA/catalog USUARIO@VPS:/var/lib/lauril/uploads/`. Comprobar
   propietario y permisos según el usuario de la aplicación y verificar la
   visualización de varias imágenes en la tienda. La copia al VPS no se ejecuta
   como parte de la verificación periódica.

Este procedimiento se ejecuta manualmente bajo demanda.

**Un rollback de código no implica restaurar la base de datos.** Una restauración
de MongoDB es una operación de incidente separada: requiere evaluar los datos
posteriores al backup, la compatibilidad y el impacto antes de autorizarla.
No se ejecuta automáticamente como parte de los procedimientos siguientes.

## Preparación del lanzamiento con acceso controlado

Propuesta para que el propietario revise y autorice por separado. La preparación
técnica puede avanzar con los datos fiscales pendientes. La apertura al público
requiere identidad, CUIT, domicilio fiscal, encuadre y comprobante confirmados,
960/D y logo oficiales, textos aprobados y suplente de arrepentimientos designado.

1. Revisar y confirmar el diff de textos. El candidato local parte de
   `eff8c7b`. Al corte, el `main` remoto consultado por lectura estaba en
   `493feaf`, ancestro del candidato, y la referencia remota de B2 en
   `3c5023f`. Conservar los commits y evidencias. Tras autorización posterior,
   publicar el candidato por la vía habitual, validar CI y fijar el SHA
   exacto del release y el SHA efectivo de rollback. Si se mueve `main`,
   volver a cotejar el ancestro antes de integrar.
2. Registrar la resolución de la alerta de Secret Scanning del commit
   `e4497a53` como usada en pruebas, según la evidencia de esta sección.
   Confirmar, como parte del preflight normal, el destino y la conectividad
   de la aplicación y los jobs con la configuración autorizada. Conservar
   los valores de conexión fuera de registros compartidos.
3. Confirmar las rutas y versiones efectivas de Node de PM2 y de ambos jobs
   systemd, junto con la configuración de arranque. El runbook previo registra
   22.23.2. Si sigue en uso, proponer un parche de seguridad de la misma serie,
   al menos 22.23.5, validando en el entorno autorizado el arranque de Next.js,
   Prisma y `tsx` y la ruta de reversión. Evaluar la versión disponible en la
   ventana. El alcance documentado usa Next.js detrás de Nginx y jobs sin
   servidor público. Los avisos de HTTP/2, TLS y Brotli dependen del uso efectivo.
   [Publicación de seguridad de Node.js](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases/).
4. Acordar el control de acceso de la ventana productiva antes de tocar el
   release. Restringir el sitio y las acciones de compradores al personal
   autorizado usando el perímetro existente. Mientras falten las condiciones
   comerciales, conservar el acceso restringido y evitar pedidos, pagos y
   reembolsos de prueba. La excepción para el webhook firmado se define aparte
   para los pagos preexistentes. La bandera `MERCADO_PAGO_ENABLED` también
   gobierna ese webhook. Evitar cambiarla como sustituto del perímetro y
   acordar cómo se preservarán los eventos si hubiera una pausa.
5. Verificar por lectura los pedidos invitados vigentes y acordar su tratamiento.
   Confirmar el respaldo restaurable, su vigencia para la ventana y el destino
   productivo. Con autorización del propietario, aplicar el esquema e índices
   aditivos y sincronizar los permisos de arrepentimiento según la guía
   comercial. Verificar destino, webhook, timers, lock y checkpoint productivos.
   Preparar los métodos de entrega y cuentas operativas desde administración.
6. Desplegar sólo en la ventana autorizada y bajo control de acceso. Validar
   únicamente el release, health, jobs y los valores efectivos de entrega y
   permisos. Revisar checkout sin crear pedidos ni iniciar pagos. Si falla
   una guarda, conservar el acceso restringido y usar el rollback de código
   documentado, conservando el esquema aditivo y los registros existentes.
7. Con el release controlado y las decisiones profesionales aprobadas, cargar
   nombre, CUIT, domicilio y URLs HTTPS del 960/D en `/admin/configuracion`.
   El guardado actualiza las páginas y el pie de la tienda. El encuadre y
   tipo de comprobante quedan en el circuito fiscal de ARCA. El panel carece de
   un editor de textos legales, por lo que un cambio posterior de redacción
   requiere editar y publicar. El propietario autoriza la apertura por separado.

Referencias: [guía comercial](B1-COMERCIAL-LEGAL.md), [condiciones operativas
de B1](B1-PAYMENT-STATUS.md#condiciones-antes-de-autorizar-producción) y
[despliegue y rollback](#despliegue-productivo-restringido).

### Secret Scanning de MongoDB — propuesta de cierre

La alerta del commit `e4497a53`, línea 50 de
`tests/b1-scoped-reconciliation.test.ts`, corresponde a un fixture. La URI
se construye bajo `NODE_ENV=test` y se pasa a `validateScopedEnvironment`
para comprobar las guardas previas a la conexión. El mismo caso altera el
host de ejemplo y la base para comprobar que el validador los rechaza.
El host pertenece al espacio de nombres que acepta el validador, contiene
un marcador de ejemplo y su consulta DNS SRV devolvió NXDOMAIN el 01/12/2026.
El caso usa el fixture de pagos simulado y no autentica con esa URI.

El cotejo del literal y sus componentes de autenticación encontró una única
referencia versionada, en ese test, tanto en el candidato como en
`origin/codex/b2-storefront` al corte. `origin/main` no la contiene.
La revisión de los archivos de entorno locales disponibles en cuatro
worktrees no encontró coincidencias de la pareja, el usuario ni el host.
La aplicación, los jobs, los runners de staging y el respaldo obtienen sus
conexiones de variables operativas independientes. No se inspeccionaron
los valores efectivos de sistemas remotos.

No se obtuvo evidencia de revocación o rotación en Atlas y el análisis
atribuye la alerta a una credencial ficticia usada en el test. Se propone
cerrar esa alerta concreta como **Used in tests**. La alerta de GitHub
no se modificó. No se probó autenticación ni se registraron valores de
conexión, nombres de usuario o secretos.

## Despliegue productivo restringido

Lauril CLI reutiliza los releases separados, Nginx, PM2, los timers, el relay
de solo lectura y el entorno privado instalado. El propietario ejecuta la CLI
en la sesión root que administra PM2. Se conservan el perímetro comercial, el
confinamiento financiero y el almacenamiento compartido de imágenes.

Instalación inicial desde un checkout dedicado, usando el SHA aprobado de main:

```bash
git clone --no-checkout --single-branch --branch main https://github.com/EmJoHig/ecommerce-lauril.git /root/lauril-deploy-tools &&
  git -C /root/lauril-deploy-tools switch --detach SHA_APROBADO &&
  bash /root/lauril-deploy-tools/scripts/install-lauril.sh SHA_APROBADO
```

Para actualizar, obtener main, seleccionar el nuevo SHA aprobado y volver a
ejecutar el instalador de ese SHA:

```bash
git -C /root/lauril-deploy-tools fetch origin main &&
  git -C /root/lauril-deploy-tools switch --detach NUEVO_SHA_APROBADO &&
  bash /root/lauril-deploy-tools/scripts/install-lauril.sh NUEVO_SHA_APROBADO
```

El instalador extrae únicamente los artefactos versionados a
`/root/lauril-cli/versions/<SHA>` y activa la copia mediante un enlace estable
en `/usr/local/bin/lauril`. La CLI queda disponible si cambia el release del
ecommerce o el checkout de herramientas. El instalador toma el bloqueo de
despliegue y se detiene si hay una ventana pendiente.

```bash
lauril status
lauril doctor
lauril logs
lauril deploy
lauril deploy --no-ddl
lauril habilitar-pagos
lauril resume
lauril rollback
```

`status` informa el release, health, timers y ventana pendiente. `doctor`
comprueba herramientas, runtime, confinamiento y esquema activo por lectura.
`logs` muestra las últimas señales operativas filtradas de Lauril. Los detalles
completos quedan en los archivos privados del VPS.

El propietario ejecuta lauril deploy desde el VPS. La CLI toma el HEAD de
main cuando su CI de push terminó con éxito, compila de forma aislada y
detecta cambios de esquema. Solo aplica migraciones versionadas. Un esquema
desconocido se detiene antes de la pausa. La publicación conserva el acceso
restringido y reactiva el webhook y los timers existentes.
Con `--no-ddl`, cualquier diferencia de índices detiene el despliegue antes de
aplicar DDL. También se detiene ante diferencias cuando las versiones operativas
de esquema de origen y destino son iguales. El plan informa la discrepancia para
su revisión; no ejecuta `db:push`.

Para habilitar pagos, actualizar primero la CLI al SHA aprobado, ejecutar
`lauril doctor` y `lauril deploy --no-ddl`, y luego `lauril habilitar-pagos`.
La última orden conserva Basic Auth, pausa el webhook y los escritores, comprueba
los casos locales abiertos y pide al propietario cotejar el panel de Mercado Pago,
incluidos intentos anteriores aún cobrables y notificaciones pendientes, antes de
autorizar la operación financiera. Si hay casos locales abiertos, se detiene; no
reembolsar ni reenviar casos pendientes sin su autorización correspondiente.
La orden cambia los tres consumidores juntos y restaura el control de solo lectura
si falla. Antes de reabrir, comprueba ambos jobs con una ejecución bloqueada que
no realiza operaciones de negocio. Si queda una ventana pendiente, mantener la pausa y ejecutar `lauril
rollback` para recuperar el control anterior. Tras la transición, `lauril doctor`
verifica el modo financiero; el siguiente deploy conserva ese modo. La respuesta
401 sin firma y sin desafío Basic comprueba la ruta del webhook, no la autenticidad
de una notificación ni la validez del token. Las pruebas reales y la apertura de
la tienda requieren las decisiones posteriores del propietario.

Mientras exista la ventana pendiente, el webhook responde 503 para que Mercado
Pago reintente y la aplicación bloquea sus solicitudes al proveedor. Al cerrar la
ventana se libera la guarda; el webhook vuelve a rechazar con 401 las solicitudes
sin firma.

Si el VPS se reinicia durante la ventana, los consumidores financieros normales
no arrancan mientras exista la ventana pendiente. La recuperación exige revisar el
control y el estado del nuevo arranque antes de reanudar; la CLI no lo supone válido.

Cuando hay DDL, conservar /root/lauril-releases/ddl.env como root:600 con
MONGODB_URI de una identidad separada y limitada a la misma base. Revisar
el diagnóstico de la fase y de la identidad si Atlas rechaza una operación.
Un 8000 sin detalle exige comprobar el evento correspondiente en Atlas.

Crear el índice de promociones es aditivo. El reemplazo del índice único
de carrito retira una restricción y requiere configurar una vez
/root/lauril-releases/backup.env como root:600, con BACKUP_MONGODB_URI de
una identidad dedicada de lectura para la misma base y RCLONE_CONFIG_PASS
para el remoto cifrado lauril_crypt del usuario root. El VPS necesita
mongodump y rclone además de mongosh. La CLI respalda con los escritores
pausados, comprueba origen e integridad y recién entonces crea y verifica
el nuevo índice antes de retirar el anterior. Windows queda fuera del despliegue.

Si falla la activación, se recupera automáticamente el release anterior
cuando el esquema sigue siendo compatible y no hace falta revertir DDL.
Para una activación con publicación pendiente usar lauril resume. Si se
requiere revertir DDL, revisar lauril logs y usar lauril rollback. La CLI
verifica la compatibilidad antes de tocar índices. Cotejar por lectura las entregas del webhook
durante el corte. El combo debe seguir sin publicar hasta su aprobación
comercial.

Una ventana pendiente impide un nuevo deploy. Si el release ya quedó activo y
falta publicar o cerrar, ejecutar `lauril resume`. Comprueba el proceso y los
jobs confinados, las plantillas de Nginx y las rutas, sin repetir build, DDL ni
rollback. Usar `lauril resume --window RUTA --release SHA` para limitar la operación a una ventana y un release concretos bajo el mismo bloqueo. El HTTPS directo usa `--resolve` para conservar el nombre y SNI.
La comparación con la ruta pública y, ante un 503 no atribuido, la correlación
con el log de acceso permiten distinguir Nginx del borde cuando hay evidencia.
Los diagnósticos se ven con `lauril logs`. Los reintentos quedan acotados a un
503 que coincide con la pausa observada. Sin 401 del webhook y el perímetro
comercial restringido en ambas rutas, se conserva la ventana y se intenta volver
a pausa.

El instalador sigue bloqueado durante una ventana pendiente. Si la copia
instalada no reconoce `resume`, usar un checkout privado del SHA aprobado que
sí lo incluye y ejecutar `bash /root/lauril-deploy-tools/scripts/lauril resume`
desde ese checkout. La copia instalada permanece intacta hasta cerrar la ventana.

`lauril rollback` usa el build
anterior registrado y solicita confirmación. Si necesita revertir el índice,
acredita A1 durante la pausa, verifica el índice anterior antes de retirar el
nuevo y conserva promociones. Si ya hay un combo o líneas incompatibles con el
código anterior, se detiene y conserva los datos. Si el VPS reinició durante una
ventana pendiente, mantener la pausa y verificar el drenaje antes de recuperar.
Retirar la identidad temporal después de cerrar la ventana y decidir si se
necesita una recuperación.

## Registro operativo y cierre productivo

F15D registra las validaciones controladas en [ROADMAP.md](ROADMAP.md), incluidas
dos ejecuciones automáticas consecutivas del scheduler de producción.

Cierre productivo completado el 2026-09-22 según los resultados operativos
validados. Además del `db:verify` productivo, el backup lógico y el punto de
rollback remoto ya registrados, se ejecutaron y validaron el deploy final y el
smoke posterior:

- Commit desplegado en producción: `34d6cb779627fe45dd977c38860cbfe93366627c`.
- CI de `main` para ese commit: `success`.
- `npm ci`, `npm run typecheck` y `npm run build`: correctos.
- `next-env.d.ts` fue el único archivo tracked modificado por el build y se
  restauró explícitamente. Working tree tracked limpio después del build.
- `npm run db:verify`: correcto. No se ejecutó `npm run db:push` porque no hubo
  cambios de schema ni índices.
- PM2: `lauril-ecommerce` reiniciado correctamente, en estado `online`.
- Health local `/api/health`: OK.
- Health público `https://tecnoclean.shop/api/health`: OK.
- `https://tecnoclean.shop/`: HTTP 200.
- `https://tecnoclean.shop/productos`: HTTP 200.
- Sin errores nuevos en el log de PM2 durante el smoke.
- `lauril-expire-orders.timer`: activo, con próxima ejecución programada
  correctamente.
- Al momento del cierre productivo previo a esta actualización documental,
  `main` y `dev` se encontraban sincronizadas en
  `34d6cb779627fe45dd977c38860cbfe93366627c`.

F15 quedó completada el 2026-09-22. La comprobación final de Mercado Pago confirmó
que la habilitación comercial ya estaba activa en producción:

- `MERCADO_PAGO_ENABLED=true` desde `.env`, sin override de PM2.
- `MERCADO_PAGO_ACCESS_TOKEN` configurado y aceptado por
  `https://api.mercadopago.com/users/me` con HTTP 200.
- `MERCADO_PAGO_WEBHOOK_SECRET` configurado; webhook sin firma válida: HTTP 401.
- Modo productivo del panel configurado exactamente con
  `https://tecnoclean.shop/api/payments/mercado-pago/webhook` y evento
  `Order (Mercado Pago)` seleccionado.
- `https://tecnoclean.shop/api/health`: OK; PM2 `lauril-ecommerce`: online.

La integración real de pago/webhook ya había sido validada previamente de forma
controlada en producción. La verificación final no requirió cambios en variables
de entorno, código, base de datos, PM2 ni configuración de Mercado Pago.

Al registrar evidencias, conservar únicamente resultados operativos necesarios;
no copiar emails de clientes, tokens, secretos, IDs internos de MongoDB o Mercado
Pago ni otros datos sensibles. Revisar y redactar los logs antes de compartirlos.


## B2 — cierre operativo en staging

El 01/12/2026 el titular aprobó definitivamente B2 tras revisar en desktop y
móvil el catálogo de staging con productos e imágenes reales y la experiencia
de compra. [Alcance y validaciones de B2](ROADMAP.md#cierre-operativo-b2-en-staging--01122026).

- Release efectivo `b2-3c5023f`, HEAD
  `3c5023fb7bad0434d22a68d1c8812363df33ad46`. La salida aportada por el titular
  verificó PM2 `lauril-staging-b1` online, el directorio y HEAD efectivos,
  health local y Nginx con Basic Auth.
- Durante el cambio se pausaron los timers de staging. El instalador recreó
  únicamente la entrada PM2 de staging con su configuración vigente y
  conservó el almacenamiento local de imágenes. Tras verificar el release,
  reanudó `lauril-staging-b1-expire-orders.timer` y
  `lauril-staging-b1-reconcile-payments.timer`. Ambos quedaron activos y
  habilitados, con próxima ejecución programada.
- El release previo `b1-55159a5` (`55159a5c38b9cf52b9084b5579410a09cb7b3334`)
  queda disponible como rollback de B2. El cierre documental de B1
  (`cd9da06`) y su [evidencia](evidence/b1-staging-closure-20261201.json)
  se conservan íntegros.

Registro privado aportado por el titular para el despliegue:
`/root/ecommerce-lauril-staging/deployment-records/b2-deploy-EECu5IkT`.
Las comprobaciones locales de B2 se realizaron con cero pedidos y cero
intentos de pago. El cierre documental reutiliza la salida de despliegue y la
aprobación del titular.

## REG-08 — conciliador permanente de staging (B1)

### Estado vigente al cierre del 01/12/2026

Instalación y operación permanente aprobadas por el titular: timer
lauril-staging-b1-reconcile-payments.timer enabled/active, service independiente
con lock /run/lauril-staging-b1-reconcile-payments.lock y resolución dinámica del
release. PM2 lauril-staging-b1 ejecuta b1-55159a5; el expirador permanente
lauril-staging-b1-expire-orders.timer continúa activo e inalterado. Producción
no fue modificada. Se conserva b1-e4497a5 para rollback.

Dos ejecuciones automáticas externas verificadas el 01/12/2026: 19:30:33–19:30:36
UTC y 19:40:37–19:40:40 UTC, intervalo fin→inicio 601,200662 s. Checkpoint 36→46,
ambos ciclos completos y sin conflicto. Cada ciclo: 8 candidatos, 3 skip sin recurso,
4 GET 404 y 1 revisión; 5 GET y 0 POST financieros, sin devoluciones ni claves nuevas.
Las comparaciones de datos confirmaron sólo cambios esperados. El estado failed
con exit 1 del oneshot corresponde a partial por los casos conocidos; se comprobó
que NO interrumpe la recurrencia. No confundirlo con un fallo operativo nuevo ni
ocultarlo mediante reset-failed. Contención del lock: exit 75 y readquisición
comprobados; una omisión por lock no equivale a conciliación ejecutada.

Evidencia privada existente:
/root/ecommerce-lauril-staging/deployment-records/b1-reg08-live-SqMx6uq1/:
result.json, baseline.json, run-1.json, run-2.json, journal.json, lock.json y
accepted-exceptions.json. El resultado fue aportado por el propietario y aprobado;
no se repitieron las ejecuciones para este cierre documental.
[Resumen sanitizado](evidence/b1-staging-closure-20261201.json).

Responsable del seguimiento diario: titular técnico, conservando el rol operativo
aceptado de Persona B. Revisar continuidad de ciclos, intervalo, checkpoint,
incidentes en administración y registros sanitizados; registrar hora UTC, decisión
y próxima revisión en el registro privado. #10021 conserva REQUIRES_REVIEW sin ID
externo asociado; no asignarlo ni confirmarlo por importe. #10011/#10012/#10013/
#10015 conservan 404; #10001/#10002/#10003 se omiten sin crear recursos. #10033 tiene
cerrada su devolución financiera por cotejo externo suficiente; la causa del 422
histórico sigue sin demostrarse. Revisar también intentos REQUIRES_REVIEW sin
solicitud abierta, porque la guarda los retira del selector automático.

Ante error nuevo, alcance discordante, POST financiero desde conciliación o cambio
de datos inesperado, deshabilitar exclusivamente el timer de staging, detener su
servicio si está en curso y preservar evidencia para el titular técnico. No borrar
checkpoint, cambiar claves, forzar estados ni reenviar operaciones financieras.
El verificador temporal ya terminó; el seguimiento posterior corresponde al
procedimiento diario existente, no a una automatización nueva de vigilancia.

La [matriz definitiva y condiciones para producción](B1-PAYMENT-STATUS.md#cierre-operativo-definitivo-en-staging)
son la referencia vigente. Las instrucciones de preparación y activación que siguen
son antecedentes históricos: no ordenan reinstalar, desplegar o repetir pruebas.
PM2 7.0.4 conserva pm_cwd en startOrRestart de procesos existentes; el cambio de
release se resolvió recreando sólo la entrada de staging con configuración
preservada. No repetir aquel método fallido ni interpretar un curl del rollback
como error demostrado del candidato.

### Preparación histórica del 30/11/2026


Preparación local autorizada el 30/11/2026. Complementa el diseño aceptado;
no se instaló, activó ni ejecutó. Las restricciones históricas de preparación
quedan sustituidas únicamente por esta autorización local. Se conservan las
comprobaciones aprobadas de índices, selector y rendimiento, sin repetirlas.

Archivos revisables en el repositorio:

- scripts/ops/b1-staging/reconcile-payments.mjs
- scripts/ops/b1-staging/lauril-staging-b1-reconcile-payments.service
- scripts/ops/b1-staging/lauril-staging-b1-reconcile-payments.timer

El lanzador reutiliza las guardas del expirador documentado: proceso PM2 exacto
lauril-staging-b1 online, directorio real bajo /root/ecommerce-lauril-staging/releases/,
cwd efectivo coincidente y segunda lectura de PID/release antes de ejecutar.
Resuelve cada release dinámicamente, sin SHA fijo ni symlink current. Reutiliza
privadamente su configuración existente y dotenv sin expansión; exige base exacta
lauril_ecommerce_staging, HTTPS staging.tecnoclean.shop, flag de pagos true y token
presente. No puede certificar que el token sea de Prueba: el propietario debe
confirmar su procedencia antes de autorizar activación. No crear credenciales.

Ejecuta sólo el comando existente db:reconcile-payments y valida su definición.
Mantiene límites de 100 candidatos/páginas de 25, gracia de cinco minutos,
checkpoint/CAS e invariantes actuales. Realiza GET al proveedor y escrituras
locales; no envía el POST inicial de una devolución pendiente. No resuelve el
422 unprocessable_content ni demuestra su causa. Todo el conjunto seleccionable
puede resultar afectado: no es una herramienta de recuperación por pedido.

La unidad independiente usa flock --verbose -n -E 75 sobre
/run/lauril-staging-b1-reconcile-payments.lock; 75 significa omisión por lock
ocupado, no ejecución exitosa. Todas las invocaciones operativas deben pasar por
ese mismo lock. systemd no solapa la misma unidad; el CAS sigue defendiendo la
aplicación frente a invocaciones que omitan flock. El timer espera cinco minutos
desde su activación y luego diez minutos desde la finalización de cada ejecución
(OnUnitInactiveSec), precisión 30 s. No hay Restart automático. Timeout del hijo:
210 s; servicio: 240 s, KillMode=control-group. Un corte puede dejar trabajo
parcial: conservar evidencia y evaluar antes de otro envío.

El lanzador captura stdout/stderr y publica sólo campos escalares permitidos de
trazas HTTP, resultados por intento y resumen/checkpoint; no publica cuerpos,
URLs, headers, entorno ni errores crudos. Conserva providerCode sanitizado y
huellas. Fallo, revisión, conflicto de checkpoint, timeout o resumen ausente
producen exit 1. Los logs no sustituyen una alarma: Persona B controla diariamente
el estado y escala al responsable técnico según REG-10. No confundir el timer
de expiración ya instalado con este conciliador aún no instalado.

### Condiciones previas a una futura instalación

El propietario debe autorizar separadamente release/código y alcance después de
leer candidatos/checkpoint sin ejecutarlos. #10021 y #10033 están autorizados exclusivamente para seguimiento GET/CAS.
Antes de activar, conservar sus pedidos, intentos, devoluciones, claves hasheadas,
inventarios y movimientos en un paquete privado; enumerar todos los candidatos
(sin confundir el límite de 100 por ejecución con el alcance total). Leer también
el checkpoint y distinguir el ciclo en curso del siguiente. Informar candidatos
inesperados o inconsistencias antes de activar. No crear devoluciones, claves ni
POST desde conciliación, ni editar estados manualmente. Confirmar
la procedencia de Prueba del token, rutas reales de Node/PM2 y ausencia de otra
unidad/cron equivalente. No repetir índices/explain ya aprobados sin un cambio
que invalide su evidencia.

Validaciones previas sin ejecutar el job, desde el futuro release de staging:

~~~sh
node --check scripts/ops/b1-staging/reconcile-payments.mjs
systemd-analyze verify scripts/ops/b1-staging/lauril-staging-b1-reconcile-payments.service scripts/ops/b1-staging/lauril-staging-b1-reconcile-payments.timer
~~~

La comprobación systemd debe hacerse en Linux con las rutas aprobadas disponibles;
no se considera cubierta por node --check en Windows. Las guardas reales de
PM2/proc/dotenv y la exclusión mediante flock permanecen pendientes de ese entorno.

Sólo tras autorización, el propietario copiará sin sobrescribir archivos previos
no revisados: lanzador a /root/ecommerce-lauril-staging/reconcile-payments.mjs
(root:root 0700), las dos unidades a /etc/systemd/system/ (root:root 0644).
Tras verify y revisión, daemon-reload y enable --now del timer exacto de staging;
no iniciar manualmente el servicio para simular la primera ejecución.
Conservar systemctl cat/show/list-timers y journalctl de la unidad de staging,
primera activación programada, inicio/fin, adquisición/omisión de lock y resumen.
Una omisión 75 no acredita conciliación ni exclusión concurrente por sí sola.
Comprobar resultados locales/externos consistentes y ausencia de POST del job;
los saldos/estados no se aprueban sólo porque el proceso termina con exit 0.

Detener ante entorno/release/alcance discordante, fallo, revisión o duplicado.
Reversión operativa autorizable: disable --now del timer exacto de staging
(no cancela una ejecución ya activa), preservar logs y esperar su fin; no editar
MongoDB, revertir confirmaciones financieras ni eliminar checkpoint. Producción,
su servicio/timer/lock y su configuración quedan fuera de todo este paquete.


## B1 — validación acotada sin activar el conciliador global

Runner local implementado: scripts/validate-b1-scoped-reconciliation.ts.
Procedimiento vigente, manifest y agrupación en B1-EXTERNAL-VALIDATION.md,
sección «Runner acotado implementado». No hay instalación/activación autorizada.
Usa lógica real y selector restringido al fixture antes de paginar, GET-only,
checkpoint por invocación en memoria y guardas transaccionales de identidad.
No crea refunds ni toca inventario/SALE; #10021/#10033 quedan bloqueados por
manifest y por número real releído dentro de cada transacción.

Para ensayo programado futuro usar unidad/timer TRANSITORIOS del runner acotado,
manifest y output nuevos, lock exclusivo de fixture. El servicio permanente
preparado continúa llamando al job GLOBAL y NO debe activarse bajo la exclusión
vigente. No reemplazar silenciosamente su ExecStart con una invocación distinta.
Una corrida del runner no acredita recurrencia ni operación global; conservar
pendientes esos criterios de REG-08. Tras refund terminal no reprogramar intentos
sobre el mismo fixture. Sólo el propietario puede administrar el VPS, después de
la autorización específica, conservando evidencia y sin tocar producción.


### B1 — publicación y activación controlada de la guarda REG-08

Procedimiento preparado localmente el 30/11/2026; NO ejecutado. Requiere nueva
autorización expresa de push, despliegue e instalación/activación. No hay cambio
de esquema, índices, dependencias, variables ni credenciales. No ejecutar db:push,
seed, fixtures, pagos, reembolsos o pruebas ya aprobadas.

1. En el worktree b1-integration, registrar git rev-parse HEAD como EXPECTED_HEAD
   aprobado, publicar exclusivamente HEAD:refs/heads/codex/b1-integration y
   comprobar con git ls-remote --heads origin refs/heads/codex/b1-integration que
   coincida exactamente. No merge a main/dev. CI valida la matriz completa;
   no repetirla localmente.
2. En el VPS, el propietario reutiliza el bloque de releases que desplegó
   e4497a538142176012d322fdbea790ef195e708b: sustituir únicamente el SHA destino y
   el nombre del nuevo release b1-<SHA corto>. Mantener la misma configuración
   privada de staging, env -i HOME/PATH/NODE_ENV npm start -- --port 3002, PM2
   lauril-staging-b1 y rollback automático. Conservar b1-e4497a5 y b1-8fde510;
   no borrar releases ni restaurar base de datos. Build sólo del nuevo release,
   sin tests ni operaciones de base de datos. Exigir HEAD efectivo, PM2 online,
   health check, Nginx con Basic Auth y timer de expiración activo e inalterado.
   No tocar configuración Nginx/PM2 productiva ni habilitar conciliación en el deploy.
3. Antes de instalar/activar, una captura privada agrupada y de solo lectura:
   pedidos #10021/#10033, todos sus intentos y refunds (claves sólo SHA-256),
   inventarios/versions y movimientos ORDER/SALE; checkpoint global sin crearlo;
   enumeración completa del selector real paginada, incluyendo el ciclo en curso
   y los candidatos de próximos ciclos. El límite de 100 no es el alcance total.
   Comparar importes/referencias, correlaciones y estados mediante GET únicamente.
   Contrastar la configuración efectiva del proceso env -i y dotenv con la que
   resolverá el lanzador; no confiar sólo en metadatos heredados de PM2. Confirmar
   credenciales de Prueba, las guardas de host/base, ausencia de otro cron/unidad
   equivalente, y que las rutas de conciliación sólo llegan a GET y actualizaciones
   transaccionales CAS. Revisar todos los candidatos: si hay inconsistencias o
   candidatos inesperados, informar y detener antes de activar. No modificar estados
   para limpiar la lista. Copiar el registro REG-06 del estado B1 al registro privado,
   con responsable, revisión diaria y próxima fecha concreta; no perder su seguimiento.
4. Con alcance revisado, instalar los TRES archivos existentes del candidato, sin
   sobrescribir archivos o drop-ins discordantes. El siguiente bloque es únicamente
   para después de autorizar y completar los pasos anteriores. EXPECTED_HEAD debe
   ser el SHA completo aprobado, exportado por el propietario. Ejecutar como root
   en el VPS, nunca desde producción. No ejecutar el lanzador para probar sintaxis.

~~~bash
set +x
set -Eeuo pipefail
umask 077
export PATH=/root/.nvm/versions/node/v22.23.2/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PM2_HOME=/root/.pm2
unset NODE_OPTIONS NODE_DEBUG
: "${EXPECTED_HEAD:?Exportar el SHA completo aprobado}"
[[ $EUID == 0 && "$EXPECTED_HEAD" =~ ^[a-f0-9]{40}$ ]]
BASE=/root/ecommerce-lauril-staging
UNIT=lauril-staging-b1-reconcile-payments
[[ $(realpath -e "$BASE") == "$BASE" ]]
exec 9>"$BASE/.b1-deploy.lock"
flock -n 9
[[ -r /root/.pm2/pm2.pid ]]
kill -0 "$(cat /root/.pm2/pm2.pid)"
RELEASE=$(pm2 jlist | node -e '
let s="";process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{
const a=JSON.parse(s).filter(p=>p.name==="lauril-staging-b1");
if(a.length!==1||a[0].pm2_env.status!=="online")process.exit(1);
const fs=require("fs"),r=fs.realpathSync(a[0].pm2_env.pm_cwd);
if(!r.startsWith("/root/ecommerce-lauril-staging/releases/")||fs.realpathSync("/proc/"+a[0].pid+"/cwd")!==r)process.exit(1);
process.stdout.write(r);});')
[[ $(git -C "$RELEASE" rev-parse HEAD) == "$EXPECTED_HEAD" ]]
git -C "$RELEASE" diff --quiet HEAD --
for suffix in service timer; do
  state=$(systemctl is-active "$UNIT.$suffix" 2>/dev/null || true)
  enabled=$(systemctl is-enabled "$UNIT.$suffix" 2>/dev/null || true)
  [[ "$state" == inactive && ( "$enabled" == disabled || "$enabled" == not-found ) ]]
  for root in /etc/systemd/system /run/systemd/system /usr/lib/systemd/system; do
    [[ ! -e "$root/$UNIT.$suffix.d" && ! -L "$root/$UNIT.$suffix.d" ]]
    if [[ -e "$root/$UNIT.$suffix" || -L "$root/$UNIT.$suffix" ]]; then
      [[ ! -L "$root/$UNIT.$suffix" ]]
      cmp -s "$RELEASE/scripts/ops/b1-staging/$UNIT.$suffix" "$root/$UNIT.$suffix"
    fi
  done
done
SRC="$RELEASE/scripts/ops/b1-staging/reconcile-payments.mjs"
DST="$BASE/reconcile-payments.mjs"
[[ ! -L "$DST" ]]
if [[ -e "$DST" ]]; then cmp -s "$SRC" "$DST"; fi
node --check "$SRC"
install -o root -g root -m 700 "$SRC" "$DST"
for suffix in service timer; do
  install -o root -g root -m 644 "$RELEASE/scripts/ops/b1-staging/$UNIT.$suffix" "/etc/systemd/system/$UNIT.$suffix"
done
systemd-analyze verify "/etc/systemd/system/$UNIT.service" "/etc/systemd/system/$UNIT.timer"
systemctl daemon-reload
systemctl cat "$UNIT.service" "$UNIT.timer"
systemctl show "$UNIT.service" -p DropInPaths -p ExecStart -p Environment -p WorkingDirectory
systemctl show "$UNIT.timer" -p DropInPaths -p TimersMonotonic
[[ -z $(systemctl show "$UNIT.service" --value -p DropInPaths) ]]
[[ -z $(systemctl show "$UNIT.timer" --value -p DropInPaths) ]]
# Alcance y definiciones ya revisados en los pasos previos.
systemctl enable --now "$UNIT.timer"
systemctl list-timers --all "$UNIT.timer"
~~~

5. La primera ejecución DEBE provenir del timer (OnActiveSec=5min), no de un
   start manual del servicio. Conservar en el paquete privado el journal de esta
   unidad, su InvocationID, ExecMainStartTimestamp, ExecMainExitTimestamp, Result,
   ExecMainStatus y estado del timer. Comprobar GET como único método financiero
   registrado, resumen/checkpoint y efectos locales respaldados; no confundir
   exit 75 (lock ocupado) con una ejecución. Reutilizar la evidencia anterior del
   mecanismo flock, pero comprobar la ruta independiente del permanente.
6. Comprobar una SEGUNDA InvocationID/inicio reales, al menos diez minutos después
   del fin anterior (OnUnitInactiveSec=10min, AccuracySec=30s). No basta que el timer
   esté enabled ni que anuncie un próximo disparo. Capturar ambas ejecuciones con:

~~~sh
systemctl show lauril-staging-b1-reconcile-payments.service -p InvocationID -p ExecMainStartTimestamp -p ExecMainExitTimestamp -p ExecMainStatus -p Result
systemctl show lauril-staging-b1-reconcile-payments.timer -p ActiveState -p LastTriggerUSec -p NextElapseUSecMonotonic -p TimersMonotonic
journalctl -u lauril-staging-b1-reconcile-payments.service --since '20 minutes ago' --no-pager -o short-iso
~~~

   Una ejecución con casos conocidos REQUIRES_REVIEW produce partial/exit 1:
   registrar y atender esos casos, sin declarar fallo de recurrencia ni éxito
   financiero por ese solo código. Un error nuevo, configuración discordante,
   discrepancia o candidato inesperado exige disable --now del timer exacto,
   preservar logs y esperar el fin de cualquier ejecución ya activa. No reiniciar
   a ciegas ni reintentar POST. La revisión diaria debe consultar también intentos
   REQUIRES_REVIEW sin devolución abierta: siguen siendo incidentes persistentes
   aunque no reaparezcan en el selector.
7. Sólo tras ambas ejecuciones y revisión de efectos declarar REG-08 operativa;
   actualizar el cierre B1 con evidencia del VPS. Conservar REG-05 y la aceptación
   limitada de REG-03/04/07/10; REG-06 sigue como excepción abierta, sin convertir
   el HTTP 422 o el estado de revisión en aprobación externa. Si falla el candidato,
   retirar primero el timer de conciliación antes de volver a un release anterior
   que no tenga la guarda; nunca restaurar la base de datos para deshacer finanzas.
