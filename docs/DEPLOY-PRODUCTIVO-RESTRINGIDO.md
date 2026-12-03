# Ventana de producción restringida

Los bloques de este documento registran el corte histórico. Para nuevos releases usar el [comando reutilizable de operación](OPERATIONS.md#despliegue-productivo-restringido).

Actualizado el 2 de diciembre de 2026. Release `e96929b84753880d737810330fa8b3e999ac1981`. Rollback `8caf0036732b8f698447f3b9086d159e07c24c9a`. Base `lauril_ecommerce`, clúster `Cluster-lauril`. Se conservan la aprobación de `lauril_prod_runtime_v2`, el cierre de A1–C2, el ensayo local de esquema y el rollback. Los comandos del VPS los ejecuta el propietario en la sesión root que administra PM2. A1 se ejecuta en Windows. Cada bloque que escriba requiere su autorización correspondiente.

## Cierre técnico del 2 de diciembre de 2026

El propietario aprobó el despliegue productivo restringido. El corte comenzó a las 15:54:02 ART y el último control registró `closed` a las 16:44 ART. Los seis conteos finales quedaron en cero (`pendingOrders`, `activeGuests`, `expiringOrders`, `activeAttempts`, `openRefunds` y `openEvents`). La migración aditiva y la sincronización de permisos terminaron. La aplicación y ambos jobs quedaron en `lauril_prod_runtime_v2` con `readWrite` en `lauril_ecommerce`. Se conservaron ambas entradas de arranque de PM2 para Lauril, en el dump principal y alternativo, y la otra aplicación quedó intacta en cada uno. El expirador y el conciliador acreditaron sus ciclos bajo confinamiento. El conciliador usa la ruta canónica de su script.

| Componente | Estado y ubicación efectiva |
| --- | --- |
| Release activo | `e96929b84753880d737810330fa8b3e999ac1981` en `/var/lib/lauril-build-e96929b/release`, ruta canónica `/var/lib/private/lauril-build-e96929b/release`. |
| Runtime de los tres consumidores | Node 22.23.5 en `/var/lib/lauril-node-v22.23.5/bin/node`. App `lauril-ecommerce` bajo `pm2-root.service`, con listener `127.0.0.1:3001`. Jobs y timers `lauril-expire-orders` y `lauril-reconcile-payments`, con drop-ins `90-lauril-release.conf`. |
| Configuración privada | `RUN=/root/lauril-releases/prep-e96929b84753880d737810330fa8b3e999ac1981`. La app, los jobs y el rollback usan `$RUN/runtime.env`. Persistencia de PM2 en `/root/.pm2/dump.pm2` y `dump.pm2.bak`. |
| Nginx y almacenamiento | `/etc/nginx/sites-available/lauril-ecommerce` mantiene el acceso comercial restringido. Nginx sirve `/uploads/` desde `/var/lib/lauril/uploads`, el mismo directorio persistente que usa la app. Se conservó el almacenamiento local compartido entre releases. |
| Webhook y egreso | Webhook firmado `https://tecnoclean.shop/api/payments/mercado-pago/webhook` disponible y ambos timers restablecidos. `lauril-mp-read-relay.service` en `127.0.0.1:43101` permite solo GET de órdenes. La app y los jobs tienen bloqueo de salida directa IPv4/IPv6 según el scope aprobado. |
| Respaldo vigente al cierre | A1 anterior a la migración, actualizado y verificado para `lauril_ecommerce` en la ventana. `$RUN/a1-ticket.json` y `$RUN/a1-window-result.json` identifican el origen, la ventana, el objeto cifrado y su hash. El campo `result` del comprobante privado es la referencia para el estado concreto de restauración. Las imágenes se conservan por separado mediante C1. |
| Código de rollback | `8caf0036732b8f698447f3b9086d159e07c24c9a` en `/root/ecommerce-lauril`, con su build y dependencias. Se verificó el arranque con Node 22.23.5, v2 y el esquema aditivo. |

### Cierre de seguridad y credenciales de Atlas

**VPS.** El propietario confirmó el estado `closed`. La aplicación, ambos dumps de PM2, el expirador y el conciliador quedaron conformes con `lauril_prod_runtime_v2`. La autenticación de Atlas fue correcta. Hubo cero referencias a la identidad anterior en procesos, dumps, unidades y cron. De la revisión de procesos, 41 lecturas fueron correctas y 81 entradas correspondieron a hilos del kernel. No quedaron procesos terminados, inaccesibles o sin clasificar. El saneamiento confirmó que `$OLD/.env` y `$RUN/previous.env` quedaron sin `MONGODB_URI` y que `$RUN/runtime.env` conserva v2.

**Atlas.** El propietario informó el siguiente estado del listado de usuarios del proyecto.

| Usuario | Estado o alcance observado |
| --- | --- |
| `lauril_backup_ro` | `read@lauril_ecommerce` |
| `lauril_prod_runtime_v2` | `readWrite@lauril_ecommerce` |
| `lauril_staging` | `readWrite@lauril_ecommerce_staging` |
| Cuenta productiva anterior | Ausente del listado |
| `lauril_prod_maintenance` | Ausente del listado |

El listado acredita la ausencia de ambas cuentas. La fecha de revocación de la cuenta anterior y el evento de baja o expiración de la cuenta temporal quedan sin consignar porque no se aportó evidencia del Activity Feed. El inventario disponible no identificó consumidores externos de la cuenta anterior. A1 conserva su cuenta de lectura y el workflow versionado de CI usa MongoDB local.

El rollback sigue usando `$RUN/runtime.env` con v2. El saneamiento acreditado abarca los dos archivos indicados. Conservar cifradas y bajo acceso restringido las copias históricas sujetas a retención. Si se requiere usar operativamente otro archivo histórico, sanearlo primero y registrar un nuevo manifiesto y hash. Conservar A1, C1 y los artefactos de rollback.

### Rollback operativo con v2

Con autorización separada y el control activo, usar el lanzador de la ventana: `rollback` solicita `AUTORIZO ROLLBACK DE CODIGO`, aplica pausa y drenaje, comprueba el release previo con v2, recrea los tres consumidores bajo confinamiento y persiste la entrada de Lauril. Desde `rollback-paused`, usar `publish` y luego `finish` con los controles del procedimiento. Conservar el esquema aditivo y los eventos. Mantener disponibles el checkout y el build previos, Node 22.23.5, el entorno v2, Nginx y los artefactos de confinamiento. Las copias viejas se consultan como referencia; reponer su configuración completa reactivaría definiciones obsoletas.

Si cambió el boot-id desde el corte, el lanzador de esta ventana bloquea `rollback` y `recover-cut` no acepta el estado `closed`. Para un rollback posterior a un reinicio, preparar una ventana nueva con evidencia vigente de egreso, pausa y drenaje acreditados para ese arranque, y un punto de recuperación actualizado conforme al procedimiento. Conservar la guarda y la evidencia del boot-id original.

### Retirada futura del control financiero y apertura comercial

1. Obtener autorizaciones distintas para **recuperar la capacidad de mutación financiera** y **abrir el acceso comercial**. Mantener la restricción de Nginx durante la primera intervención. Cotejar por lectura pedidos, intentos, reembolsos, eventos y el panel de Mercado Pago hasta resolver el backlog, incluidas acreditaciones tardías y reintentos pendientes. El webhook de ambos SHA y el conciliador del SHA anterior pueden provocar reembolsos en condiciones tardías sin el relay. El propietario debe aprobar expresamente el manejo de esos casos antes de devolverles capacidad de mutación.
2. En una ventana autorizada, pausar webhook y tráfico, detener ambos timers y drenar la app y los jobs. Preservar las definiciones restringidas efectivas de Nginx, las dos entradas persistidas de Lauril en PM2 y los dos drop-ins. Preparar una transición conjunta de los tres consumidores que quite el preload y scope temporales, conserve Node explícito y v2, y mantenga la otra aplicación de PM2. Verificar definiciones efectivas y persistidas antes de permitir tráfico, retirar el relay al confirmar que ningún consumidor depende de él, y recuperar webhook y timers bajo la barrera comercial. Validar con lecturas, señales operativas y destinos sintéticos; una prueba financiera real requiere autorización propia. Si falla la transición, volver a poner el relay y las tres definiciones confinadas antes de reanudar el webhook o los escritores.
3. Cerrar los pendientes de apertura y obtener la segunda autorización. Aplicar el vhost de apertura revisado, quitando la barrera comercial únicamente de las rutas que deban ser públicas. Preservar TLS, controles del webhook y la autorización de administración. Validar catálogo, imágenes, checkout y canales de atención, y observar errores, eventos y timers. Ante un fallo, restaurar el vhost restringido. Si se requiere rollback de código después de retirar el control, restablecer primero el confinamiento del release anterior y del webhook.

### Pendientes antes de habilitar ventas

| Área | Pendiente para la apertura |
| --- | --- |
| Técnica | Ejecutar, solo con las dos autorizaciones correspondientes, la retirada controlada del relay y el confinamiento temporal, y después la apertura de las rutas comerciales en Nginx. Aplicar los controles y el procedimiento de reversión de la sección anterior. El despliegue restringido, el saneamiento y la verificación de v2 quedan cerrados. |
| Fiscal | Confirmar con el responsable contable condición fiscal, CUIT y datos del emisor, punto de venta y modalidad de facturación, impuestos y jurisdicciones aplicables. Definir el circuito de comprobantes y notas de crédito y su vínculo con el pedido y el cobro. [Facturación de ARCA](https://www.arca.gob.ar/facturacion/) |
| Legal | Aprobar datos del vendedor, términos de venta, privacidad, condiciones de entrega, cambios, devoluciones y canales de reclamo. Validar que el botón de arrepentimiento sea visible desde el primer acceso y esté disponible sin registro. [Disposición 954/2025](https://www.argentina.gob.ar/normativa/nacional/norma-417152/texto) |
| Operativa | Aprobar precios, stock, cobertura y plazos de entrega. Asignar responsables de despacho, soporte, reclamos, arrepentimientos y devoluciones, y de atender alertas de webhook, conciliación, timers e incidentes. Confirmar responsables y calendario de respaldos de base e imágenes. |

### Preparación aprobada por el propietario

- Bloque 1 completado para `e96929b84753880d737810330fa8b3e999ac1981`. El checksum oficial del archivo de Node 22.23.5 y el build fueron verificados. El registro de ejecución quedó en el VPS.
- Bloque 2 completado en el mismo VPS. `app`, `expire`, `reconcile`, `rollback`, `arranque-en-frio` y `outage` conformes. Sin errores ni avisos para el corte. Conservar el relay, el lanzador, la lista y sus comprobantes bajo el mismo estado privado.
- Usar la secuencia agrupada siguiente. Los bloques históricos más abajo documentan las decisiones y las pruebas. Las fases agrupadas reemplazan su ejecución manual.

### Ventana definitiva. Secuencia de ejecución

El propietario opera el VPS. El lanzador [lauril-window.sh](lauril-window.sh) se transfiere junto con `indexes-runbook-baseline.json` al directorio privado ya preparado. Antes de crear la identidad temporal, acordar el inicio de la ventana. En Atlas elegir **6 horas** si cubren el corte, A1 y el margen de recuperación. Si la ventana prevista supera ese horizonte, acordar una vigencia de **1 día**. Usar únicamente los privilegios de la tabla de la sección 2.

1. `bash "$RUN/lauril-window.sh" prepare` comprueba por lectura ambas identidades efectivas. Verifica `readWrite` exclusivo de v2 en `lauril_ecommerce` y el conjunto exacto de la identidad temporal. La URI v2 solo se publica en el archivo privado tras pasar autenticación, alcance y lectura. Si falla, usar **REINTENTAR URI V2** para corregirla sin eco. También coteja los índices y prepara Nginx y Basic Auth en privado. Compara el alias del vhost con el directorio que usaba el checkout anterior y fija la misma ruta absoluta en el entorno privado nuevo. Los builds, el almacenamiento y el `.env` productivo quedan intactos. Esta fase puede terminar con producción activa.
2. `bash "$RUN/lauril-window.sh" cut` pide **AUTORIZO CORTE**. Antes del drenaje deja una barrera duradera: retira solo Lauril de ambos dumps de PM2 e instala una condición de pausa en ambos servicios systemd. Después aplica la pausa, detiene los timers y solo Lauril en PM2, y comprueba puerto y locks. Cruzar los pedidos, reservas, pagos y entregas vigentes mediante el informe privado y panel o GET. Confirmar **PAGOS Y ESCRITORES REVISADOS** solo con los escritores drenados y los casos controlados. El lanzador emite un ticket para [A1 ligado a la ventana](#a1-ligado-a-la-ventana).
3. `bash "$RUN/lauril-window.sh" apply && bash "$RUN/lauril-window.sh" activate` valida A1 de esta ventana y compara de nuevo los índices con la base quieta. **AUTORIZO ESCRITURAS ATLAS** se solicita justo antes de los comandos de escritura. Comprueba el delta aditivo, activa el relay, prueba el arranque privado de `8caf003` con v2 y activa `e96929b`. Los jobs comparten la misma configuración privada. El lanzador verifica su `ExecStart` real y espera un ciclo con éxito de cada uno, bajo confinamiento y con los timers todavía pausados. Verifica PID, Node y scope de la aplicación y actualiza de forma atómica únicamente la entrada Lauril en ambos dumps. Compara las demás entradas con cada dump previo. No requiere reiniciar el daemon ni el VPS.
4. `bash "$RUN/lauril-window.sh" publish` restablece el webhook con el relay activo, valida 401 sin firma y el perímetro incluidas las imágenes, y rearma los timers. Desde un navegador, comprobar el acceso autorizado con `lauril-operator`, catálogo, imágenes existentes y checkout sin confirmar una compra. Cotejar las entregas desde `cut-started` con el estado persistido y el panel. `bash "$RUN/lauril-window.sh" finish` bloquea el cierre mientras haya pedidos pendientes de pago, intentos abiertos o en revisión, reembolsos abiertos o eventos recibidos/fallidos sin resolución persistida. La confirmación del panel también exige que no queden entregas del corte sin cotejar.
5. Si falla una guarda después del corte, `bash "$RUN/lauril-window.sh" rollback` pide confirmación y vuelve a `8caf003` bajo v2 y el mismo control financiero, conservando los cambios aditivos que se hayan aplicado. Si pasa, `publish` restablece el acceso restringido y los timers en el release anterior. En caso de DDL parcial, revisar el inventario y el log de esa fase antes de decidir. No reejecutar cambios de esquema en automático. El control financiero permanece activo después del cierre y solo puede retirarse con otra autorización.

### Reinicio inesperado y consultas de casos

Durante la pausa, ninguna entrada de Lauril queda en el dump principal o alternativo y la condición systemd bloquea sus servicios aunque un timer intente dispararlos. La otra aplicación de PM2 conserva cada una de sus definiciones. Evitar guardar globalmente la lista de PM2 durante la ventana. El lanzamiento vuelve a incluir Lauril en ambos dumps solo con la nueva definición confinada. La barrera de jobs se levanta después de comprobar esa persistencia y sus dos definiciones nuevas.

Si cambia el `boot-id` o se interrumpe el armado del corte, mantener la pausa y ejecutar `bash "$RUN/lauril-window.sh" recover-cut`, con **AUTORIZO RECUPERAR PAUSA**. La fase restablece y verifica barreras, vuelve a drenar y registra el boot actual. Si aún no comenzaron las escrituras, emite otro ticket y requiere un A1 nuevo. Si la escritura quedó incierta, conserva `recovery-partial` y bloquea `apply`. Si ya estaba registrada como aplicada, exige que el delta de índices y los permisos sigan conformes antes de permitir `activate`. Si el daemon PM2 reinicia en el mismo boot, la barrera en disco sigue vigente. Si no hay daemon accesible o permanece un listener huérfano, detenerse y resolver solo Lauril antes de retomar.

```bash
bash "$RUN/lauril-window.sh" cases
less "$RUN/payment-cases.json"
bash "$RUN/lauril-window.sh" provider-read
```

El informe contiene números de pedido, IDs de los intentos y eventos, recurso de Mercado Pago, estados y vencimientos. Se guarda en modo privado, sin datos de compradores. `provider-read` pide de forma oculta un recurso del informe, hace exclusivamente `GET /v1/orders/{id}` sin redirecciones y escribe el resultado reducido en `provider-*.json`. Cotejar localmente por número de pedido, ID de recurso y evento. Conservar los pendientes a la vista hasta que sus estados se resuelvan. Si persiste un caso que requiere intervención financiera, mantener el cierre bloqueado y tratarlo bajo otra autorización.

### A1 ligado a la ventana

Usar este bloque de PowerShell en la sesión de transferencia con `$Vps` y `$Run` definidos. Descarga el ticket que emitió el VPS tras drenar. Valida el host SRV y la base antes de lanzar el A1 aprobado con esa misma URI como entrada efectiva. Carga únicamente la evidencia con el nonce de la pausa, el origen y el resultado de esa corrida. `apply` coteja además el boot, horario de corte, clave, integridad, tamaño y hash de archivo.

```powershell
Set-Location 'D:\PROYECTOS\ecommerce-lauril'
$Proof = Join-Path $env:LOCALAPPDATA ('Lauril\window-proof-' + [guid]::NewGuid())
New-Item -Path $Proof -ItemType Directory | Out-Null
$Ticket = Join-Path $Proof 'a1-ticket.json'
scp "${Vps}:$Run/a1-ticket.json" $Ticket
if ($LASTEXITCODE -ne 0) { throw 'No se descargó el ticket A1.' }
$Program = @'
const fs = require('node:fs'), path = require('node:path');
const {createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');
try {
  const ticket = JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  const parse = require(path.resolve('node_modules/dotenv')).parse;
  const file = parse(fs.readFileSync('.env.backup.local'));
  const raw = (process.env.BACKUP_MONGODB_URI ?? file.BACKUP_MONGODB_URI)?.trim();
  const uri = new URL(raw), db = 'lauril_ecommerce';
  const hash = createHash('sha256').update(uri.hostname.toLowerCase()+'/'+db).digest('hex');
  if (uri.protocol!=='mongodb+srv:' || uri.pathname!=='/'+db || hash!==ticket.sourceSha256 ||
      ticket.database!==db || !ticket.nonce) throw Error();
  const root = path.join(process.env.LOCALAPPDATA,'Lauril','backup-runs');
  const list = () => fs.existsSync(root) ? fs.readdirSync(root,{withFileTypes:true})
    .filter(x=>x.isDirectory() && x.name.startsWith('run-')).map(x=>x.name) : [];
  const before = new Set(list());
  const child = spawnSync(process.execPath,[path.resolve('scripts/backup-mongodb.mjs'),'manual'],{
    stdio:'inherit', env:{...process.env,BACKUP_MONGODB_URI:raw,BACKUP_CONSISTENCY_MODE:'writes_paused',BACKUP_RESTORE_URI:''}
  });
  if (child.status!==0) throw Error();
  const runs = list().filter(x=>!before.has(x));
  if (runs.length!==1) throw Error();
  const result = JSON.parse(fs.readFileSync(path.join(root,runs[0],'result.json'),'utf8'));
  if (!result.sourceStable || result.stage!=='integrity_verified' || result.result!=='restore_pending' ||
      !(Date.parse(result.startedAt)>=Date.parse(ticket.drainedAt))) throw Error();
  fs.writeFileSync(process.argv[3],JSON.stringify({nonce:ticket.nonce,sourceSha256:hash,database:db,result})+'\n',
    {mode:0o600,flag:'wx'});
} catch {
  console.error('A1 no coincide con el ticket o no produjo un resultado verificable.');
  process.exitCode = 1;
}
'@
$Wrapper = Join-Path $Proof 'a1-window.cjs'
$Result = Join-Path $Proof 'a1-window-result.json'
[IO.File]::WriteAllText($Wrapper, $Program)
node $Wrapper $Ticket $Result
if ($LASTEXITCODE -ne 0) { throw 'A1 quedó sin acreditar. Mantener la pausa.' }
scp $Result "${Vps}:$Run/a1-window-result.json"
if ($LASTEXITCODE -ne 0) { throw 'Falló la transferencia de A1.' }
```

### Evidencia del VPS recibida

- El vhost `/etc/nginx/sites-available/lauril-ecommerce` recibe HTTPS para `tecnoclean.shop`: `location /` por `127.0.0.1:3001`, `/uploads/` por alias y servidor HTTP separado en 80. El inventario no reportó Basic Auth ni un `location` exacto para el webhook. La protección de la tienda y de las imágenes debe incluirse en la configuración nueva antes de abrir el acceso restringido.
- `pm2-root.service` usa `resurrect`. Los dos dumps tienen dos entradas y la de Lauril conserva `/root/ecommerce-lauril`, Node y npm 22.23.2, en modo fork. Identificados mecanismo y artefactos de arranque. Habilitación de la unidad y equivalencia de la otra entrada siguen siendo guardas concretas del bloque de preparación y persistencia. La salida no vincula individualmente los PID al intérprete efectivo de la aplicación ni a servicios escritores externos.
- Los timers `lauril-expire-orders.timer` y `lauril-reconcile-payments.timer` estaban activos y habilitados. Los servicios estaban inactivos al muestreo, como corresponde entre ejecuciones. Ambos ejecutan como root desde el checkout anterior, con `flock`, locks separados y npm desde Node 22.23.2. Las unidades no declaran archivos de entorno. Los dos scripts cargan `dotenv/config` y Next también puede cargar el entorno local. El hallazgo de la identidad anterior en `/root/ecommerce-lauril/.env` es consistente con la fuente compartida de los tres consumidores. El muestreo de `/proc` no detectó la URI, lo cual no descarta una carga posterior al arranque.
- La coincidencia del usuario anterior se limita al `.env` en el material recibido. No hay evidencia de exposición pública. Las referencias de staging corresponden a sus propias unidades y quedan fuera del cambio. La ausencia de coincidencias en el inventario no acredita que consumidores externos, inactivos o con credenciales bajo demanda hayan dejado de usarlo.

## 1. Preparación previa

- `origin/main` apuntaba al SHA aprobado al preparar este procedimiento y el CI de ese SHA terminó en `success`. [Commit aprobado](https://github.com/EmJoHig/ecommerce-lauril/commit/e96929b84753880d737810330fa8b3e999ac1981) · [CI del SHA aprobado](https://github.com/EmJoHig/ecommerce-lauril/actions/runs/46762777138)
- En Nginx, identificar el vhost efectivo de `tecnoclean.shop`, sus aliases y todos los caminos a Next, incluidos `/uploads/`, rutas de API, Server Actions y el puerto de loopback. Preparar dos copias privadas del vhost, **pausa** y **restringido**, con la misma protección comercial y el mismo upstream. Reutilizar el Basic Auth del perímetro autorizado o su control equivalente. Cubrir todos los `location` y aliases aplicables, incluidos overrides de `auth_basic`, `satisfy`, IP allowlists, caché, redirecciones y páginas de error. Para la pausa, el webhook exacto devuelve `503` directo únicamente si el inventario de Mercado Pago lo permite. En restringido, la excepción pública reenvía al webhook sin Basic Auth ni caché, preservando la query, el body y las cabeceras de firma. Reutilizar los `proxy_*` del vhost. Revisar cualquier otro ingreso a la misma app y que las configuraciones no alteren otros vhosts. Confirmar el archivo regular real desde `readlink -f` y mantener privado el contenido de Nginx.
- La evidencia recibida cierra el inventario productivo de la integración conocida y habilita preparar la pausa con `503` para `order`. La reapertura queda condicionada al control de mutaciones y al cruce de pedidos/pagos del corte.
- Confirmar en Windows el checkout que ya contiene `backup:manual`, `.env.backup.local` privado con identidad de respaldo A1 de solo lectura, Rclone Crypt, `mongosh`, y `mongodump` y `mongorestore` 100.20.1. Preparar la instancia local aislada de A1 en `127.0.0.1:27018` si hace falta verificar la restauración de la copia actual. Reutilizar como evidencia el ensayo aprobado y documentar el estado real de la nueva copia. El [ensayo de Prisma y rollback](#ensayo-aislado-de-mongodb-y-rollback) ya está hecho con datos sintéticos en un replica set independiente. Su inventario de referencia sirve para comparar el inventario real, incluidas diferencias legítimas de Atlas o del esquema productivo.
- Inventariar PM2, systemd, cron, ejecuciones manuales, integraciones, CI y consumidores fuera del VPS, con sus propietarios. Identificar la definición de arranque en frío de PM2 y el puerto efectivo de la app. Inspeccionar los archivos y estados en privado y registrar solo rutas, SHA, binarios, estados y nombres de las identidades. Cualquier consumidor no identificado bloquea la retirada del usuario anterior. Un escritor sin mecanismo de pausa y drenaje bloquea el corte.

### Ensayo aislado de MongoDB y rollback

MongoDB 8.0.37 en replica set autenticado y enlazado solo a loopback, Node 22.23.5 y Prisma 6.19.3. Se preparó el esquema de `8caf003` y se sembraron datos locales desde el checkout anterior. Con `e96929b`, completaron `db:push` y `db:sync:withdrawal-permissions`. El perfil de la transición registró 69 operaciones de mantenimiento y cero destructivas. Se comprobaron 31 colecciones, 110 índices anteriores (10 únicos parciales) y 161 documentos preexistentes. Los documentos conservaron sus valores salvo el timestamp del marcador de índices, cuyo valor siguió siendo 5. Se agregaron dos colecciones, ocho índices contando ambas claves `_id` y ocho documentos de autorización. El rol de arrepentimientos quedó con los tres permisos esperados. El rol temporal rechazó borrar documentos, colecciones, índices y base, ejecutar `collMod` y leer otra base.

Una reejecución conservó un pedido y un intento de pago sintéticos y todos los índices. Se comprobó que un segundo intento activo sigue rechazado. La sincronización corrigió el nombre de un permiso sintético preexistente y volvió a actualizar el timestamp del marcador de índices. El rol acotado de la tabla también completó ambos comandos partiendo de una segunda base sintética con el esquema anterior y ejecutó la consulta de corte sobre el pedido y el intento.

Con el equivalente local a `lauril_prod_runtime_v2` (`readWrite` sobre la base de ensayo), ambos SHA pasaron `db:verify` sobre el esquema ampliado. `8caf003` arrancó en loopback con Node 22.23.5, y respondió OK en `/api/health` y 200 con catálogo en `/productos`. El expirador terminó OK. El conciliador completó el ciclo local y avanzó el checkpoint con cero candidatos; sus solicitudes HTTP externas estaban bloqueadas en el ensayo. Esta evidencia cubre compatibilidad técnica del rollback. La exposición de su webhook y la activación de su conciliador siguen sujetas al control de recuperación financiera.

### Mercado Pago. Evidencia y recuperación

Las capturas del 02/12/2026 muestran la aplicación Lauril Ecommerce, el destino productivo correcto y, entre los tópicos visibles, solo Order habilitado. Fraude, contracargos, reclamos, pedidos comerciales y pagos legacy están desactivados. El historial productivo seleccionado del 26/11 al 02/12 está vacío. Los HTTP 200 de recursos de prueba y las solicitudes de reembolso de prueba se conservan como evidencia de ese entorno. El período vacío no sustituye el control de pagos vigentes al corte.

En ambos SHA, el gateway de producción usa la API de Orders y el alta de la orden no incluye `notification_url`. La configuración versionada expone la bandera, el token y la firma, y el handler de esta ruta es Webhooks firmado. No aparecen una ruta IPN, otro destino por recurso, otro emisor en los flujos desplegables revisados ni un receptor externo en el vhost informado. El reconciliador consulta el proveedor y no es un destino de webhooks. Las evidencias disponibles no representan otras aplicaciones de la cuenta ni integraciones operadas fuera del VPS. Para la integración conocida basta la evidencia recibida. Solo reabrir el panel si el corte descubre una aplicación, un destino o un tópico distinto.

Si aparece otro emisor, en **Mercado Pago Developers → Tus integraciones → [aplicación] → Configuración de Webhooks → Producción** tomar una captura de los tópicos seleccionados y del destino como **dominio y ruta**. Según la vista, el menú aparece como **Webhooks → Configurar notificaciones → Modo productivo**. Indicar si existen destinos por recurso mediante `notification_url`, IPN o gestores externos, con dominio y ruta o un alias si son privados, y si cotejan con el destino global. Ocultar firma, tokens, credenciales, query strings, IDs, cuerpos, encabezados y datos de clientes. Usar las pantallas de consulta.

En la misma aplicación, ir a **Inicio → pestaña Webhooks → Producción** y compartir las columnas **fecha/hora y zona, tópico/evento, acción, estado HTTP/entrega y presencia de la opción Reenviar**. Usar una fila representativa por combinación activa y por tipo de fallo que exista. Para cada tópico marcado sin filas, indicar el intervalo consultado y «sin entregas en el intervalo». Identificar el destino con dominio y ruta cuando esté visible. Tapar IDs y conservar la correlación real en privado. Las filas históricas respaldan la recuperación que ya existe para esa integración. No infieren la retención efectiva de tópicos sin datos.

| Tópico o canal | Recuperación documentada y condiciones |
|---|---|
| `order` de Checkout Pro Orders | El proveedor espera 200/201 en 22 s, reintenta a intervalos crecientes y ofrece reenvío en el panel. Consulta pasiva mediante `GET /v1/orders/{id}`. [Orders](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/notifications?scope=prod) |
| `mp-connect` | La guía de tópicos opcionales documenta reintentos y monitoreo. Consultar y correlacionar los eventos de vinculación/desvinculación en el panel con el consumidor OAuth existente. Confirmar reenvío y retención efectivos para esa aplicación. [Tópicos opcionales](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/optional-notifications?scope=prod) |
| `topic_claims_integration_wh` | Aplica la pauta de tópicos opcionales y su monitoreo. El detalle y el historial se pueden consultar con GET en Claims sin ejecutar sus acciones. Confirmar quién atiende las transiciones de reclamo. [Tópicos opcionales](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/optional-notifications?scope=prod) · [API Claims](https://www.mercadopago.com.ar/developers/es/reference/claims/overview) |
| `topic_chargebacks_wh` | La guía de contracargos contempla monitoreo y reenvío. Consulta pasiva con `GET /v1/chargebacks/{id}` o búsqueda por pago cuando corresponda. Confirmar quién gestiona el caso y verificar estados y plazos. [Contracargos](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/chargebacks/notifications?scope=prod) · [API](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro-preferences/overview) |
| `stop_delivery_op_wh` | Una entrega sin 200/201 se pierde, según la excepción oficial. El ejemplo de Checkout Pro tampoco tiene el `data.id` obligatorio para el receptor de Lauril. Si está activo, bloquear este corte hasta acreditar un receptor existente que valide y capture duraderamente el evento y alerte al responsable durante toda la pausa. Un GET del pago o una fila en el panel, por sí solos, no demuestran que se recupere la alerta. Cualquier cancelación o reembolso de un caso legítimo sigue su propia autorización. [Alertas de fraude](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/resources/notifications/additional-info) |
| `payment`, `topic_merchant_order_wh` o IPN | Contrastar el producto, canal, tópico y destino efectivos. Consultas documentadas para pago y orden comercial mediante GET. IPN define otros nombres y no usa la firma de Webhooks. Verificar su receptor y las garantías de reintento del canal correspondiente. [Webhooks Preferences](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/payment-notifications) · [IPN](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/resources/notifications/ipn) |

La auditoría de recuperación usa panel y GET directos al proveedor para consultar recursos. Reenviar un `order` al webhook real puede ejecutar `POST` de reembolso ante acreditación tardía, en ambos SHA. En `8caf003` también puede hacerlo el conciliador; el de `e96929b` marca el caso para revisión sin enviar ese POST. En ambos SHA, el webhook procesa solo `order`; un tópico distinto que supera firma y forma se persiste como ignorado. El botón Reenviar puede disparar la misma lógica que una entrega automática.

**Control obligatorio para reabrir el receptor.** Usar temporalmente un relay local GET-only y un scope systemd que aplique el bloqueo IP a cada consumidor. La adaptación reutiliza el punto `fetch` de ambos gateways. Los scopes dejan pasar solo IP individuales de Atlas, DNS y el relay en `127.0.0.1:43101`, y deniegan la conexión directa IPv4/IPv6 aunque se omita el adaptador. El relay solo inicia consultas TLS `GET /v1/orders/{id}` al host fijo de Mercado Pago y rechaza redirecciones. PM2, los jobs y el rollback arrancan mediante el mismo lanzador. Los demás procesos del VPS conservan su red.

La preparación sintética validó ambos gateways con Node 22.23.5 y un proveedor en memoria. Pasaron los GET y se rechazaron los intentos de alta, cancelación y reembolso, rutas adicionales, redirecciones y un relay caído. El ensayo en Linux validó los scopes transitorios con IPv4/IPv6 y el arranque de app, prueba de rollback y ambos jobs. Sin la lista privada el consumidor rechazó el arranque. La prueba no certifica el kernel, la política de red ni las rutas de Atlas del VPS. El alcance `read` aparece en la documentación de OAuth, pero el flujo existente usa el token de la aplicación y no hay evidencia de un token operativo de solo lectura para estas órdenes. [OAuth de Mercado Pago](https://www.mercadopago.com.ar/developers/es/reference/authentication/oauth/_oauth_token/post)

### Artefactos temporales de egreso

El [Bloque 2](#vps-bloque-2-verificación-del-control-financiero) construye y verifica estos artefactos en una carpeta privada y publica el lanzador, el relay y la lista solo si todas las sondas pasan. Los destinos de Atlas se descubren por SRV y la conectividad se comprueba mediante TLS sin autenticación, a partir del mismo clúster del entorno conservado. No se ejecutan Next, el expirador ni el conciliador productivos. Las sondas usan los gateways de ambos SHA, el lanzador previsto para las cuatro identidades y, para los jobs, una unidad systemd transitoria como proceso padre. El arranque en frío recrea el scope con una identidad nueva y no reinicia el VPS. La comprobación de las definiciones persistidas reales se hace durante la activación.

En la ventana, con los consumidores detenidos y el webhook en pausa, instalar la unidad temporal `lauril-mp-read-relay.service` como root con `ExecStart=$NODE $RUN/mp-read-only.cjs` en `[Service]` y `WantedBy=multi-user.target` en `[Install]`. Escribir rutas absolutas y usar `systemctl daemon-reload` y `systemctl enable --now lauril-mp-read-relay.service` únicamente después de autorizar esa activación. Verificar que el listener es solo loopback y corresponde a esa unidad. Los consumidores mantienen su scope si el relay se cae. Al finalizar el período protegido, cualquier retorno a capacidad de escritura requiere autorización.

Si cambian el kernel, la resolución DNS/Atlas o los archivos de control después del Bloque 2, revalidar las sondas afectadas antes de abrir el webhook. Evitar ampliar el alcance a subredes completas. Una orden en revisión o un evento pendiente se coteja mediante panel y GET, con las acciones financieras reservadas a otra autorización.

### VPS. Inventario agrupado de solo lectura

El propietario pega este único bloque en el VPS como root. Devuelve metadatos del vhost, persistencia de PM2, escritores, jobs y coincidencias de la identidad anterior. La identidad se deduce en memoria del `MONGODB_URI` del checkout anterior o se solicita de forma oculta si esa fuente no alcanza. Los valores de entorno y líneas de configuración quedan en el VPS. Revisar manualmente el resultado antes de compartirlo. Los estados `indeterminado` y `fuente incompleta` indican qué hay que resolver en el inventario. El bloque reporta el árbol de archivos de Nginx desde la configuración del master. Si los archivos cambiaron desde la última carga, contrastar con la revisión cargada. Los consumidores fuera del VPS, los procesos finalizados y credenciales que se obtienen bajo demanda requieren evidencia aparte.

```bash
sudo python3 - <<'PY'
import glob, json, os, re, shlex, subprocess
from pathlib import Path
from urllib.parse import unquote
from getpass import getpass

old = Path('/root/ecommerce-lauril')
pm = Path(os.environ.get('PM2_HOME', '/root/.pm2'))
domain = 'tecnoclean.shop'
names = ('lauril-expire-orders', 'lauril-reconcile-payments')
uri_user = re.compile(rb'mongodb(?:\+srv)?://([^:@/\s]+):[^@\s]+@')

def command(*args):
    try:
        p = subprocess.run(args, capture_output=True, check=False, timeout=12)
        return p.stdout.decode(errors='replace') if p.returncode == 0 else ''
    except (OSError, subprocess.TimeoutExpired):
        return ''

def read(path):
    try:
        path = Path(path)
        if path.is_file() and path.stat().st_size <= 4_000_000:
            return path.read_bytes()
    except OSError:
        pass
    return b''

def users(blob):
    return {unquote(x.decode(errors='replace')) for x in uri_user.findall(blob)}

def emit(section, data):
    print(section, json.dumps(data, ensure_ascii=True, sort_keys=True))

def path_value(value):
    return value if re.fullmatch(r'(?:/[-\w.]+)+/?', value) else 'indeterminado'

def identity(blob):
    found = users(blob)
    return {'anterior': legacy in found, 'otra_uri': bool(found - {legacy})}

if os.geteuid() != 0:
    raise SystemExit('Ejecutar como root')
line = re.search(rb'(?m)^\s*(?:export\s+)?MONGODB_URI[ \t]*=.*$', read(old / '.env'))
found = users(line.group(0)) if line else set()
legacy = next(iter(found)) if len(found) == 1 else getpass('Usuario MongoDB anterior, entrada privada: ')
if not legacy or legacy == 'lauril_prod_runtime_v2':
    raise SystemExit('Identidad anterior indeterminada')

processes = []
for proc in Path('/proc').iterdir():
    if not proc.name.isdecimal():
        continue
    try:
        cwd = os.readlink(proc / 'cwd')
        exe = Path(os.readlink(proc / 'exe')).name
        uid = proc.stat().st_uid
        cmd = (proc / 'cmdline').read_bytes()
        try:
            env = (proc / 'environ').read_bytes()
            readable = True
        except OSError:
            env, readable = b'', False
        processes.append((proc.name, uid, cwd, exe, cmd, env, readable))
    except OSError:
        continue

master = [p for p in processes if p[3] == 'nginx' and b'master process' in p[4]]
if len(master) == 1:
    args = master[0][4].replace(b'\0', b' ').decode(errors='replace')
    try:
        config_args = shlex.split(args)
    except ValueError:
        config_args = []
    try:
        build = subprocess.run(['nginx', '-V'], capture_output=True, timeout=8).stderr.decode(errors='replace')
    except (OSError, subprocess.TimeoutExpired):
        build = ''
    default = re.search(r'--conf-path=([^\s]+)', build)
    config = config_args[config_args.index('-c')+1] if '-c' in config_args and config_args.index('-c')+1 < len(config_args) else default.group(1) if default else '/etc/nginx/nginx.conf'
    root = Path(config)
    if not root.is_absolute():
        prefix = config_args[config_args.index('-p')+1] if '-p' in config_args and config_args.index('-p')+1 < len(config_args) else ''
        root = Path(prefix) / root if prefix else Path('/dev/null')

    def tokens(path, stack=()):
        if path in stack:
            raise ValueError('include circular')
        source = read(path)
        if not source:
            raise ValueError('include ilegible')
        lexer = shlex.shlex(source.decode(), posix=True, punctuation_chars='{};')
        lexer.whitespace_split = True
        statement = []
        for value in lexer:
            for tok in (list(value) if all(c in '{};' for c in value) else [value]):
                if tok == ';' and statement[:1] == ['include'] and len(statement) == 2:
                    item = Path(statement[1])
                    items = sorted(glob.glob(str(item if item.is_absolute() else root.parent / item)))
                    if not items and not glob.has_magic(str(item)):
                        raise ValueError('include sin archivo')
                    for item in items:
                        yield from tokens(Path(item).resolve(), (*stack, path))
                    statement = []
                elif tok in '{};':
                    yield tok, statement, path
                    statement = []
                else:
                    statement.append(tok)

    def route_words(words):
        public = {'/', '/api/', '/api/health', '/api/payments/mercado-pago/webhook', '/productos', '/checkout', '/carrito', '/admin', '/uploads/', '/_next/', '=', '~', '~*', '^~'}
        return [w if w in public else '[ruta o patrón adicional]' for w in words]

    def route_directive(words):
        if not words:
            return None
        name = words[0]
        if name == 'proxy_pass' and len(words) == 2:
            return [name, 'loopback:' + re.search(r':(\d+)', words[1]).group(1)
                    if re.fullmatch(r'https?://(?:127\.0\.0\.1|localhost):\d+/?', words[1]) else 'destino indirecto o privado']
        if name == 'listen':
            match = re.search(r'(?:^|:)(\d+)$', words[1]) if len(words) > 1 else None
            return [name, match.group(1) if match else 'otro']
        if name == 'auth_basic':
            return [name, 'off' if words[1:] == ['off'] else 'configurado']
        if name in ('allow','deny','satisfy','auth_request','alias','root','proxy_cache','proxy_intercept_errors','return','error_page','rewrite','limit_except'):
            return [name, 'presente']
        return None

    try:
        stack = []
        servers = []
        for sep, words, source in tokens(root.resolve()):
            if sep == '{':
                entry = {'kind': words[0] if words else '', 'src': path_value(str(source)), 'direct': [], 'locations': [], 'matches': False, 'aliases': 0}
                if words[:1] == ['location']:
                    entry['path'] = route_words(words[1:])
                stack.append(entry)
            elif sep == '}':
                entry = stack.pop()
                if entry['kind'] == 'server' and entry['matches']:
                    entry['http_defaults'] = stack[-1]['direct'] if stack else []
                    servers.append(entry)
                if entry['kind'] == 'location':
                    parent = next((e for e in reversed(stack) if e['kind'] in ('server','location')), None)
                    if parent is not None:
                        parent['locations'].append(entry)
            elif stack and words:
                entry = stack[-1]
                if words[0] == 'server_name' and entry['kind'] == 'server' and domain in words[1:]:
                    entry['matches'] = True
                    entry['aliases'] = len(words[1:]) - 1
                fact = route_directive(words)
                if fact:
                    entry['direct'].append(fact)
        emit('NGINX', {'archivo': path_value(str(root)), 'vhosts': servers, 'estado': 'cotejar aliases y destinos indirectos en privado' if servers and not stack else 'indeterminado'})
    except (ValueError, OSError, IndexError, UnicodeError):
        emit('NGINX', {'estado': 'fuente incompleta, revisar includes o sintaxis en privado'})
else:
    emit('NGINX', {'estado': 'master indeterminado'})

writers = []
for pid, uid, cwd, exe, cmd, env, readable in processes:
    matched = identity(cmd + b'\0' + env)
    relevant = cwd.startswith((str(old), '/root/lauril-releases/')) or b'lauril-ecommerce' in cmd or any(n.encode() in cmd for n in names)
    if relevant or matched['anterior'] or (not readable and exe in ('node','nodejs','mongosh','mongodump','mongorestore','python','python3')):
        writers.append({'pid': pid, 'uid': uid, 'tipo': exe if exe in ('node','nodejs','npm','mongosh','mongodump','mongorestore','flock','python','python3','bash') else 'otro', 'lauril': relevant, 'entorno_legible': readable, **matched})
emit('PROCESOS', writers)

for name in (*names,):
    for suffix in ('service','timer'):
        unit = f'{name}.{suffix}'
        keys = ('FragmentPath','DropInPaths','User','WorkingDirectory','Environment','EnvironmentFiles','ExecStart','ActiveState','UnitFileState','Triggers')
        raw = command('systemctl','show',unit,*[f'--property={k}' for k in keys])
        fields = dict(line.split('=',1) for line in raw.splitlines() if '=' in line)
        execution = fields.get('ExecStart','')
        if not fields:
            emit('SYSTEMD', {'unidad':unit,'estado':'indeterminado'})
            continue
        visible = re.findall(r'(/[A-Za-z0-9_./-]+/(?:bin/(?:node|npm)|flock)|/run/lauril-[A-Za-z0-9_.-]+\.lock)', execution)
        operation = [s for s in ('db:expire-orders','db:reconcile-payments','expire-pending-orders.ts','reconcile-payments.ts') if s in execution]
        fragments = [fields.get('FragmentPath',''), *fields.get('DropInPaths','').split()]
        envfiles = re.findall(r'(?<!\S)(/[-\w/.]+)', fields.get('EnvironmentFiles',''))
        contents = raw.encode() + b'\n'.join(read(f) for f in (*fragments,*envfiles) if f)
        emit('SYSTEMD', {'unidad':unit,'estado':fields.get('ActiveState'),'habilitacion':fields.get('UnitFileState'),
                         'root':fields.get('User') in ('','root'),'cwd':path_value(fields.get('WorkingDirectory','')),
                         'archivos_unidad':[path_value(x) for x in fragments if x],
                         'archivo_entorno':len(envfiles),'interprete_y_lock':visible,'operacion':operation, **identity(contents)})

startup = command('systemctl','list-unit-files','pm2*.service','--no-legend','--no-pager')
pm_units = [line.split()[0] for line in startup.splitlines() if line.split() and re.fullmatch(r'pm2[-\w]*\.service',line.split()[0])]
for unit in pm_units:
    raw = command('systemctl','show',unit,'-p','FragmentPath','-p','ExecStart','-p','Environment','-p','UnitFileState')
    emit('PM2_ARRANQUE', {'unidad':unit,'resurrect':'resurrect' in raw,'fragmento':path_value(next((l.split('=',1)[1] for l in raw.splitlines() if l.startswith('FragmentPath=')),'')), **identity(raw.encode())})
for fname in ('dump.pm2','dump.pm2.bak'):
    data = read(pm / fname)
    if not data:
        emit('PM2_DUMP', {'archivo':fname,'estado':'ausente o ilegible'})
        continue
    try:
        rows = json.loads(data)
        summary = []
        for item in rows:
            entry = item.get('pm2_env',item)
            match = identity(json.dumps(entry).encode())
            name = entry.get('name',item.get('name',''))
            if name == 'lauril-ecommerce':
                summary.append({'lauril':True,'cwd':path_value(entry.get('pm_cwd') or ''),'script':path_value(entry.get('pm_exec_path') or ''),'interprete':path_value(entry.get('exec_interpreter') or ''),'modo':entry.get('exec_mode') if entry.get('exec_mode') in ('fork_mode','cluster_mode') else 'otro',**match})
            elif match['anterior']:
                summary.append({'lauril':False, 'posicion':len(summary), **match})
        emit('PM2_DUMP', {'archivo':fname,'entradas':len(rows),'relevantes':summary})
    except (TypeError, ValueError, AttributeError):
        emit('PM2_DUMP', {'archivo':fname,'estado':'formato indeterminado'})

roots = ('/etc/systemd/system', '/etc/default', '/etc/cron.d', '/etc/cron.hourly', '/etc/cron.daily',
         '/etc/cron.weekly', '/etc/cron.monthly', '/var/spool/cron', '/root/lauril-releases')
files = {Path('/etc/crontab')}
for directory in (*roots,str(old)):
    for parent, dirs, names_in_dir in os.walk(directory, followlinks=False):
        dirs[:] = [d for d in dirs if d not in ('.git','node_modules','.next','uploads','public','mongo-data')]
        if len(Path(parent).relative_to(directory).parts) >= (1 if directory==str(old) else 4):
            dirs[:] = []
        for name in names_in_dir:
            path = Path(parent) / name
            if directory.startswith('/etc/cron') or directory=='/var/spool/cron' or name.startswith('.env') or path.suffix in ('.service','.timer','.conf','.sh','.json','.cjs','.mjs','.yml','.yaml','.env') or directory=='/etc/default':
                files.add(path)
hits = []
for path in sorted(files):
    content = read(path)
    match = identity(content)
    ref = b'/root/ecommerce-lauril' in content or b'db:expire-orders' in content or b'db:reconcile-payments' in content or b'/root/lauril-releases/' in content
    if match['anterior'] or ref:
        hits.append({'ruta':path_value(str(path)),'referencia_lauril':ref,**match})
emit('FUENTES_CONFIG', {'examinadas':len(files), 'coincidencias':hits})
emit('LIMITE', 'La ausencia de coincidencias solo cubre las fuentes legibles consultadas en este VPS.')
PY
```

### VPS. Bloque 1. Preparación efectiva

Ejecutar como propietario. Node queda en `/var/lib/lauril-node-v22.23.5`, el release conserva su ruta canónica de build bajo `/var/lib/lauril-build-e96929b` y los respaldos quedan bajo `/root/lauril-releases`. `DynamicUser` compila en una unidad transitoria sin acceso a `/root`, Nginx, las unidades del sistema ni las credenciales del gestor. El shell usa un entorno limpio. El CI del SHA exacto una vez aprobado usó la URI local de descarte para instalar y construir. En el código, `.env.example` y `next.config.ts` no hay `NEXT_PUBLIC_*` ni definiciones de compilación para introducir secretos productivos.

Ante un fallo, conservar el registro privado que indica la etapa y repetir el mismo bloque después de resolver su causa. El bloque conserva el respaldo ya publicado, verifica el Node instalado y retoma únicamente el build incompleto. Los directorios de descarga o clonado interrumpidos se conservan para diagnóstico.

```bash
sudo bash <<'LAURIL_PREP'
set +x
set -Eeuo pipefail
umask 077
stage=inicio
trap 'printf "Falló [%s], línea %s. Estado privado: %s\n" "$stage" "$LINENO" "${RUN:-sin crear}" >&2' ERR
OLD=/root/ecommerce-lauril
BASE=/root/lauril-releases
SHA=e96929b84753880d737810330fa8b3e999ac1981
PREV=8caf0036732b8f698447f3b9086d159e07c24c9a
STATE=lauril-build-e96929b
REL="/var/lib/$STATE/release"
NODE_HOME=/var/lib/lauril-node-v22.23.5
NODE="$NODE_HOME/bin/node"
NPM="$NODE_HOME/lib/node_modules/npm/bin/npm-cli.js"
OLD_NODE=/root/.nvm/versions/node/v22.23.2/bin/node
PMROOT=/root/.pm2
VHOST=/etc/nginx/sites-available/lauril-ecommerce
PORT=3001
EXP=lauril-expire-orders
REC=lauril-reconcile-payments
RUN="$BASE/prep-$SHA"

test "$(id -u)" = 0
for dir in "$BASE" "$RUN"; do
  test ! -L "$dir"
  if test ! -d "$dir"; then install -d -m 700 "$dir"; fi
  test "$(stat -c '%u:%a' "$dir")" = 0:700
done
exec 9>"$RUN/prepare.lock"
flock -n 9
printf 'Estado privado: %s\n' "$RUN"

stage=rollback
test "$(git -C "$OLD" rev-parse HEAD)" = "$PREV"
test -s "$OLD/.next/BUILD_ID"
test -d "$OLD/node_modules"
test -x "$OLD_NODE"
test -f "$OLD/.env"
test ! -L "$OLD/.env"
if test ! -e "$RUN/rollback.sha256"; then
  install -m 600 "$OLD/.env" "$RUN/previous.env.new"
  sources=("$VHOST" /etc/systemd/system/pm2-root.service "$PMROOT/dump.pm2" "$PMROOT/dump.pm2.bak")
  for unit in "$EXP.service" "$EXP.timer" "$REC.service" "$REC.timer"; do
    sources+=("/etc/systemd/system/$unit")
  done
  for unit in pm2-root.service "$EXP.service" "$EXP.timer" "$REC.service" "$REC.timer"; do
    for file in /etc/systemd/system/"$unit".d/*.conf; do
      if test -f "$file"; then sources+=("$file"); fi
    done
  done
  for entry in /etc/nginx/sites-enabled/*; do
    if test "$entry" -ef "$VHOST"; then sources+=("$entry"); fi
  done
  tar -cpf "$RUN/rollback-config.tar.new" -- "${sources[@]}" 2>"$RUN/rollback-tar.log"
  tar -tf "$RUN/rollback-config.tar.new" >"$RUN/rollback-members.txt"
  mv -T "$RUN/previous.env.new" "$RUN/previous.env"
  mv -T "$RUN/rollback-config.tar.new" "$RUN/rollback-config.tar"
  sha256sum "$RUN/rollback-config.tar" "$OLD/.next/BUILD_ID" >"$RUN/rollback.sha256.new"
  mv -T "$RUN/rollback.sha256.new" "$RUN/rollback.sha256"
fi
cmp -s "$OLD/.env" "$RUN/previous.env"
sha256sum --status -c "$RUN/rollback.sha256"

stage=node
case "$(uname -m)" in
  x86_64) arch=x64 ;;
  aarch64) arch=arm64 ;;
  *) false ;;
esac
get() { curl -fsSL --retry 2 --proto '=https' --proto-redir '=https' "$@"; }
get https://nodejs.org/dist/index.json -o "$RUN/node-index.json"
python3 - "$RUN/node-index.json" <<'NODEINDEX'
import json, sys
release = next(r for r in json.load(open(sys.argv[1])) if r["version"].startswith("v22."))
if release["version"] != "v22.23.5" or release["security"] is not True:
    sys.exit("Revisar el parche vigente de Node 22 antes de continuar.")
NODEINDEX
tarball="node-v22.23.5-linux-$arch.tar.xz"
url=https://nodejs.org/dist/v22.23.5
get "$url/SHASUMS256.txt" -o "$RUN/SHASUMS256.txt"
if test ! -s "$RUN/$tarball"; then
  get "$url/$tarball" -o "$RUN/$tarball.new"
  mv -T "$RUN/$tarball.new" "$RUN/$tarball"
fi
(
  cd "$RUN"
  awk -v f="$tarball" '$2==f {print; n++} END {if(n!=1) exit 1}' SHASUMS256.txt >node.sha256
  sha256sum -c node.sha256
)
test ! -L "$NODE_HOME"
if test ! -e "$NODE_HOME"; then
  temp_node=$(mktemp -d /var/lib/.lauril-node.XXXXXXXX)
  (umask 022; tar -xJf "$RUN/$tarball" --no-same-owner --no-same-permissions --strip-components=1 -C "$temp_node")
  chmod 755 "$temp_node"
  test "$("$temp_node/bin/node" --version)" = v22.23.5
  mv -T "$temp_node" "$NODE_HOME"
fi
archive_node_sha=$(tar -xJOf "$RUN/$tarball" "node-v22.23.5-linux-$arch/bin/node" | sha256sum)
test "$(sha256sum "$NODE" | cut -d' ' -f1)" = "${archive_node_sha%% *}"
test "$("$NODE" --version)" = v22.23.5

stage=build
if test ! -f "$RUN/build.claim"; then
  test ! -e "/var/lib/$STATE"
  test ! -L "/var/lib/$STATE"
  test ! -e "/var/lib/private/$STATE"
  : >"$RUN/build.claim"
fi
if test ! -f "$REL/.lauril-build-ready"; then
  log=$(mktemp "$RUN/build.XXXXXXXX.log")
  printf 'Registro privado del build: %s\n' "$log"
  systemd-run --quiet --wait --pipe --collect --unit="lauril-build-$$" \
    -p DynamicUser=yes -p ProtectSystem=strict -p ProtectHome=yes \
    -p PrivateTmp=yes -p NoNewPrivileges=yes -p UMask=0077 \
    -p "StateDirectory=$STATE" -p StateDirectoryMode=0700 \
    -p 'InaccessiblePaths=/etc/nginx /etc/systemd/system -/run/credentials' \
    /usr/bin/env -i "HOME=/var/lib/$STATE" "PATH=$NODE_HOME/bin:/usr/bin:/bin" \
    'MONGODB_URI=mongodb://127.0.0.1:1/lauril_ci?serverSelectionTimeoutMS=500' \
    NEXT_TELEMETRY_DISABLED=1 /bin/bash --noprofile --norc -se -- \
    "$REL" "$NODE" "$NPM" "$SHA" >"$log" 2>&1 <<'BUILD'
set -euo pipefail
step=aislamiento
trap 'printf "Etapa del build: %s, línea %s\n" "$step" "$LINENO" >&2' ERR
test "$(id -u)" != 0
test ! -r /root/ecommerce-lauril/.env
test ! -x /root/.pm2
test ! -x /etc/nginx
test ! -x /etc/systemd/system
rel=$1; node=$2; npm=$3; sha=$4
step=checkout
if test ! -e "$rel"; then
  tmp=$(mktemp -d "$HOME/clone.XXXXXXXX")
  git clone --no-checkout --single-branch --branch main https://github.com/EmJoHig/ecommerce-lauril.git "$tmp"
  test "$(git -C "$tmp" rev-parse origin/main)" = "$sha"
  git -C "$tmp" switch --detach "$sha"
  mv -T "$tmp" "$rel"
fi
cd "$rel"
test "$(git rev-parse HEAD)" = "$sha"
for file in .env .env.local .env.production .env.production.local; do
  test ! -e "$file"
done
step=npm-ci
"$node" "$npm" ci --include=dev
step=next-build
"$node" "$npm" run build
test -z "$(git status --porcelain --untracked-files=no -- . ':(top,exclude)next-env.d.ts')"
git restore -- next-env.d.ts
test -s .next/BUILD_ID
printf '%s\n' "$sha" >.lauril-build-ready.new
mv -T .lauril-build-ready.new .lauril-build-ready
BUILD
fi

stage=artefactos
test "$(readlink -f "$REL")" = "/var/lib/private/$STATE/release"
for artifact in "$REL" "$REL/.git" "$REL/.git/HEAD" "$REL/.lauril-build-ready" "$REL/.next" "$REL/.next/BUILD_ID"; do
  test ! -L "$artifact"
done
test "$(cat "$REL/.lauril-build-ready")" = "$SHA"
test "$(cat "$REL/.git/HEAD")" = "$SHA"
test -s "$REL/.next/BUILD_ID"
chown -hR root:root -- "$REL"
chmod 700 "$REL"
sha256sum "$REL/.next/BUILD_ID" >"$RUN/release-build.sha256"
sha256sum --status -c "$RUN/release-build.sha256"
sha256sum --status -c "$RUN/rollback.sha256"
cmp -s "$OLD/.env" "$RUN/previous.env"
for key in OLD BASE SHA PREV REL NODE_HOME NODE NPM PMROOT VHOST PORT EXP REC OLD_NODE RUN; do
  printf '%s=%q\n' "$key" "${!key}"
done >"$RUN/prepared.sh.new"
mv -T "$RUN/prepared.sh.new" "$RUN/prepared.sh"
if ! systemctl is-enabled --quiet pm2-root.service; then
  printf '%s\n' 'Pendiente para el corte: habilitación de pm2-root.service.'
fi
if ! command -v mongosh >/dev/null; then
  printf '%s\n' 'Pendiente para el corte: mongosh para inventariar índices.'
fi
printf 'Preparado %s. Estado privado: %s\n' "$SHA" "$RUN"
LAURIL_PREP
```

[Publicación y checksums de Node](https://nodejs.org/en/blog/release/v22.23.5) · [CI del SHA aprobado](https://github.com/EmJoHig/ecommerce-lauril/actions/runs/46762777138) · [Aislamiento de usuarios temporales en systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)

### VPS. Bloque 2. Verificación del control financiero

Para recuperar una publicación interrumpida después de las seis sondas conformes, reutilizar la carpeta privada de esa corrida solo si su `boot-id` coincide por contenido con el actual, los artefactos coinciden con los verificados y la lista y el log están completos. Comparar lecturas de `boot_id` y del archivo guardado, sin basar la guarda en los tamaños informados por procfs. Publicar el `boot-id` al final. Si cambia el arranque o falta evidencia verificable, ejecutar el Bloque 2 en el arranque actual.

Ejecutar después de que el Bloque 1 imprima `Preparado`. Solo se usan archivos privados, relay sintético de loopback y unidades/scopes transitorios. La única conexión externa que permiten las sondas de este bloque es DNS y TLS hacia el clúster Atlas compartido por las identidades. Se evita la autenticación a la base y el proveedor financiero es simulado.

```bash
sudo bash <<'LAURIL_EGRESS'
set +x
set -Eeuo pipefail
umask 077
stage=inicio
trap 'printf "Falló [%s], línea %s. Evidencia privada: %s\n" "$stage" "$LINENO" "${CHECK:-sin crear}" >&2' ERR

RUN=/root/lauril-releases/prep-e96929b84753880d737810330fa8b3e999ac1981
source "$RUN/prepared.sh"
exec 9>"$RUN/egress.lock"
flock -n 9
test -z "$(ss -Hln 'sport = :43101')"
test "$(stat -fc %T /sys/fs/cgroup)" = cgroup2fs
CHECK=$(mktemp -d "$RUN/egress.XXXXXXXX")
printf 'Evidencia privada: %s\n' "$CHECK"
cat /proc/sys/kernel/random/boot_id >"$CHECK/boot-id"
boot_matches() {
  local actual expected
  actual=$(cat /proc/sys/kernel/random/boot_id) &&
    expected=$(cat -- "$1") &&
    [[ -n "$actual" && "$actual" == "$expected" ]]
}

cat >"$CHECK/mp-read-only.cjs" <<'MPJS'
'use strict';
const http = require('node:http');

const origin = 'https://api.mercadopago.com';
const relayPort = 43101;
const isOrderPath = path => /^\/v1\/orders\/[a-zA-Z0-9_-]{1,255}$/.test(path);
const nativeFetch = globalThis.fetch.bind(globalThis);

function routeFetch(send, loopback = 'http://127.0.0.1:43101') {
  return async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.hostname !== 'api.mercadopago.com') return send(input, init);
    const request = new Request(input, init);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash
        || request.method !== 'GET' || !isOrderPath(url.pathname)) {
      throw new Error('MP_MUTATION_BLOCKED');
    }
    const headers = new Headers();
    const auth = request.headers.get('authorization');
    if (auth) headers.set('authorization', auth);
    return send(loopback + url.pathname, { method: 'GET', headers, signal: request.signal, redirect: 'error' });
  };
}

function createRelay(send) {
  return http.createServer({maxHeaderSize: 8192}, async (req, res) => {
    if (req.method !== 'GET' || !isOrderPath(req.url)
        || req.headers['transfer-encoding']
        || ![undefined, '0'].includes(req.headers['content-length'])) {
      res.writeHead(405).end();
      return;
    }
    const auth = req.headers.authorization;
    if (!auth || !/^Bearer [a-zA-Z0-9._-]+$/.test(auth)) {
      res.writeHead(401).end();
      return;
    }
    try {
      const upstream = await send(origin + req.url, {
        method: 'GET', headers: { authorization: auth }, redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (upstream.status >= 300 && upstream.status < 400) throw new Error();
      const chunks = [];
      let received = 0;
      if (upstream.body) {
        for await (const chunk of upstream.body) {
          received += chunk.byteLength;
          if (received > 32768) throw new Error();
          chunks.push(Buffer.from(chunk));
        }
      }
      res.writeHead(upstream.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(Buffer.concat(chunks));
    } catch {
      if (!res.headersSent) res.writeHead(503);
      res.end();
    }
  });
}

if (require.main === module) {
  createRelay(nativeFetch).listen(relayPort, '127.0.0.1');
} else {
  globalThis.fetch = routeFetch(nativeFetch);
}
module.exports = { createRelay, routeFetch };
MPJS
cat >"$CHECK/mp-scope.py" <<'MPPY'
import ipaddress
import os
from pathlib import Path
import signal
import socket
import stat
import subprocess
import sys
import uuid

def gate(scope, ports, command):
    if not any(line.endswith('/' + scope) for line in Path('/proc/self/cgroup').read_text().splitlines()):
        raise RuntimeError('scope ausente')
    for host, port in zip(('127.0.0.2', '::1'), ports):
        try:
            with socket.create_connection((host, int(port)), timeout=1):
                pass
        except OSError:
            continue
        raise RuntimeError('control IP sin efecto')
    os.execv(command[0], command)

def launch(name, allowfile, command):
    if name not in ('app', 'probe', 'expire', 'reconcile'):
        raise RuntimeError('consumidor inválido')
    path = Path(allowfile)
    attrs = path.stat()
    if attrs.st_uid != 0 or stat.S_IMODE(attrs.st_mode) != 0o600 or path.is_symlink():
        raise RuntimeError('permisos de lista inválidos')
    allowed = {ipaddress.ip_address(line) for line in path.read_text().splitlines() if line}
    allowed.add(ipaddress.ip_address('127.0.0.1'))
    canaries = ('127.0.0.2', '::1')
    if any(ipaddress.ip_address(host) in allowed for host in canaries):
        raise RuntimeError('lista incluye dirección de prueba')
    listeners = []
    for family, host in zip((socket.AF_INET, socket.AF_INET6), canaries):
        server = socket.socket(family)
        listeners.append(server)
        server.bind((host, 0))
        server.listen(8)
        with socket.create_connection(server.getsockname()[:2], timeout=1):
            pass
    scope = 'lauril-financial-' + name + '-' + uuid.uuid4().hex[:12] + '.scope'
    rules = ['-p', 'IPAddressDeny=any']
    for address in sorted(allowed, key=str):
        rules += ['-p', 'IPAddressAllow=' + str(address) + '/' + str(address.max_prefixlen)]
    runner = subprocess.Popen([
        '/usr/bin/systemd-run', '--quiet', '--scope', '--unit=' + scope, *rules, '--',
        sys.executable, str(Path(__file__).resolve()), 'gate', scope,
        *(str(server.getsockname()[1]) for server in listeners), *command,
    ])
    def stop(signum, frame):
        subprocess.run(['/usr/bin/systemctl', 'stop', scope], check=False, timeout=10)
        if runner.poll() is None:
            runner.terminate()
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    return runner.wait()

try:
    if len(sys.argv) > 5 and sys.argv[1] == 'gate':
        gate(sys.argv[2], sys.argv[3:5], sys.argv[5:])
    elif len(sys.argv) > 4 and sys.argv[3] == '--':
        sys.exit(launch(sys.argv[1], sys.argv[2], sys.argv[4:]))
    else:
        raise RuntimeError('invocación inválida')
except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
    print('Control de egreso: no se inició el consumidor.', file=sys.stderr)
    sys.exit(125)
MPPY
cat >"$CHECK/verify.cjs" <<'VERIFY'
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dns = require('node:dns');
const net = require('node:net');
const tls = require('node:tls');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const direct = globalThis.fetch.bind(globalThis);
const { createRelay } = require('./mp-read-only.cjs');
const run = promisify(execFile);
const base = 'https://api.mercadopago.com/v1/orders/';
const here = __dirname;
const configFile = path.join(here, 'atlas-probe.json');
const allow = path.join(here, 'mp-allow.txt');
const launcher = path.join(here, 'mp-scope.py');
const relay = 'http://127.0.0.1:43101';
const auth = { authorization: 'Bearer synthetic-only' };
let stage = 'inicio';

function tlsProbe(address, servername, port) {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host: address, port, servername, rejectUnauthorized: true });
    s.setTimeout(4000, () => s.destroy(new Error('timeout')));
    s.once('error', reject);
    s.once('secureConnect', () => { s.end(); resolve(); });
  });
}

async function probeAtlas(config) {
  const srv = await dns.promises.resolveSrv('_mongodb._tcp.' + config.host);
  for (const item of srv) {
    const name = item.name.replace(/\.$/, '');
    assert(name.endsWith('.mongodb.net'));
    const addresses = await dns.promises.lookup(name, { all: true });
    const eligible = addresses.filter(x => config.ips.includes(x.address));
    await Promise.any(eligible.map(x => tlsProbe(x.address, name, item.port)));
  }
  assert(srv.length > 0);
}

async function child(role, dir) {
  if (role === 'outage') {
    await assert.rejects(fetch(base + 'SYNTH_ORDER', { headers: auth, signal: AbortSignal.timeout(3000) }));
    return;
  }
  const cfg = JSON.parse(fs.readFileSync(configFile));
  await probeAtlas(cfg);
  const { MercadoPagoOrdersGateway } = require(path.join(dir,
    'src/modules/payments/infrastructure/mercado-pago-orders-gateway.ts'));
  const gateway = new MercadoPagoOrdersGateway('synthetic-only', 'https://example.invalid');
  const state = await gateway.getPaymentState('SYNTH_ORDER');
  assert.equal(state.totalAmountInCents, 1250n);
  await assert.rejects(gateway.refundOrder({ providerResourceId: 'SYNTH_ORDER', amountInCents: 1250n,
    kind: 'FULL', idempotencyKey: 'synthetic-refund', paymentTransactionId: null }));
  for (const [method, endpoint] of [['POST', '/v1/orders'], ['POST', '/v1/orders/SYNTH_ORDER/refund'],
    ['POST', '/v1/orders/SYNTH_ORDER/cancel'], ['DELETE', '/v1/orders/SYNTH_ORDER'],
    ['PATCH', '/v1/orders/SYNTH_ORDER'], ['PUT', '/v1/orders/SYNTH_ORDER']]) {
    assert.equal((await direct(relay + endpoint, { method, headers: auth })).status, 405);
  }
}

async function parent(newDir, oldDir) {
  stage = 'DNS de Atlas';
  const parse = require(path.join(newDir, 'node_modules/dotenv')).parse;
  const uri = new URL(parse(fs.readFileSync(path.join(process.env.LAURIL_RUN, 'previous.env'))).MONGODB_URI);
  assert(uri.protocol === 'mongodb+srv:' && uri.hostname.endsWith('.mongodb.net'));
  const srv = await dns.promises.resolveSrv('_mongodb._tcp.' + uri.hostname);
  const entries = await Promise.all(srv.map(async item => {
    const name = item.name.replace(/\.$/, '');
    assert(name.endsWith('.mongodb.net'));
    return dns.promises.lookup(name, { all: true });
  }));
  assert(entries.length > 0 && entries.every(e => e.length));
  const ip = new Set(entries.flat().map(x => x.address));
  for (const s of dns.getServers()) {
    const addr = s.match(/^\[([^\]]+)\](?::53)?$/)?.[1] ?? s.replace(/^(\d+\.\d+\.\d+\.\d+):53$/, '$1');
    assert(net.isIP(addr) && addr !== '::1' && addr !== '127.0.0.2');
    ip.add(addr);
  }
  const ips = [...ip];
  fs.writeFileSync(configFile, JSON.stringify({ host: uri.hostname, ips }), { mode: 0o600 });
  fs.writeFileSync(allow, ips.join('\n') + '\n', { mode: 0o600 });
  let hits = 0;
  const mock = createRelay(async (url, options) => {
    assert.equal(url, base + 'SYNTH_ORDER');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.authorization, auth.authorization);
    hits++;
    return Response.json({ id: 'SYNTH_ORDER', status: 'processed', currency: 'ARS', total_amount: '12.50' });
  });
  stage = 'relay sintético';
  mock.listen(43101, '127.0.0.1');
  await once(mock, 'listening');

  async function consumer(name, dir, viaService = false, mode = name) {
    stage = mode;
    const args = ['/usr/bin/python3', launcher, name, allow, '--', process.execPath,
      '--require', path.join(here, 'mp-read-only.cjs'), '--import', 'tsx', __filename, 'child', mode, dir];
    const env = { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: here };
    if (viaService) {
      await run('/usr/bin/systemd-run', ['--quiet', '--wait', '--pipe', '--collect',
        '--unit=lauril-egress-test-' + process.pid + '-' + name,
        '--working-directory=' + newDir, '/usr/bin/env', '-i', 'PATH=' + env.PATH,
        'HOME=' + env.HOME, ...args], { cwd: newDir, env, timeout: 60000 });
    } else {
      await run(args[0], args.slice(1), { cwd: newDir, env, timeout: 60000 });
    }
    process.stdout.write(mode + ': conforme\n');
  }

  try {
    await consumer('app', newDir);
    await consumer('expire', newDir, true);
    await consumer('reconcile', newDir, true);
    await consumer('probe', oldDir, false, 'rollback');
    await consumer('app', newDir, false, 'arranque-en-frio');
    assert.equal(hits, 5);
  } finally {
    await new Promise(resolve => mock.close(resolve));
  }
  await consumer('probe', oldDir, false, 'outage');
}

const [mode, a, b] = process.argv.slice(2);
(mode === 'child' ? child(a, b) : parent(a, b)).catch(() => {
  console.error('Falló la sonda: ' + (mode === 'child' ? a : stage));
  process.exitCode = 1;
});
VERIFY

stage=lista-obligatoria
status=0
/usr/bin/python3 "$CHECK/mp-scope.py" app "$CHECK/no-existe" -- /usr/bin/true 2>"$CHECK/missing-list.log" || status=$?
test "$status" = 125

stage=sondas
(
  cd "$REL"
  env -i HOME="$CHECK" PATH=/usr/local/bin:/usr/bin:/bin LAURIL_RUN="$RUN" \
    "$NODE" --import tsx "$CHECK/verify.cjs" parent "$REL" "$OLD"
) >"$CHECK/verification.log" 2>&1 || {
  awk '/^(app|expire|reconcile|rollback|arranque-en-frio|outage): conforme$|^Falló la sonda: /' "$CHECK/verification.log"
  printf 'Ver registro privado en %s\n' "$CHECK" >&2
  exit 1
}
awk '/^(app|expire|reconcile|rollback|arranque-en-frio|outage): conforme$/' "$CHECK/verification.log"
stage=publicar-evidencia
boot_matches "$CHECK/boot-id"
for artifact in mp-read-only.cjs mp-scope.py mp-allow.txt; do
  install -m 600 "$CHECK/$artifact" "$RUN/$artifact.new"
  mv -T "$RUN/$artifact.new" "$RUN/$artifact"
done
sha256sum "$RUN/mp-read-only.cjs" "$RUN/mp-scope.py" "$RUN/mp-allow.txt" >"$RUN/mp-proof.sha256.new"
mv -T "$RUN/mp-proof.sha256.new" "$RUN/mp-proof.sha256"
boot_matches "$CHECK/boot-id"
install -m 600 "$CHECK/boot-id" "$RUN/mp-proof.boot-id.new"
mv -T "$RUN/mp-proof.boot-id.new" "$RUN/mp-proof.boot-id"
printf '%s\n' 'Preflight aislado aprobado. Se conservaron los artefactos privados.'
LAURIL_EGRESS
```

### Nginx. Fragmentos para las dos copias

Integrar en el servidor HTTPS productivo real. En **pausa**, conservar TLS, devolver `503` para los destinos que alcanzan a Next y usar este `location` exacto. Evitar que un `error_page` heredado intercepte o cambie el `503`.

```nginx
location = /api/payments/mercado-pago/webhook {
    auth_basic off;
    add_header Retry-After 900 always;
    return 503;
}
```

En **restringido**, en el servidor HTTPS aplicar `auth_basic "Lauril restringido";` y `auth_basic_user_file /ruta/privada/archivo-aprobado;` a nivel `server` para que alcance tanto a `/` como a `/uploads/`. Antes del corte, aprobar y preparar ese archivo en privado, con lectura para el worker de Nginx. Mantener el servidor HTTP existente y confirmar que conduce a HTTPS. Incorporar en HTTPS el `location` siguiente y llevar al bloque los encabezados de proxy efectivos del vhost si su herencia cambia. El `proxy_pass` conserva ruta y query.

```nginx
location = /api/payments/mercado-pago/webhook {
    auth_basic off;
    proxy_cache off;
    proxy_intercept_errors off;
    proxy_pass http://127.0.0.1:3001;
}
```

## 2. Autorización de ventana. Identidad y configuración privada

Tras autorizar por separado los cambios en Atlas:

1. Abrir el proyecto de `Cluster-lauril` → **Security → Database & Network Access → Custom Roles → Add New Custom Role**. Usar `lauril_prod_maintenance_additive`. Agregar solo las acciones de la tabla, indicando siempre la base exacta `lauril_ecommerce`. Para la primera fila usar alcance de base o «cualquier colección» de esa base. Para las otras filas indicar explícitamente cada colección. Dejar vacíos los roles heredados y confirmar la lista al guardar.
2. Abrir **Database Users → Add New Database User → Password**. Crear `lauril_prod_maintenance` con una contraseña generada y conservada en privado. Seleccionar solo `lauril_prod_maintenance_additive` en **Custom Roles**, activar **Restrict Access to Specific Clusters** y elegir solo `Cluster-lauril`. Seleccionar el vencimiento temporal más corto que cubra la ventana y la recuperación. Evitar ampliar la lista de IP. Preparar su URI con `lauril_ecommerce` como base y `authSource=admin`, para el prompt oculto del bloque de configuración.
3. Antes de usarlo, cotejar ámbito, vencimiento y rol. Si el inventario real difiere del ensayado, revisar la deriva y conservar las prohibiciones de borrado.

[Roles personalizados de Atlas](https://www.mongodb.com/docs/atlas/security-add-mongodb-roles/) · [Usuarios temporales y alcance por clúster](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/)

| Recurso en `lauril_ecommerce` | Acciones |
|---|---|
| Toda la base, con colección vacía en el recurso | `LIST_COLLECTIONS`, `LIST_INDEXES` |
| `withdrawal_requests`, `withdrawal_activities` | `CREATE_COLLECTION`, `CREATE_INDEX` |
| `product_variants`, `customer_addresses`, `carts`, `orders`, `payment_attempts`, `payment_refunds`, `inventory_movements` | `CREATE_INDEX` |
| `sequences`, `permissions` | `FIND`, `INSERT`, `UPDATE` |
| `roles`, `role_permissions` | `FIND`, `INSERT` |
| `orders`, `payment_attempts`, `payment_refunds`, `payment_events` | `FIND` para la comprobación local del corte y de la identidad |

La operación de lectura de identidad usa el estado de la propia conexión. Las acciones de borrado, modificación de opciones de colección, renombre y privilegios globales quedan fuera del rol. Si Atlas exige una acción adicional o el usuario acotado encuentra una diferencia operativa, detener y revisar la causa antes de tocar producción.

Preparar la carpeta privada y la copia del entorno. Confirmar previamente que `.env` es la fuente efectiva, tanto para PM2 como para los dos servicios. Si existen overrides, `.env.production*`, `EnvironmentFile`, secretos del shell u otras fuentes, inventariar y reproducir sus valores efectivos en privado antes de usar este bloque. Respaldar la definición de arranque de PM2, el vhost efectivo, unidades y drop-ins propios, y otros archivos ignorados requeridos, con permisos `0700`/`0600`. Conservar checkout, `.next`, `node_modules` y Node anteriores en sus rutas. Revisar el contenido operativo sin imprimir archivos de configuración o entornos.

```bash
EXP=lauril-expire-orders
REC=lauril-reconcile-payments
APP=lauril-ecommerce
PM2=$(type -P pm2)
PMROOT=${PM2_HOME:-/root/.pm2}
test -S "$PMROOT/rpc.sock"
test -f "$OLD/.env"
test ! -L "$OLD/.env"
test -f "$RUN/previous.env"
cmp -s "$OLD/.env" "$RUN/previous.env"
sha256sum --status -c "$RUN/rollback.sha256"
systemctl is-enabled --quiet pm2-root.service
pm_id() { env -i HOME=/root PM2_HOME="$PMROOT" PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" "$PM2" "$@"; }
pm_id pid "$APP"
for job in "$EXP" "$REC"; do
  systemctl show "$job.service" -p FragmentPath -p DropInPaths -p User -p WorkingDirectory -p ActiveState -p Result
  systemctl show "$job.timer" -p LoadState -p ActiveState -p UnitFileState -p NextElapseUSecRealtime
done
```

Ingresar las dos URI por prompt oculto. `RUN` es un directorio privado nuevo. El runtime de ambos releases y los dos jobs usará el mismo archivo, publicado mediante renombre; mantenimiento tiene su propio archivo y se invoca únicamente en los bloques que lo indican. La comprobación de URI siguiente es local y solo valida identidad esperada, host y base. Se mantiene la evidencia de autenticación ya aprobada para v2.

```bash
cat > "$RUN/write-env.cjs" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
const [rel, source, target, user] = process.argv.slice(2);
try {
  const parse = require(path.join(rel, 'node_modules/dotenv')).parse;
  const original = fs.readFileSync(source, 'utf8');
  const raw = fs.readFileSync(0, 'utf8').trim();
  if (!raw || /[\s'"`#]/u.test(raw)) throw Error();
  const prior = new URL(parse(original).MONGODB_URI);
  const uri = new URL(raw);
  if (uri.protocol !== 'mongodb+srv:' || uri.host !== prior.host ||
      uri.pathname !== '/lauril_ecommerce' || prior.pathname !== uri.pathname ||
      decodeURIComponent(uri.username) !== user || !uri.password) throw Error();
  const line = /^\s*(?:export[ \t]+)?MONGODB_URI[ \t]*=[^\r\n]*$/gm;
  if ([...original.matchAll(line)].length !== 1) throw Error();
  const data = user === 'lauril_prod_maintenance' ? { MONGODB_URI: raw } : { ...parse(original), MONGODB_URI: raw };
  const body = user === 'lauril_prod_maintenance' ? `MONGODB_URI='${raw}'\n` :
    original.replace(line, () => `MONGODB_URI='${raw}'`);
  const parsed = parse(body);
  if (JSON.stringify(Object.entries(parsed).sort()) !== JSON.stringify(Object.entries(data).sort())) throw Error();
  fs.writeFileSync(`${target}.new`, body, { mode: 0o600, flag: 'wx' });
  fs.renameSync(`${target}.new`, target);
} catch {
  console.error('Configuración privada inválida. Revisar en el VPS.');
  process.exitCode = 1;
}
JS
private_env() {
  local credential
  IFS= read -rs -p "URI privada de $2: " credential
  printf '\n' >&2
  printf '%s' "$credential" | "$NODE" "$RUN/write-env.cjs" "$REL" "$RUN/previous.env" "$1" "$2"
}
private_env "$RUN/runtime.env" lauril_prod_runtime_v2
private_env "$RUN/maintenance.env" lauril_prod_maintenance
run_env() (
  config=$1; dir=$2; shift 2
  cd "$dir"
  env -i HOME=/root PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
    NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="$config" \
    "$NODE" --require "$dir/node_modules/dotenv/config.js" "$@"
)
```

Verificar la identidad temporal con `connectionStatus` y una lectura, sin hacer una escritura de prueba. Usar los logs de la sesión solo en privado.

```bash
cat > "$RUN/maintenance-check.cjs" <<'JS'
const { PrismaClient } = require(process.cwd() + '/src/generated/prisma/client');
const client = new PrismaClient();
(async () => {
  const info = await client.$runCommandRaw({ connectionStatus: 1 });
  const users = info.authInfo.authenticatedUsers;
  if (users.length !== 1 || users[0].user !== 'lauril_prod_maintenance') throw Error();
  await client.order.count();
  console.log('Identidad temporal autenticada. Lectura correcta.');
})().catch(() => { console.error('Falló la comprobación de mantenimiento.'); process.exitCode = 1; })
  .finally(() => client.$disconnect());
JS
run_env "$RUN/maintenance.env" "$REL" --import tsx "$RUN/maintenance-check.cjs"
```

## 3. Corte, drenaje y A1

Asignar `VHOST`, `PAUSE`, `RESTRICTED` y `PORT` al archivo real, a las dos copias privadas revisadas y al puerto productivo confirmado. La versión pausa debe rechazar todos los ingresos a Next, incluidos los autorizados, mientras dure el drenaje. Preservar modo/propietario del vhost. Usar la hora previa al reload como extremo inicial del intervalo a reconciliar, con un margen para solicitudes en curso. Probar desde fuera del acceso autorizado que la home, catálogo y rutas de checkout quedan detrás de la barrera, y que el POST sin firma al webhook recibe `503` durante la pausa. Comprobar también aliases y acceso directo desde una red externa. Usar la misma barrera durante el rollback.

```bash
: "${VHOST:?ruta efectiva del vhost}" "${PAUSE:?copia de pausa}" "${RESTRICTED:?copia restringida}" "${PORT:?puerto loopback confirmado}"
test -f "$VHOST"
test ! -L "$VHOST"
install -m 600 "$VHOST" "$RUN/nginx-original"
nginx_file() {
  local candidate=$1 fallback=$2 oldmode olduid oldgid file
  read -r oldmode olduid oldgid < <(stat -c '%a %u %g' "$VHOST")
  file=$(mktemp "$(dirname "$VHOST")/.lauril-vhost.XXXXXXXX") || return 1
  install -m "$oldmode" -o "$olduid" -g "$oldgid" "$candidate" "$file" && mv -T "$file" "$VHOST" || return 1
  if nginx -t && systemctl reload nginx; then return 0; fi
  install -m "$oldmode" -o "$olduid" -g "$oldgid" "$fallback" "$file" && mv -T "$file" "$VHOST" && nginx -t && systemctl reload nginx
  return 1
}
curl -fsSL --proto '=https' --proto-redir '=https' https://nodejs.org/dist/index.json -o "$RUN/node-index.json"
python3 -c 'import json,sys; r=next(x for x in json.load(open(sys.argv[1])) if x["version"].startswith("v22.")); sys.exit(0 if r["version"]=="v22.23.5" and r["security"] is True else 1)' "$RUN/node-index.json"
boot_matches() {
  local actual expected
  actual=$(cat /proc/sys/kernel/random/boot_id) &&
    expected=$(cat -- "$1") &&
    [[ -n "$actual" && "$actual" == "$expected" ]]
}
boot_matches "$RUN/mp-proof.boot-id"
sha256sum --status -c "$RUN/mp-proof.sha256"
cat /proc/sys/kernel/random/boot_id > "$RUN/cut-boot-id"
same_boot() { boot_matches "$RUN/cut-boot-id"; }
date -u +%FT%TZ
nginx_file "$PAUSE" "$RUN/nginx-original"
test "$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' -X POST https://tecnoclean.shop/api/payments/mercado-pago/webhook)" = 503
systemctl is-enabled --quiet "$EXP.timer"
systemctl is-enabled --quiet "$REC.timer"
systemctl disable --now "$EXP.timer" "$REC.timer"
deadline=$((SECONDS + 900))
for job in "$EXP" "$REC"; do
  while test "$(systemctl show "$job.service" -p ActiveState --value)" != inactive; do
    test "$(systemctl show "$job.service" -p ActiveState --value)" != failed
    test "$SECONDS" -lt "$deadline"
    sleep 3
  done
  test "$(systemctl show "$job.timer" -p ActiveState --value)" = inactive
  flock -n "/run/$job.lock" true
done
```

Con el perímetro cerrado, retirar acceso de operadores y esperar que terminen todos los requests admitidos antes del reload. Confirmar el drenaje de los workers anteriores del proxy **del vhost**, de las solicitudes directas de loopback y de cualquier otro escritor inventariado. Comprobar y registrar en UTC el corte de pedidos/pagos: en MongoDB y con GET de Mercado Pago/panel cruzar pedidos invitados vigentes, pedidos `PENDING_PAYMENT` y sus reservas, intentos `CREATED`, `PENDING` y `REQUIRES_REVIEW`, reembolsos `CREATED`, `SUBMITTED` y `REQUIRES_REVIEW`, eventos `RECEIVED`/`FAILED`, recursos sin correlación y pagos externos aún cobrables. Usar referencias privadas y publicar solo conteos. Posponer si quedan pedidos invitados sin tratamiento aprobado, pagos ambiguos, reservas que vencen en la ventana con un pago aún cobrable, o un reenvío podría disparar un reembolso real. Considerar también intentos ya vencidos/cancelados y aprobaciones externas pendientes de persistencia. Al fallar una guarda, recuperar con el release previo y la barrera comercial; conservar o reanudar el webhook firmado en cuanto el receptor esté listo y siempre con la política de reintentos.

Tomar este resumen de lectura antes del corte y después de drenar. `WINDOW_MINUTES` debe incluir el máximo de pausa y el margen acordado para recuperar. Revisar los casos individuales en privado con el panel. El conteo de intentos vinculados a pedidos sin reserva incluye casos históricos y requiere acotación durante el cruce, no una modificación masiva.

```bash
cat > "$RUN/payment-cut.cjs" <<'JS'
const { PrismaClient } = require(process.cwd() + '/src/generated/prisma/client');
const client = new PrismaClient();
const minutes = Number(process.argv[2]);
const now = new Date();
const end = new Date(now.getTime() + minutes * 60000);
const mp = { provider: 'MERCADO_PAGO' };
const unsettled = { in: ['CREATED', 'PENDING', 'REQUIRES_REVIEW'] };
const pendingOrder = { status: 'PENDING_PAYMENT' };
(async () => {
  if (!Number.isSafeInteger(minutes) || minutes <= 0) throw Error();
  const [pendingOrders, activeGuests, expirations, activeAttempts, activeWithoutReservation, openRefunds, openEvents] = await Promise.all([
    client.order.count({ where: pendingOrder }),
    client.order.count({ where: { ...pendingOrder, paymentExpiresAt: { gt: now },
      OR: [{ customerId: null }, { customerId: { isSet: false } }] } }),
    client.order.count({ where: { ...pendingOrder, paymentExpiresAt: { lte: end } } }),
    client.paymentAttempt.count({ where: { ...mp, status: unsettled } }),
    client.paymentAttempt.count({ where: { ...mp, status: { notIn: ['REFUNDED', 'PARTIALLY_REFUNDED'] }, order: { is: {
      OR: [{ status: 'CANCELLED' }, { ...pendingOrder, paymentExpiresAt: { lte: end } }, { reservationReleasedAt: { not: null } }],
    } } } }),
    client.paymentRefund.count({ where: { ...mp, status: { in: ['CREATED', 'SUBMITTED', 'REQUIRES_REVIEW'] } } }),
    client.paymentEvent.count({ where: { ...mp, processingStatus: { in: ['RECEIVED', 'FAILED'] } } }),
  ]);
  console.log(JSON.stringify({ at: now, end, pendingOrders, activeGuests, expirations, activeAttempts, activeWithoutReservation, openRefunds, openEvents }));
})().catch(() => { console.error('Falló la lectura del corte.'); process.exitCode = 1; })
  .finally(() => client.$disconnect());
JS
run_env "$RUN/maintenance.env" "$REL" --import tsx "$RUN/payment-cut.cjs" "${WINDOW_MINUTES:?duración máxima y margen de recuperación}"
```

```bash
# Solo después de confirmar fuera del script el drenaje y el corte de pagos.
same_boot
pm_id stop "$APP"
test -z "$(ss -Hln "sport = :$PORT")"
for job in "$EXP" "$REC"; do
  test "$(systemctl show "$job.timer" -p ActiveState --value)" = inactive
  test "$(systemctl show "$job.service" -p ActiveState --value)" = inactive
  flock -n "/run/$job.lock" true
done
date -u +%FT%TZ
```

Antes de iniciar A1, confirmar que Nginx mantiene la pausa en disco, que ambos timers quedaron deshabilitados y que no hay consumidores directos al loopback en actividad. Si el VPS reinicia durante la ventana, A1 o una escritura de esquema en curso quedan bajo revisión. Mantener el perímetro de pausa y revalidar procesos y estado de la base antes de retomar.

En Windows, con el origen inmóvil y la identidad lectora A1 ya configurada. Registrar el `run-*`, objeto remoto, bytes, SHA-256 y resultado. La verificación exige inventario estable, copia cifrada en Drive y descarga verificada. El operador ingresa `RESPALDAR LAURIL` y el desbloqueo de Rclone si el flujo lo pide. Si se realiza el ensayo de restauración aprobado, ingresar `RESTAURAR EN LOCAL` únicamente para el destino local aislado de A1.

```powershell
Set-Location 'D:\PROYECTOS\ecommerce-lauril'
$env:BACKUP_CONSISTENCY_MODE = 'writes_paused'
try {
    npm run backup:manual
    if ($LASTEXITCODE -ne 0) { throw 'A1 falló. Mantener cerrada la ventana de escritura.' }
} finally {
    Remove-Item Env:BACKUP_CONSISTENCY_MODE -ErrorAction SilentlyContinue
}
```

`integrity_verified / restore_pending` acredita la integridad de esa copia. La recuperabilidad se apoya en la evidencia aislada A1 ya aprobada; exigir `restore_verified / complete` si se ensaya esta copia con el destino habilitado. Ver instrucciones y estados en [A1 en el commit aprobado](https://github.com/EmJoHig/ecommerce-lauril/blob/e96929b84753880d737810330fa8b3e999ac1981/docs/OPERATIONS.md#a11-respaldo-manual-desde-windows-con-google-drive).

## 4. Autorizar la escritura. Schema, índices y permisos

El diff de los dos commits añade `withdrawal_requests`, `withdrawal_activities`, sus índices y campos fiscales opcionales en `store_settings`. El script de índices parciales coincide en los dos commits. La sincronización transaccional requiere `ADMIN` y `admin.access` existentes, agrega los permisos al administrador y configura el rol `WITHDRAWAL_OPERATOR`. Aborta al detectar permisos inesperados en ese rol. El ensayo local ya comprobó los dos scripts y sus efectos. Si Prisma intenta quitar o recrear índices, detener aunque el CLI no pida `--accept-data-loss`. Alinear el inventario productivo previo con el inventario local y resolver las diferencias antes de escribir. El inventario usa `mongosh` porque Prisma 6 puede fallar al decodificar el operador `$type` dentro de un filtro parcial. Confirmar la disponibilidad de `mongosh` en el VPS antes del corte. [Comportamiento de Prisma db push](https://www.prisma.io/docs/orm/v6/prisma-migrate/workflows/prototyping-your-schema)

```bash
MONGOSH=$(type -P mongosh)
test -x "$MONGOSH"
cat > "$RUN/indexes.mongosh.js" <<'JS'
try {
  const target = new Mongo(process.env.MONGODB_URI).getDB('lauril_ecommerce');
  const entries = target.getCollectionInfos().sort((a,b) => a.name.localeCompare(b.name));
  const result = {};
  for (const entry of entries) {
    if (entry.type !== 'collection' || entry.name.startsWith('system.')) continue;
    result[entry.name] = target.getCollection(entry.name).getIndexes()
      .map(({ ns, ...index }) => index).sort((a,b) => a.name.localeCompare(b.name));
  }
  print(EJSON.stringify(result, { relaxed: true }));
} catch {
  quit(2);
}
JS
cat > "$RUN/indexes.cjs" <<'JS'
const { spawnSync } = require('node:child_process');
const [shell, script] = process.argv.slice(2);
try {
  const result = spawnSync(shell, ['--nodb', '--quiet', '--file', script], {
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0) throw Error();
  const indexes = JSON.parse(result.stdout);
  if (!indexes || !Array.isArray(indexes.orders)) throw Error();
  console.log(JSON.stringify(indexes));
} catch {
  console.error('No se pudo inventariar los índices.');
  process.exitCode = 1;
}
JS
indexes() { run_env "$RUN/maintenance.env" "$REL" "$RUN/indexes.cjs" "$MONGOSH" "$RUN/indexes.mongosh.js"; }
indexes > "$RUN/indexes.before.json"
```

Comparar `indexes.before.json` con `indexes-runbook-baseline.json` del directorio local del ensayo `%TEMP%\lauril-mongo-rehearsal-20261201`. El archivo sintético contiene solo definiciones de índices. El SHA-256 de referencia es `8386da38f3ad94f6376d6711c303524aa9302517fd38ec9e10483810059ddaca`. Confirmar que A1 pasó y que los escritores siguen fuera antes de autorizar los dos comandos juntos. Preservar el código de salida y retener el log en el VPS.

```bash
same_boot
run_env "$RUN/maintenance.env" "$REL" "$NPM" run db:push >"$RUN/db-push.log" 2>&1 || { printf '%s\n' 'db:push falló. Revisar estado parcial en privado.' >&2; exit 1; }
indexes > "$RUN/indexes.after.json"
"$NODE" - "$RUN/indexes.before.json" "$RUN/indexes.after.json" <<'JS'
const fs = require('node:fs');
const [oldPath, newPath] = process.argv.slice(2);
const before = JSON.parse(fs.readFileSync(oldPath));
const after = JSON.parse(fs.readFileSync(newPath));
const expected = {
  withdrawal_requests: [ ['request_key'], ['code'], ['created_at'], ['status', 'created_at'], ['order_number'] ],
  withdrawal_activities: [ ['request_id', 'created_at'] ],
};
for (const [name, found] of Object.entries(before)) {
  if (!after[name] || found.some(i => !after[name].some(j => JSON.stringify(i) === JSON.stringify(j)))) {
    console.error('Cambió un índice previo.'); process.exit(1);
  }
}
for (const [name, keys] of Object.entries(expected)) {
  if (!after[name] || keys.some((key, n) => !after[name].some(i =>
    JSON.stringify(Object.keys(i.key)) === JSON.stringify(key) &&
    Object.values(i.key).every(value => value === 1) &&
    Boolean(i.unique) === (name === 'withdrawal_requests' && n < 2)))) {
    console.error('Falta un índice esperado.'); process.exit(1);
  }
}
JS
run_env "$RUN/maintenance.env" "$REL" "$NPM" run db:sync:withdrawal-permissions >"$RUN/permissions.log" 2>&1 || { printf '%s\n' 'La sincronización de permisos falló.' >&2; exit 1; }
```

Si `db:push` falla después de alguna escritura, repetir el inventario de lectura y comparar con el ensayo. Un éxito posterior requiere autorización para continuar desde ese estado identificado. Si falla permisos, verificar el resultado transaccional y las precondiciones. Mantener el esquema aditivo aplicado al ejecutar el rollback de código. No usar `db push` de la versión vieja ni ejecutar seed, reset o restore sobre producción.

## 5. Activar el release y el runtime común

La app y los jobs leen el mismo `runtime.env` atómico. Publicar las definiciones con los jobs y la app aún detenidos. El ejemplo conserva las locks y mantiene las opciones base de systemd efectivas, incluido el tratamiento del código 75 si está configurado. Revisar los drop-ins actuales y la prioridad del nuevo antes de usarlo. Conservar backups privados y evitar sobrescribir un drop-in con el mismo nombre. Para reemplazar alguna variable de PM2 o systemd que se haya documentado como necesaria, incluirla en el artefacto privado verificado antes del corte.

```bash
verify_db() {
  run_env "$RUN/runtime.env" "$1" "$NPM" run db:verify >"$RUN/$2-db-verify.log" 2>&1
}
verify_db "$REL" release
verify_db "$OLD" rollback
cat > "$RUN/check-permissions.cjs" <<'JS'
const { PrismaClient } = require(process.cwd() + '/src/generated/prisma/client');
const prisma = new PrismaClient();
(async () => {
  const allowed = ['admin.access', 'withdrawals.read', 'withdrawals.write'];
  for (const roleCode of ['ADMIN', 'WITHDRAWAL_OPERATOR']) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const links = await prisma.rolePermission.findMany({ where: { roleId: role.id }, select: { permissionId: true } });
    const codes = (await prisma.permission.findMany({ where: { id: { in: links.map(link => link.permissionId) } },
      select: { code: true } })).map(permission => permission.code);
    if (!allowed.every(code => codes.includes(code)) ||
        (roleCode === 'WITHDRAWAL_OPERATOR' && codes.length !== allowed.length)) throw Error();
  }
  console.log('Permisos de arrepentimiento verificados.');
})().catch(() => { console.error('Permisos de arrepentimiento inesperados.'); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
JS
run_env "$RUN/runtime.env" "$REL" --import tsx "$RUN/check-permissions.cjs"

# Arranque privado del artefacto anterior con el mismo control de egreso.
test -f "$RUN/mp-scope.py"
test -f "$RUN/mp-read-only.cjs"
test -f "$RUN/mp-allow.txt"
systemctl is-active --quiet lauril-mp-read-relay.service
guarded_app_pid() {
  local port=$1 name=$2 dir=$3 pid
  local -a pids
  mapfile -t pids < <(ss -Hlnpt "sport = :$port" | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u)
  test "${#pids[@]}" -eq 1 || return 1
  pid=${pids[0]}
  test "$(readlink -f "/proc/$pid/exe")" = "$NODE" || return 1
  test "$(readlink -f "/proc/$pid/cwd")" = "$(readlink -f "$dir")" || return 1
  grep -Eq "/lauril-financial-$name-[a-f0-9]{12}\.scope$" "/proc/$pid/cgroup" || return 1
  grep -zFxq -- "DOTENV_CONFIG_PATH=$RUN/runtime.env" "/proc/$pid/environ" || return 1
  printf '%s\n' "$pid"
}
: "${PROBE_PORT:?puerto loopback libre distinto del puerto productivo}"
test "$PROBE_PORT" != "$PORT"
test -z "$(ss -Hln "sport = :$PROBE_PORT")"
(
  cd "$OLD"
  exec env -i HOME=/root PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
    NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="$RUN/runtime.env" \
    /usr/bin/python3 "$RUN/mp-scope.py" probe "$RUN/mp-allow.txt" -- \
    "$NODE" --require "$RUN/mp-read-only.cjs" --require "$OLD/node_modules/dotenv/config.js" \
    "$OLD/node_modules/next/dist/bin/next" start --hostname 127.0.0.1 --port "$PROBE_PORT"
) >"$RUN/rollback-start.log" 2>&1 &
probe=$!
if ! curl --retry 10 --retry-connrefused --retry-delay 1 --max-time 3 -fsS \
  "http://127.0.0.1:$PROBE_PORT/api/health" >/dev/null; then
  kill "$probe" 2>/dev/null || true
  wait "$probe" 2>/dev/null || true
  printf '%s\n' 'Falló el arranque anterior con el entorno restringido.' >&2
  exit 1
fi
if ! guarded_app_pid "$PROBE_PORT" probe "$OLD" >/dev/null; then
  kill "$probe" 2>/dev/null || true
  wait "$probe" 2>/dev/null || true
  exit 1
fi
kill "$probe"
wait "$probe" 2>/dev/null || true
test -z "$(ss -Hln "sport = :$PROBE_PORT")"

write_jobs() {
  local dir=$1 config=$2 job script target stage scope_name
  for job in "$EXP" "$REC"; do
    case "$job" in
      "$EXP") script=expire-pending-orders.ts; scope_name=expire ;;
      "$REC") script=reconcile-payments.ts; scope_name=reconcile ;;
    esac
    target="/etc/systemd/system/$job.service.d"
    install -d -m 755 "$target" || return 1
    stage=$(mktemp "$target/.lauril.XXXXXXXX") || return 1
    cat > "$stage" <<EOF || return 1
[Service]
WorkingDirectory=$dir
ExecStart=
ExecStart=/usr/bin/flock -n -E 75 /run/$job.lock /usr/bin/env -i HOME=/root PATH=$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH=$config /usr/bin/python3 $RUN/mp-scope.py $scope_name $RUN/mp-allow.txt -- $NODE --require $RUN/mp-read-only.cjs --require $dir/node_modules/dotenv/config.js --import tsx $dir/scripts/$script
EOF
    chmod 644 "$stage" && mv -T "$stage" "$target/90-lauril-release.conf" || return 1
  done
  systemctl daemon-reload
}
start_app() {
  local dir=$1 config=$2 count
  count=$(pm_id jlist | "$NODE" -e 'const apps=JSON.parse(require("node:fs").readFileSync(0,"utf8")); const found=apps.filter(app=>app.name===process.argv[1]); if(found.some(app=>app.pm2_env.status!=="stopped")) process.exit(1); console.log(found.length)' "$APP") || return 1
  case "$count" in
    0) ;;
    1) pm_id delete "$APP" >"$RUN/pm2-delete.log" 2>&1 || return 1 ;;
    *) return 1 ;;
  esac
  env -i HOME=/root PM2_HOME="$PMROOT" PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
    NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="$config" \
    "$PM2" start "$RUN/mp-scope.py" --name "$APP" --cwd "$dir" --interpreter /usr/bin/python3 \
      -- app "$RUN/mp-allow.txt" -- "$NODE" --require "$RUN/mp-read-only.cjs" \
      --require "$dir/node_modules/dotenv/config.js" "$dir/node_modules/next/dist/bin/next" \
      start --hostname 127.0.0.1 --port "$PORT" >"$RUN/pm2-start.log" 2>&1
}
for job in "$EXP" "$REC"; do
  test ! -e "/etc/systemd/system/$job.service.d/90-lauril-release.conf"
done
write_jobs "$REL" "$RUN/runtime.env"
start_app "$REL" "$RUN/runtime.env"
curl --retry 10 --retry-connrefused --retry-delay 1 --max-time 3 -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null
guarded_app_pid "$PORT" app "$REL" >/dev/null
for job in "$EXP" "$REC"; do
  test "$(systemctl show "$job.service" -p WorkingDirectory --value)" = "$REL"
  systemctl show "$job.service" -p ExecStart --value | grep -Fq -- "$RUN/runtime.env"
  systemctl show "$job.service" -p ExecStart --value | grep -Fq -- "$NODE"
  systemctl show "$job.service" -p ExecStart --value | grep -Fq -- "$RUN/mp-scope.py"
done
```

Persistir el arranque en frío de **Lauril** en el mecanismo confirmado `pm2-root.service → resurrect`. El daemon y su unidad conservan su Node y su configuración. La entrada de Lauril debe declarar explícitamente el Node nuevo, checkout, puerto 3001, entorno privado y control de egreso. Antes de `pm_id save`, comparar en privado la otra entrada de `dump.pm2` con su definición efectiva, incluidos argumentos, entorno, directorio, intérprete, modo y opciones de arranque. Si hay deriva sin explicar, detener el guardado. Después, cotejar que la otra entrada conserva su configuración y que la entrada de Lauril coincide con el proceso y los drop-ins. Guardar las copias previas en `RUN`. Revisar también el fallback `dump.pm2.bak`: el arranque alternativo debe usar la definición segura de Lauril y preservar el resto. Si el backup todavía contiene la definición previa, sincronizarlo de forma atómica a partir del dump verificado, preservando permisos y propietario. No ejecutar `pm2 resurrect` ni reiniciar el daemon para comprobarlo. Mantener `RUN` disponible para las tres definiciones tras un reinicio.

Si PM2 borró la entrada y el arranque falló, `start_app` admite la definición ausente. Si la entrada existe, detenerla antes de aplicar el rollback. Verificar el estado del puerto antes de recrearla. Si se cerró Bash, abrir otra sesión, reconstruir las variables y funciones de los bloques sin repetir sus comandos de modificación y usar el `RUN` impreso en la preparación. Mantener el webhook en reintento mientras se recupera el control.

## 6. Reapertura del webhook, timers y validación final

Con los timers aún detenidos, comprobar de nuevo en modo lectura los recursos pendientes y el backlog de Mercado Pago. Antes del bloque de reapertura, confirmar el control de mutaciones de la sección [Mercado Pago](#mercado-pago-evidencia-y-recuperación) tanto para reenvíos manuales como para reintentos automáticos. Para eventos sin `id` top-level correlacionar por `x-request-id` cuando se conserve y por recurso, tópico y acción en el panel. Revisar múltiples entregas y su estado antes de declarar cobertura.

```bash
# Solo después de verificar el control L7 de la aplicación y ambos jobs.
same_boot
systemctl is-active --quiet lauril-mp-read-relay.service
nginx_file "$RESTRICTED" "$PAUSE"
hook=https://tecnoclean.shop/api/payments/mercado-pago/webhook
code() { curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$@"; }
if ! test "$(code -X POST "$hook")" = 401; then
  nginx_file "$PAUSE" "$RESTRICTED"
  printf '%s\n' 'El webhook no rechazó como se esperaba el POST sin firma.' >&2
  exit 1
fi
for route in / /productos /carrito /checkout /admin; do
  case "$(code "https://tecnoclean.shop$route")" in
    401|403) ;;
    *) nginx_file "$PAUSE" "$RESTRICTED"; printf 'Perímetro inesperado en %s\n' "$route" >&2; exit 1 ;;
  esac
done
```

El `401` del webhook debe provenir de la app por firma inválida. Confirmar contra loopback y descartar un desafío Basic Auth público en esa ruta. Desde una red sin acceso autorizado validar los demás paths efectivos, aliases y bloqueo del puerto directo. Desde un acceso autorizado validar home, catálogo, recursos de imágenes, administración, permisos de arrepentimientos, opciones de entrega y render de checkout sin confirmar. Evitar usar el health superficial como comprobación de DB: esa evidencia sale de `db:verify` y lecturas por los caminos normales. Revisar `db:verify`, el `BUILD_ID`, la definición efectiva, los logs recientes privados y el historial de Mercado Pago.

Una vez verificado el control de mutaciones, observar los reintentos que apliquen y reenviar desde el panel únicamente entregas legítimas revisadas, dentro del intervalo registrado. Cruzar cada entrega con `payment_events`, diferenciando `PROCESSED`, `IGNORED`, `RECEIVED` y `FAILED`. Una respuesta 2xx a un evento persistido pero sin correlación aún necesita seguimiento. Documentar el tratamiento de cada tópico de forma privada. Si no hubo eventos en la ventana, registrar cero entregas pendientes en el panel y las lecturas cruzadas de pedidos y pagos. No fabricar eventos reales para obtener evidencia. Repetir el cruce al final del siguiente intervalo de reintento que corresponda a las entregas pendientes.

Restablecer los timers que estaban activos, manteniendo el estado de habilitación previo. Sus próximas corridas normales proporcionan evidencia del runtime. Verificar servicio, resultado, próxima corrida, lock, checkpoint del conciliador y errores o casos pendientes. Si había timers inactivos, conservar ese estado hasta que el propietario autorice su activación. Los jobs operan sobre registros preexistentes; no crear fixtures ni forzar transiciones financieras.

```bash
# Ejecutar si el preflight confirmó ambos timers activos.
systemctl enable --now "$EXP.timer" "$REC.timer"
for job in "$EXP" "$REC"; do
  test "$(systemctl show "$job.timer" -p ActiveState --value)" = active
  systemctl is-enabled --quiet "$job.timer"
  systemctl list-timers --all "$job.timer" --no-pager
  systemctl show "$job.service" -p Result -p ExecMainStatus -p ExecMainExitTimestamp
  journalctl -u "$job.service" --since '-45 minutes' --no-pager >"$RUN/$job.journal"
done
```

## 7. Rollback y cierre de identidades

Si fallan el arranque, el perímetro, la DB, la recuperación del webhook o la verificación de jobs, activar el vhost **pausa**, parar los timers y drenar la app y los jobs como en el bloque 3. Si el ensayo y `verify_db "$OLD" rollback` pasaron con el schema vigente, volver al artefacto previo con la misma identidad restringida. Si el fallo ocurrió antes de DDL y de cambiar definiciones, se puede reanudar el proceso detenido con `pm_id restart "$APP"` como recuperación previa al cambio. Aplicar las guardas de cobertura del webhook y acceso comercial en ambos escenarios. Si falla la verificación del release anterior, mantener el tráfico comercial cerrado y el webhook en reintento mientras se resuelve el incidente.

```bash
# Con el vhost en pausa, app y timers detenidos y los jobs drenados.
verify_db "$OLD" rollback
write_jobs "$OLD" "$RUN/runtime.env"
start_app "$OLD" "$RUN/runtime.env"
curl --retry 10 --retry-connrefused --retry-delay 1 --max-time 3 -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null
guarded_app_pid "$PORT" app "$OLD" >/dev/null
```

Para terminar el rollback, volver a aplicar el bloque 6 sobre el release anterior, persistir su definición de arranque y registrar el estado. El rollback es de código y configuración. Conservar MongoDB y los eventos persistidos.

**Criterio de éxito.** SHA efectivo, Node 22.23.5, DB verificada, índice previo preservado, permisos nuevos verificados, app y dos jobs con la fuente privada nueva, arranque en frío configurado, timers y ejecuciones correctos, accesos públicos restringidos, webhook operativo y backlog cubierto, respaldo verificable y arranque de rollback probado. Conservar el entorno anterior bajo acceso privado para recuperación.

**Cierre en Atlas.** Para esta ventana, el [cierre de seguridad y credenciales de Atlas](#cierre-de-seguridad-y-credenciales-de-atlas) registra las cuentas ausentes, el saneamiento efectuado y el alcance de la evidencia. En ventanas futuras, retirar la cuenta temporal al cerrar y cualquier archivo de entorno temporal que ya no sea necesario. La retirada de una cuenta productiva sustituida requiere autorización expresa e inventario de consumidores, incluidas configuraciones de arranque en frío, jobs, respaldos, CI y consumidores externos. Confirmar que el rollback utiliza la identidad vigente.

**Autorizaciones y entradas del propietario.** Un permiso para iniciar la ventana y crear la identidad temporal, otro punto de confirmación para las escrituras de DB después de A1, y confirmación de cierre de la identidad temporal. La autorización de ventana debe cubrir explícitamente el cambio de perímetro, configuración, arranque y vuelta atrás si una guarda falla. El propietario ingresa en privado las dos URI y la contraseña de Rclone cuando corresponda. Usar el panel de Mercado Pago para confirmar cobertura y reenviar solo si la recuperación automática deja pendientes. Cualquier retiro del usuario global anterior queda reservado para una autorización posterior.
