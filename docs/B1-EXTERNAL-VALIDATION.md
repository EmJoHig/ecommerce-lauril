# B1 — procedimiento externo consolidado

## Estado vigente: cerrado operativamente sólo en staging — 01/12/2026

El titular aprobó definitivamente REG-08 y B1 con la
[matriz final de aceptación](B1-PAYMENT-STATUS.md#cierre-operativo-definitivo-en-staging).
Release efectivo 55159a5; conciliador y expirador permanentes activos. Se
comprobaron dos ejecuciones automáticas y recurrencia fin→inicio de 601,200662 s,
lock, checkpoint y ausencia de nuevas devoluciones/claves/POST desde conciliación.
#10033 tiene cerrado el pendiente financiero; el 422 histórico conserva causa no
demostrada. #10021 y las excepciones 404/sin recurso mantienen seguimiento diario.
REG-03/04/07/10 conservan aceptación técnica/operativa con escenarios externos no
ejercitados. Este cierre no autoriza producción.

Los procedimientos siguientes son antecedentes preservados, no nuevas órdenes de
ejecución. El lote #10034 está finalizado: no crear otros pedidos ni repetir
pagos, reembolsos o ensayos aprobados para forzar escenarios excepcionales. La
exclusión absoluta histórica de #10021/#10033 fue levantada exclusivamente para
GET/CAS seguro; no habilita nuevos POST, claves ni confirmaciones manuales. No se
modifica el runner histórico ni se vuelve a programar. Operación vigente:
[OPERATIONS.md](OPERATIONS.md#reg-08--conciliador-permanente-de-staging-b1).

## Runner acotado implementado — antecedente del candidato consolidado

Este corte sustituye la propuesta anterior de runner aún inexistente. Autorización
actual: implementación y comprobación LOCAL; no publicación, VPS, despliegue,
activación, modificación remota ni operación financiera. Conserva todas las
aprobaciones/evidencias, especialmente REG-05/06; el FULL tras 422 sigue pendiente
sin inferir causa ni intervenir en #10033. #10021 también permanece excluido.

scripts/validate-b1-scoped-reconciliation.ts es CLI privado, sin ruta pública,
script npm de arranque ni importación por la aplicación. Usa el selector real de
Prisma restringido ANTES de ordenar/paginar, ReconcileMercadoPagoPayments y su
finalizador/UOW transaccional real. Sólo sigue un refund existente: no aprueba
pagos, no crea refunds, no procesa eventos ni modifica inventario/SALE. Permite
únicamente actualizar ese refund/intento y transicionar el pedido por reembolso.
Cada transacción/reintento relee identidad, número real, importe y huella; bloquea
pedidos protegidos aun si el manifest declara otro número. Cualquier acceso ajeno
aborta y revierte la transacción. Los fallos de alcance durante GET se propagan
como aborto, aunque el conciliador normal trate errores GET como recuperables.

El checkpoint es nuevo en memoria por invocación: no lee/escribe el global ni
reanuda otra corrida. El GET se restringe al único recurso ORDTST autorizado,
sin redirecciones, POST ni otros destinos. Un ID externo desconocido puede quedar
REQUIRES_REVIEW por correlación no demostrada; nunca se asocia sólo por importe.
Una ejecución sin candidato, con fallo o revisión no aprueba ninguna REG.

### Preparación privada y comando único por fase (NO ejecutar aún)

Desde el release real /root/ecommerce-lauril-staging/releases/<release>, el
propietario confirma Prueba de Lauril Ecommerce y exporta privadamente
B1_STAGING_APP_URL, B1_STAGING_MONGODB_URI y B1_STAGING_MP_ACCESS_TOKEN.
No dotenv implícito: exige host Atlas aprobado, base exacta staging, HTTPS de
staging, TLS seguro, release de staging, código rastreado limpio y HEAD exacto.
NODE_ENV=production en staging no certifica entorno ni procedencia del token.
El propietario debe confirmar esas identidades, sin compartir credenciales.

Manifest privado, modo 0600, por corrida, reemplazando todos los placeholders:

~~~json
{
  "mode": "reconcile-scoped",
  "approval": "REEMPLAZAR_AUTORIZACION_EXPRESA",
  "runId": "REEMPLAZAR_UUID",
  "application": "Lauril Ecommerce",
  "environment": "staging-test",
  "testCredentialsAndUnchangedWebhooksConfirmed": true,
  "database": "lauril_ecommerce_staging",
  "appUrl": "https://staging.tecnoclean.shop",
  "mongoHost": "REEMPLAZAR_HOST_ATLAS_APROBADO.mongodb.net",
  "sourceHead": "REEMPLAZAR_HEAD_FINAL_40_HEX",
  "expiresAt": "REEMPLAZAR_UTC_MAXIMO_24_HORAS",
  "allowlist": [{
    "orderId": "REEMPLAZAR_UUID",
    "orderNumber": "REEMPLAZAR_NUMERO_NO_PROTEGIDO",
    "attemptId": "REEMPLAZAR_UUID",
    "attemptNumber": 1,
    "resourceId": "ORDTST_REEMPLAZAR_SIN_GUIONES",
    "totalInCents": "REEMPLAZAR_CENTAVOS_ENTEROS",
    "refundId": "REEMPLAZAR_UUID",
    "refundInCents": "REEMPLAZAR_CENTAVOS_ENTEROS",
    "keySha256": "REEMPLAZAR_HUELLA_64_HEX",
    "providerRefundId": "REEMPLAZAR_ID_CONOCIDO_O_NULL_JSON"
  }]
}
~~~

Tomar los identificadores y huella de una captura observe ya autorizada del
fixture, sin copiar la clave completa ni correlacionar por importe/horario.
El manifest no concede autorización por sí mismo; debe vincularse con la decisión
expresa del propietario. La lista admite exactamente UN fixture y rechaza ambos
números protegidos. No usar fixtures/seed del laboratorio contra staging.

~~~sh
node node_modules/tsx/dist/cli.mjs scripts/validate-b1-scoped-reconciliation.ts /ruta/privada/manifest.json /ruta/privada/evidencia-nueva.json
~~~

Output creado exclusivamente, modo 0600: no reutilizar archivo ni runId. Captura
baseline, GET, resultados por intento, checkpoint propio y estado final, incluidos
metadatos de eventos del recurso para cotejar intervalos. No contiene cuerpos,
credenciales, datos personales ni claves completas. Exit 1 exige preservar y
revisar: no reintentar automáticamente. Tras confirmación completa, el fixture
ya no tiene solicitud abierta: no programar recurrencia indiscriminada.

### Secuencia integrada mínima y límites de fixture compartido

1. Una sola prelectura agrupada: release/entorno de staging, procedencia de Prueba,
   fixture/stock dedicados, identidades y saldo. Preferir fixture existente apto y
   autorizado. Si no existe, proponer un solo pedido/pago de Prueba nuevo, con dos
   devoluciones de su saldo; importes y operaciones requieren autorización aparte.
   No repetir índices/explain, REG-05 ni ramas aceptadas de REG-06.
2. REG-03 + REG-10: primera devolución con ID inequívoco, pendiente local sin
   webhook recuperador. Tras gracia natural, una invocación acotada y su artefacto
   verifican confirmación, saldo, inventario y ausencia de nuevo POST. Si webhook
   ya confirmó, no alterar estados ni generar otra operación para forzar la rama.
3. REG-04 + parte operativa REG-08: segunda devolución del saldo del MISMO pedido
   puede usar ejecución programada del runner y notificación auténtica concurrente.
   Exige solicitud todavía elegible y solapamiento acreditado; no basta secuencia
   manual. REG-03 sin webhook y REG-04 con webhook concurrente no se prometen sobre
   la misma fase terminal. Cada solicitud requiere su propio manifest/captura.
4. REG-07 sólo se comparte si ocurre naturalmente un timeout del envío financiero
   y hay correlación inequívoca. Este runner no envía ni provoca ese timeout; un
   timeout GET o una respuesta 422 no lo acreditan. Sin ID mantiene revisión.
   Si queda incierto y bloquea el saldo, no continuar con otra devolución; puede
   requerir fixture aparte y nueva autorización. No garantizar cierre con un pedido.

Para REG-08 el propietario podrá, con autorización posterior, programar UNA
invocación mediante unidad/timer transitorios exclusivos de staging: mismo
comando, WorkingDirectory del release exacto, EnvironmentFile privado, UMask=0077,
Type=oneshot, KillMode=control-group, timeout 240 s, inicio a cinco minutos y
flock --verbose -n -E 75 /run/lauril-staging-b1-reconcile-fixture.lock.
No usar el servicio global preparado: sigue fuera de alcance. La omisión 75 sólo
acredita lock ocupado, no conciliación. Reunir configuración/estado, adquisición
del lock, primera ejecución programada, JSON y logs de todos los procesos en una
captura; cotejar webhook por recurso e intervalos sin otras consultas manuales si
los artefactos ya contienen los datos. No retrasar/reinyectar webhooks para forzarla.
Una corrida transitoria no prueba recurrencia cada diez minutos ni el servicio
GLOBAL: esos criterios operativos conservan su pendiente y autorización separados.
Detener ante alcance, saldo o identidad discordante; preservar estado/logs. Una
reversión operativa futura detiene sólo la unidad/timer transitorios propios,
sin editar MongoDB, checkpoint global ni revertir confirmaciones financieras.


## Corte vigente — incorporación consolidada, 30/11/2026

El propietario aceptó las correcciones y las diez pruebas locales. Se preparan
commits locales en b1-integration para un único despliegue posterior; no hay
push, despliegue, activación ni operación financiera autorizados por este corte.
Esta sección prevalece sobre las propuestas históricas inferiores: #10021 y
#10033 están excluidos de observación/recuperación/operación y no se reutilizan.
REG-05 y las evidencias aceptadas de REG-06 se conservan sin repetirlas.

### Compatibilidad y alcance revisados

Base local y último release de staging acreditado: 8fde510a3260036d9ad403ddba9a762a4b5fa1ac
(b1-8fde510, PM2 lauril-staging-b1). Compatibilidad estática respecto de esa
base: sin cambios de schema, índices, dependencias, variables obligatorias,
contratos financieros ni configuración de despliegue. Código funcional nuevo:
sólo mensaje de reserva y campos sanitizados de trazabilidad. REG-03/04/07/10
reutilizan la lógica de negocio existente; se incorpora selección múltiple del
laboratorio, pruebas y evidencia local. El paquete REG-08 es inerte hasta su
instalación y activación separadas. Node 22.23.2 documentado en staging admite
las APIs del lanzador. No se hizo acceso remoto ni se afirma el estado actual
del VPS: antes de desplegar, el propietario debe comprobar que la base/release
no cambió y ejecutar el build normal/CI del candidato. No repetir los diez casos
aceptados si el código validado no cambia.

### Aislamiento mínimo propuesto

Primero reutilizar validate-b1-staging.ts en observe/recover con manifest de un
único fixture permitido: pedido/intento/recurso/refund/importe/huella, revisión y
vencimiento exactos. Su transporte bloquea POST y otros recursos; recover exige
SUBMITTED e ID externo conocido, aplica el finalizador real/CAS y no usa el
selector ni checkpoint global. No introducir exclusiones por número de pedido
en negocio ni cambiar estados/fechas. Preferir un recurso de Prueba ya elegible
no protegido; si no existe, proponer un solo pedido dedicado con variante y stock
propios, usando los flujos normales, sujeto a autorización financiera expresa.
No ejecutar contra staging los fixtures del laboratorio local ni copiar pedidos.

Para probar el bucle real ReconcileMercadoPagoPayments sin alcance global,
la alternativa mínima es un adaptador transitorio del instrumento de validación:
lista positiva del único fixture, gateway GET-only y checkpoint exclusivo en
memoria de la corrida, reutilizando los contratos y el patrón del laboratorio.
Debe comprobar identidad, elegibilidad y gracia antes de devolver el candidato;
fallar antes de escribir ante desacuerdo. No modificar el selector productivo ni
el checkpoint compartido. Este modo NO existe todavía en el instrumento y NO
forma parte del paquete listo: requiere implementación y pruebas dirigidas antes
de incluirlo en el mismo despliegue si se elige esta alternativa. recover actual
no acredita ese bucle ni su scheduler. Se evita así otra base, aplicación o
credenciales, sin simular Mercado Pago ni la entrega de webhooks.

El servicio global preparado permanece deshabilitado: con el alcance actual no
puede activarse de forma segura si selecciona pedidos protegidos. El ensayo
acotado no aprueba automáticamente su operación global. La comprobación de
systemd/flock y primera corrida programada deberá usar el runner acotado ya
validado, con unidad/lock de ensayo separados, o esperar una autorización de
alcance compatible con el job global. No simular esto con exit 0 ni un job vacío.

### Un solo lote integrado propuesto, sin ejecución autorizada

- Una prelectura del release/entorno, identidad del fixture y alcance; una captura
  conjunta de unidades/logs. Conservar índices/explain aprobados, sin repetirlos.
- Sobre el mismo fixture: UI/OBS-16 cuando su estado lo permita, una operación de
  Prueba autorizada y su única devolución. observe puede capturar hasta veinte
  muestras, cada treinta segundos, en un comando por fase/recurso; no agregar
  consultas mongosh manuales entre pasos si el artefacto ya contiene los datos.
- Si queda SUBMITTED con ID conocido durante la gracia natural: recuperar por
  GET/CAS para REG-03 y REG-10; si coincide con webhook auténtico y hay intervalos
  correlacionados, evaluar REG-04. Para exigir carrera con el bucle del job,
  usar únicamente el runner acotado propuesto después de implementarlo/validarlo.
- REG-07 sólo se acredita con timeout real y correlación suficiente. No forzarlo
  sobre la operación financiera ni crear otro pedido para perseguirlo. Sin ID,
  conservar revisión; si no ocurre, queda pendiente sin nueva aprobación.
- REG-08: combinar verify, inspección de unidad/lock y primera corrida programada
  segura con el lote anterior cuando exista el runner acotado. REG-10 reutiliza
  esa evidencia y los responsables/escalamiento aceptados. No repetir REG-05/06.

El FULL pendiente de REG-06 tras 422 unprocessable_content no puede completarse
sin intervenir en #10033: conserva su pendiente y requerirá autorización específica
o decisión expresa de alcance. No inferir causa del 422. Detener ante identidad,
saldo, entorno, referencia o alcance incierto; preservar artefactos sin reenviar.
El propietario ejecuta todo paso VPS; no se autoriza ahora ninguno de estos pasos.


Preparación del 30/11/2026. Sustituye las propuestas externas anteriores que exigían otra aplicación o una ventana artificial sin webhook. Sólo **Lauril Ecommerce**, Prueba en staging y Producción en producción; Tecnoclean Ecommerce excluida. No cambia criterios ni autoriza ejecución.

## Ejecución y evidencia únicas

El propietario ejecuta el paquete desde el directorio del release **de staging** verificado. `/root/ecommerce-lauril` es el directorio documentado del servicio; no asumir que identifica staging sin comprobarlo. Codex no accede al VPS: AGENTS.md reserva ese acceso al propietario. No cambiar servicios, timers, credenciales ni webhooks para preparar el ensayo. Si el commit nuevo no está disponible allí, su incorporación a staging requiere aprobación separada dentro de la autorización agrupada; nunca ejecutar estos comandos contra producción.

Prerequisitos: Node/tsx y Prisma ya disponibles, `mongosh` para audit, conexión privada a la base exacta aprobada; usuario de sólo lectura para audit/observe, usuario existente de la aplicación sólo para recover autorizado. No crear usuarios ni abrir redes automáticamente. El script no carga dotenv. Inyectar privadamente `B1_STAGING_MONGODB_URI` y, sólo para observe/recover, `B1_STAGING_MP_ACCESS_TOKEN`. No copiar valores al chat, manifest, argumentos ni logs. El token debe proceder de Prueba, confirmado por el propietario; el script no puede acreditar por sí mismo su procedencia. Limpiar estas variables en la sesión privada al terminar.

Crear un único manifest privado por recurso/fase y conservarlo junto con la autorización. Ejemplo **no aprobado** (reemplazar revisión, aprobación, vencimiento UTC y base exacta; `approval` identifica la autorización expresa recibida, no es una credencial):

```json
{
  "approval": "PENDIENTE-AUTORIZACION",
  "application": "Lauril Ecommerce",
  "environment": "staging-test",
  "testCredentialsAndUnchangedWebhooksConfirmed": true,
  "database": "REEMPLAZAR_BASE_STAGING",
  "sourceHead": "REEMPLAZAR_SHA_DE_40_CARACTERES",
  "expiresAt": "REEMPLAZAR_UTC_MAXIMO_24_HORAS",
  "mode": "audit",
  "maxQueryMs": 2000,
  "samples": 1
}
```

Un solo comando por fase, en ese release, con rutas privadas absolutas del manifest y un archivo JSON nuevo (no reutilizar salidas):

```sh
node node_modules/tsx/dist/cli.mjs scripts/validate-b1-staging.ts /ruta/privada/b1-autorizado.json /ruta/privada/b1-evidencia.json
```

Salida `captured` significa **captura terminada**, nunca regresión aprobada. `stopped`/exit 1 exige preservar archivo y recursos y resolver el desacuerdo antes de continuar; no reintentar automáticamente. No hay cleanup remoto ni rollback financiero: observación no escribe y una confirmación financiera válida no debe deshacerse manualmente. Las evidencias no incluyen URI/token/body/checkout URL/PII; contienen IDs operativos, importes, hashes y horas, por lo que su carpeta debe seguir siendo privada. Compartir sólo el paquete revisado y sanitizado.

## Orden de ejecución

1. **REG-08, sin dinero:** aprobar lectura de la base y del registro operativo del scheduler. `audit` lee checkpoint sin crearlo, ejecuta una página de 25 candidatos del selector real de Prisma con su filtro relacional, y un explain executionStats de esa misma agregación, con maxTimeMS de 2000 ms. Devuelve metadatos de índices, volumen estimado y estadísticas permitidas; detiene ante índices esenciales ausentes o latencia superior al límite. No crea carga, índices ni locks. El volumen observado no representa automáticamente producción. Aprobar antes de medir: volumen actual, sin carga sintética, umbral de latencia de 2 s por consulta (Prisma se evalúa al retornar; sólo explain tiene límite servidor); evaluar luego plan y representatividad sin inventar un umbral aprobado. Conservar del propietario el estado/configuración existentes de timer, flock y sus registros de ejecución concurrente; sin iniciar ni cambiar el job. No usar el explain histórico anterior al filtro relacional de refunds.
2. **Prelectura de #10021:** completar target del manifest con la identidad verificada del intento/recurso/total original. `observe`, `samples: 1` obtiene saldo, solicitudes, historial, SALE, inventario, auditorías y eventos del recurso exacto; GET externo correlacionado por referencia, moneda e importe. No consume el pedido. Si no se conocen sus IDs/total, el propietario los toma de su evidencia privada/backoffice existente; no adivinarlos ni explorar otros pedidos.
3. **REG-05 + REG-04 + REG-10, mismo #10021:** sólo después de autorización financiera específica, si sigue pagado íntegramente de Prueba, total/saldo **450000 centavos ARS**, una transacción inequívoca y ningún refund previo/activo/revisión. Si difiere, detener y revisar importes antes de operar. Iniciar `observe`, `samples: 20` en segundo plano mediante la sesión privada habitual del propietario (hasta 9,5 minutos, 20 GET; no automatiza cobros). En el backoffice autorizado efectuar PARTIAL 100000, esperar confirmación; PARTIAL 150000, esperar; FULL del saldo 200000. Antes del segundo parcial usar formulario abierto con saldo anterior: debe rechazarse sin otro POST. No repetir un envío pendiente ni hacer doble clic deliberado hasta verificar que no abre otra operación. Un evento auténtico y un ciclo **ya programado** del job pueden acreditar REG-04 sólo si sus intervalos se superponen y quedan correlacionados. No ejecutar el reconciliador global para provocar la carrera. Una secuencia sin carrera sirve para REG-05, no para REG-04. El intento de doble clic concurrente sólo se acredita con evidencia propia segura, no por un reenvío secuencial.
4. **REG-06:** hasta dos pedidos nuevos de Prueba, 450000 centavos ARS cada uno, misma aplicación. Una rama acredita antes de expirar: una SALE, expirador normal no cancela ni reembolsa; otra conserva checkout y espera expiración natural antes de intentar el recorrido de Prueba admitido por el proveedor: CANCELLED, reserva liberada, cero SALE y una sola operación FULL por 450000. No cambiar reloj/reservas/estados ni configuración del proveedor. Si el checkout expirado no permite pagar, no crear más pedidos ni buscar otro cobro para forzar la rama. Reutilizar evidencia previa válida para cualquier rama ya demostrada. Cada pedido puede usar el mismo comando observe con su target. La limpieza del pago acreditado primero, si se aprueba, será un FULL de su saldo mediante backoffice, sin restock automático.
5. **REG-03/07, sólo oportunidad natural:** si una solicitud queda SUBMITTED con ID de refund inequívoco y el GET la confirma processed tras la gracia de cinco minutos, preparar `recover` del MISMO target añadiendo `refundId`, `providerRefundId`, `refundInCents` y `keySha256` exactos del JSON previo. El manifest debe vincular esa solicitud y sus importes con la autorización financiera del lote: sólo #10021 y los dos pedidos de REG-06 expresamente autorizados. La aprobación de observación por sí sola no habilita recuperación. El comando guarda baseline antes de intervenir, permite exclusivamente GET a ese recurso y llama al finalizador real con CAS de updatedAt/refundFollowup; no crea otro refund ni escribe checkpoint global. Verifica misma identidad/huella, CONFIRMED, inventario/SALE/auditorías intactos. Si el webhook ganó o aparece revisión, detiene sin otro POST. No garantiza que una ventana breve pueda recuperarse. Para observar REG-04 se usan eventos/job auténticos o esta recuperación acotada autorizada, sin retardar ni interceptar notificaciones. #10031 excluido de toda operación.
6. **REG-10/cierre:** responsable propuesto: propietario; control diario de solicitudes abiertas y fallos/revisión del job; escalamiento antes de otro envío cuando falte ID, haya 404, timeout, saldo discordante o ausencia de confirmación durante 24 h. Cierre sólo tras una lectura externa y local consistente y aceptación funcional del propietario. Reutilizar el paquete de las operaciones anteriores. REG-07 sin ID requiere revisión humana con evidencia inequívoca; no correlacionar sólo por importe, fabricar timeout, reenviar ni editar MongoDB. Si REG-03/04/06/07 no ocurren, siguen pendientes y el propietario debe decidir resolverlas, postergarlas expresamente o mantenerlas bloqueantes.

El adaptador emite `payment.provider_http` por dispatch/response/failed con requestId aleatorio, operación, método, huellas SHA256 de recurso/clave y estado HTTP; sin URL, headers, body ni datos del comprador. Conservar íntegro el tramo de logs de **todos los procesos** del release y los eventos/auditorías correlacionados. Contar dispatch de refund por huella de clave (no sumar response como otro POST). Esto demuestra intentos de transporte de los procesos capturados, no entrega garantizada al proveedor; timeout/crash puede dejar resultado incierto. Un hueco de logs impide afirmar cero POST adicional. El ledger del comando sólo cubre sus GET. La captura no declara automáticamente carreras, firma/entrega webhook, ausencia de duplicados financieros ni aceptación de rendimiento.

## Autorización agrupada propuesta

- Aplicar **sólo a staging** el commit preparado y sus logs/scripts; ejecución técnica y acceso VPS a cargo del propietario, sin push/merge/deploy automático ni cambios de aplicación/webhooks. Confirmar release/directorio/base y procedencia de Prueba sin compartir secretos. Reversión de código por el procedimiento existente del propietario sólo si es compatible con las operaciones ya abiertas; preservar logs/identidades.
- REG-08: lectura de índices/checkpoint/volumen y registro del scheduler; una página 25 + su explain, umbral 2 s y maxTimeMS del explain, sin carga sintética ni escrituras. Aceptar ese presupuesto de medición, no el resultado de rendimiento por anticipado.
- #10021: prelectura y observación; únicamente si saldo/total íntegros de Prueba son ARS 4500, hasta tres refunds de ARS 1000 + 1500 + 2000, total máximo ARS 4500. Sin nuevo pago/stock ni uso de #10031. Si no cumple, sólo prelectura y nueva decisión sobre la secuencia.
- REG-06: máximo dos pedidos y dos pagos de Prueba de ARS 4500 (ARS 9000 total); auto-FULL de la rama tardía hasta ARS 4500 y FULL de limpieza de la otra hasta ARS 4500. Devoluciones máximas del lote completo incluyendo #10021: ARS 13500. No dinero productivo. No pedidos adicionales para repetir intentos.
- REG-03/04/07: observación oportunista autorizada; recuperación GET/CAS exclusivamente de una solicitud conocida generada por las operaciones e importes de este lote autorizado (#10021 y los dos pedidos nuevos de REG-06). Antes de ejecutarla, vincular IDs/importe/huella del JSON con ese pedido y esa autorización; sin nuevo POST ni operación distinta. Una incidencia de cualquier otro recurso, incluido #10031, queda fuera y requiere otra decisión. Si se autoriza sólo observación, no ejecutar recover.
- Aprobar propietario como responsable del control diario/escalamiento de REG-10. Detención: entorno/identidad/importe discordante, múltiples transacciones, nuevo POST inesperado, duplicado, revisión, fallo GET, expiración no reproducible, stock/reserva incoherentes, falta de logs o criterios no demostrados. Preservar evidencia y recursos; sin limpieza financiera automática ni continuación ciega.

Bloqueantes reales: siete REG integradas pendientes y complementos de OBS-16 aún no contrastados; límites arquitectónicos de REG-03/07 y reproducibilidad REG-04/06; rendimiento/locks de staging y aceptación operativa; bloqueantes productivos históricos del expediente hasta aportar evidencia o decisión expresa (incluye casos inciertos y habilitación comercial). No se aprueba B1/producción mediante este procedimiento.

Los parches runtime históricos se prepararon localmente en este mismo cambio: brace-expansion 1.1.21/2.1.7 en las ramas de runtime y source-map-js 1.2.2. No corresponde seguir describiéndolos como pendientes de implementar; su incorporación al release y build siguen pendientes. Incluir en la aprobación de staging la compilación normal existente, con sus descargas de fuentes Google (fonts.googleapis.com/fonts.gstatic.com); no autoriza navegar otros servicios ni cambios productivos. Tooling/uuid conservan su clasificación previa. Las seis E2E públicas y complementos remotos históricos no se consideran aprobados por estas nuevas pruebas locales: al identificar su escenario exacto, sólo reutilizar datos/operaciones de este lote o pedir decisión si exceden sus recursos.
