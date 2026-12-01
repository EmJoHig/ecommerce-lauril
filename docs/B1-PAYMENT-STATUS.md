# B1 — cierre operativo en staging y evidencias de pagos

## Cierre operativo definitivo en staging

**Aprobado definitivamente por el titular el 01/12/2026.** Hito B1 cerrado
operativamente **exclusivamente en staging**, bajo las aceptaciones basadas en
riesgo y las excepciones de seguimiento indicadas aquí. No constituye aprobación,
autorización de despliegue ni habilitación comercial de producción. B2 y C1 no se
inician ni se modifican con este cierre.

Esta sección y la evidencia final prevalecen sobre las matrices, restricciones
y próximos pasos de la cronología histórica conservada más abajo. No deben
sumarse sus cortes antiguos ni interpretarse como validaciones nuevas pendientes
de staging. Tampoco corresponde equiparar aceptación técnica con prueba externa real.

### Matriz definitiva REG-01 a REG-10

| REG | Estado definitivo para B1 en staging | Evidencia y criterio de aceptación | Limitación conservada |
| --- | --- | --- | --- |
| REG-01 | Aprobada en el escenario integrado informado | PASOS 30–37 y evidencias previas de pago aprobado/reintento, conservadas sin repetir | Nuevo intento tras rechazo terminal sólo tiene la cobertura simulada previa; no ampliar la aprobación externa |
| REG-02 | Aprobada | PASOS 25B/26, clasificación created/null y controles de integridad previamente aprobados | Complementos históricos de OBS-16 se evalúan antes de producción; no inventar cobertura externa adicional |
| REG-03 | Aceptada para esta etapa por decisión explícita de riesgo | Laboratorio, fixtures y cobertura automatizada existentes; pruebas locales consolidadas aprobadas | Recuperación externa real sin webhook no ejercitada |
| REG-04 | Aceptada para esta etapa por decisión explícita de riesgo | Cobertura automatizada de concurrencia/CAS y ausencia de duplicación previamente aprobada | No se observó una carrera externa auténtica webhook/conciliación |
| REG-05 | Definitivamente aprobada | #10032: parciales acumulativos y FULL del saldo, inventario e integridad local, cotejo externo de los tres refunds procesados | No atribuirle concurrencia auténtica ni doble clic simultáneo no demostrados |
| REG-06 | Pendiente financiero de #10033 cerrado y cierre aceptado por el titular | Expiración/cancelación/liberación y cero SALE previos; GET del 01/12/2026 confirmó FULL de ARS 4.500, identidad, moneda, importe e ID de devolución coincidentes con CONFIRMED local | El HTTP 422 unprocessable_content histórico conserva causa no demostrada; cerrar la devolución no explica aquel rechazo |
| REG-07 | Aceptada para esta etapa por decisión explícita de riesgo | Cobertura automatizada existente de timeout, contención y recuperación sin duplicación | No se reprodujo un timeout financiero real con recuperación externa; #10021 no lo acredita |
| REG-08 | Definitivamente aprobada en staging | Índices/selector/rendimiento anteriores conservados; conciliador permanente, dos ejecuciones automáticas, lock, checkpoint y recurrencia externa comprobados y aprobados | Operación acotada a staging; partial/código 1 por las excepciones conocidas es esperado y requiere seguimiento |
| REG-09 | Aprobada 10/10 en el alcance informado | Estados, presentación, importes y horarios argentinos; evidencias previas aprobadas | Conservar exactamente el alcance original de esos diez casos |
| REG-10 | Aceptada para esta etapa | Procedimiento y responsables aceptados, cierre financiero consistente, cobertura técnica local y tratamiento operativo de excepciones | Recuperación externa real no ejercitada; no convertir los GET de observación ni los ciclos sin recuperación en tal prueba |

### Release y operación permanente comprobada

- Release efectivo: b1-55159a5, HEAD funcional desplegado
  55159a5c38b9cf52b9084b5579410a09cb7b3334; PM2 lauril-staging-b1.
- Conciliador lauril-staging-b1-reconcile-payments.timer habilitado y activo al
  terminar la verificación. Resuelve el release dinámicamente; ejecuta sólo GET
  al proveedor y las actualizaciones transaccionales/CAS autorizadas. La guarda
  impide crear devoluciones/claves desde conciliación y persiste incidencias en
  REQUIRES_REVIEW. El auto-reembolso legítimo por webhook conserva su flujo.
- Expirador lauril-staging-b1-expire-orders.timer activo e inalterado. Otros
  procesos PM2, incluida producción, sin cambios en la verificación.
- Primera ejecución automática: 01/12/2026 19:30:33–19:30:36 UTC
  (16:30:33–16:30:36 ART); checkpoint versión 36.
- Segunda ejecución automática: 19:40:37–19:40:40 UTC
  (16:40:37–16:40:40 ART); checkpoint versión 46.
- Intervalo medido desde el fin anterior: **601,200662 segundos**. Ambas tienen
  InvocationID distintas, ciclo completado, checkpoint avanzado y cero conflictos.
  Quedó demostrada la recurrencia después de partial/código 1, no sólo que el
  timer estuviera enabled. Cada ejecución: 8 examinados, 3 omitidos, 4 fallos 404,
  1 revisión; 0 reconciliaciones financieras nuevas.
- Por ejecución: 5 GET automáticos y 0 POST. El verificador no repitió GET
  manuales ni escribió datos de negocio. La comparación previa/posterior confirmó
  únicamente cambios esperados y ausencia de devoluciones/claves nuevas.
- Lock exclusivo /run/lauril-staging-b1-reconcile-payments.lock: contención con
  salida 75 y readquisición verificadas sin ejecutar conciliación en esa prueba.
  Los dos ciclos reales adquirieron el lock y terminaron con salida 1 por los
  casos conocidos; 75 no se contabiliza como ejecución exitosa.
- Se conserva b1-e4497a5 para rollback y la configuración privada de staging.
  Un rollback de código exige deshabilitar antes este timer y comprobar que el
  release de destino admite la guarda; no deshacer finanzas ni restaurar la base.

### Evidencias finales y procedencia

Evidencia aportada por el propietario desde el VPS y aprobada expresamente; no
se volvió a ejecutar para documentar este cierre. Índice sanitizado:
[evidence/b1-staging-closure-20261201.json](evidence/b1-staging-closure-20261201.json).
Se preservan sin sobrescribir todas las evidencias históricas aprobadas, incluidas
REG-05, las parciales de REG-06 y [las nueve pruebas de la guarda](evidence/b1-reg08-guard-vitest.json).

Paquetes privados existentes, bajo /root/ecommerce-lauril-staging/deployment-records/:

- b1-10034-v3fUk8: lote integrado finalizado, un pago de Prueba de ARS 4.500,
  PARTIAL de ARS 1.500 y FULL del saldo de ARS 3.000; cierre consistente e
  inventario/ventas sin cambios por devoluciones. No aportó carrera ni timeout
  natural ni recuperación sin webhook; no repetirlo para forzarlos.
- b1-55159a5-activate-Dulel614: despliegue correcto, captura previa de #10021 y
  #10033, alcance completo de ocho candidatos y conciliador inicialmente
  deshabilitado. snapshot.json conserva intentos, refunds, huellas e inventarios.
- Cotejo externo aportado del 01/12/2026 19:10:05–19:10:07 UTC: 6 GET, 0
  escrituras; #10033 refunded/refunded con FULL procesado y correspondencia exacta;
  #10021 parcialmente reembolsado y cuatro recursos con 404. No fue conciliación.
- b1-reg08-live-SqMx6uq1/result.json: status=verified; run-1.json, run-2.json,
  baseline.json, journal.json, lock.json y accepted-exceptions.json conservan
  resultados, fechas, checkpoint, comparación de datos y responsables.

La incidencia de despliegue previa quedó resuelta operativamente: PM2 7.0.4
startOrRestart sobre un proceso existente no recalculaba pm_cwd a partir de cwd.
Se recreó exclusivamente la entrada de staging con la configuración preservada,
reutilizando el build. El curl con salida 7 registrado pertenecía al rollback,
no demostraba fallo del candidato. No se modificó producción para resolverlo.

### Excepciones abiertas y seguimiento

Responsable técnico: titular técnico del proyecto. Se conserva el rol operativo
aceptado de Persona B; el titular técnico responde por la revisión diaria y el
escalamiento. El pendiente financiero de #10033 está cerrado por evidencia
externa suficiente y aceptación del titular; el 422 queda como observación técnica
histórica de causa no demostrada.

- #10021: acumulado externo/local ARS 2.500; la solicitud local de ARS 1.000
  continúa REQUIRES_REVIEW sin ID externo asociado. Conservar identidad y clave;
  la coincidencia de importe no autoriza confirmarla ni reenviarla.
- #10011, #10012, #10013 y #10015: HTTP 404 order_not_found con las credenciales
  existentes. Causa no demostrada; conservar datos y revisar los registros, sin
  cancelar, confirmar, recrear recursos ni suprimir candidatos para ocultar el fallo.
- #10001, #10002 y #10003: sin recurso externo, skip seguro; no crear un pago para
  resolver la omisión. Se conserva la evidencia previa de índices y selector.

Revisión diaria: comprobar timer activo, dos ciclos consecutivos, intervalo,
checkpoint y mensajes sanitizados; contrastar las excepciones con los pedidos,
intentos/refunds y evidencia externa suficiente mediante GET cuando sea necesario.
La lista de casos conocidos explica partial/código 1; todo error distinto debe
investigarse. Revisar también REQUIRES_REVIEW sin refund abierto, porque esos
incidentes persistentes no vuelven al selector automático. Registrar hora UTC,
responsable, resultado y próxima revisión en el registro privado. No hay cierre
por antigüedad ni por ausencia de alertas.

Ante error operativo nuevo, cambio de alcance, discrepancia de identidad/importes,
POST desde conciliación o escritura inesperada: deshabilitar el timer exacto de
staging, detener su servicio si está en curso y conservar journal, checkpoint y
capturas. Informar al titular técnico antes de otro intento. Las escrituras
observadas fuera del alcance requieren investigación; no atribuirlas sin evidencia
al conciliador. No generar claves nuevas, reenviar solicitudes, forzar estados ni
borrar checkpoint o historial. Las operaciones financieras nuevas requieren otra
autorización explícita.

### Condiciones antes de autorizar producción

El cierre vigente se limita a staging y medios de Prueba. Antes de producción,
el titular debe evaluar y autorizar específicamente:

1. Las limitaciones externas de REG-01/02/03/04/07/10 y complementos históricos
   OBS-16/E2E: decidir qué validar realmente o aceptar expresamente como riesgo
   productivo. No trasladar automáticamente la aceptación de staging.
2. La revisión de #10021, recursos 404, omisiones y observación del 422, con una
   decisión operativa documentada, responsables y seguimiento; no inventar causas.
3. Credenciales, host/base, webhooks, unidad/lock/checkpoint, monitorización y
   procedimiento de rollback propios de producción; no copiar las unidades ni la
   configuración privada de staging sobre producción.
4. Aprobación comercial/legal/fiscal del titular y asesor, identificación real del
   vendedor, Formulario 960/D, políticas, privacidad y entrega, según
   [B1-COMERCIAL-LEGAL.md](B1-COMERCIAL-LEGAL.md). Este cierre financiero/operativo
   no resuelve por sí solo esas autorizaciones.
5. Autorización separada de publicación/despliegue y de cualquier prueba financiera
   productiva que se decida necesaria. No hay dicha autorización en este cierre.

## Antecedentes técnicos y cronología preservada

Los apartados siguientes son registros históricos de sus respectivos cortes.
Sus estados abiertos, permisos de entonces y propuestas de ejecución no reemplazan
el cierre definitivo anterior ni autorizan repetir los ensayos ya aprobados.

## Causa y decisión

El clasificador no reconocía `action_required/waiting_retry`; lo convertía en
`REQUIRES_REVIEW`. La adquisición impide reemplazar esos intentos y la
reconciliación recorre únicamente `CREATED/PENDING`: el pago quedaba detenido.
El evento `order.transaction_attempt_failed` no determina el resultado; el estado
autoritativo es el GET de la orden externa.

Se normaliza esa combinación como `PENDING`, preservando los valores del proveedor,
las reservas, la expiración y la reconciliación. Continuar utiliza la URL de la
misma orden externa: no genera un nuevo intento ni otro POST. Procesamiento,
revisión, captura y transferencia pendientes bloquean la continuación desde la
tienda. Un recurso sin URL tampoco dispara otro POST. Un snapshot inicial demorado
no puede sobrescribir un recurso ya asociado y actualizado por webhook.

Cliente muestra el resultado persistido después de autorizar el pedido y no usa
parámetros de retorno como evidencia. Administración exige `orders.read` y muestra
intentos y refunds separados del historial del pedido; no presenta claves de
idempotencia, checkout URLs ni credenciales. `orders.write` sigue siendo necesario
para operaciones. Pagado continúa reservado a confirmación de Mercado Pago.

## Documentación oficial consultada

Consulta: 29 de noviembre de 2026.

- [Checkout Pro Orders: estados de la orden](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/payment-management/status/order-status).
  Es la modalidad implementada (`POST /v1/orders`, checkout alojado). Describe
  aprobación, rechazos, revisión, captura, cancelación y refunds.
- [Checkout API Orders: estados de la orden](https://www.mercadopago.com.ar/developers/es/docs/checkout-api-orders/payment-management/status/order-status).
- [Checkout API Orders: estados de transacción](https://www.mercadopago.com.ar/developers/es/docs/checkout-api-orders/payment-management/status/transaction-status).

Las dos referencias suministradas corresponden a Checkout API, no a la tabla
específica de Checkout Pro. Definen `waiting_retry` como ventana de reintento
automático tras un cobro fallido. Checkout Pro no lo enumera actualmente; su
tratamiento no terminal se fundamenta en esa definición y en la evidencia de
staging #10022. No se interpreta el estado de una transacción hija como rechazo
definitivo de toda la orden. No se implementa un motor de reintentos automáticos
ni se configura su cantidad: eso pertenece al proveedor.

También se reconocen `canceled/expired`, `processing/in_review`,
`in_review/in_review`, `waiting_transfer` y `pending_challenge`. Estos últimos
figuran en Checkout API; aceptarlos como pendientes evita un falso terminal,
sin autorizar un cobro nuevo. Captura y transferencia requieren mecanismos del
proveedor fuera del alcance del botón. Los contracargos y estados desconocidos
continúan en revisión, sin venta ni nuevo checkout.

## Acreditaciones tardías y reembolsos

Se conserva el comportamiento existente: una acreditación cuando el pedido ya
fue cancelado o la reserva liberada solicita refund total con clave persistida,
sin descontar inventario. El webhook de refund confirma esa solicitud. Refunds
parciales/totales no reponen stock automáticamente. La liberación de reservas
sigue siendo tarea del proceso de expiración existente; no se prolonga su plazo.

Limitaciones previas identificadas, sin ampliar la máquina de pedidos:

- La confirmación comprueba estado del pedido y liberación efectiva; no compara
  el reloj con `paymentExpiresAt`. Si expiración y acreditación coinciden, la
  transacción que confirma primero determina el resultado. Después de liberarse
  la reserva se aplica auto-reembolso; iniciar checkout sí valida el vencimiento.
- Los reembolsos automáticos admiten pedidos `PAID/PARTIALLY_REFUNDED` y el caso
  tardío cancelado. Pedidos en preparación, enviados o entregados pueden quedar
  en revisión ante un refund; un duplicado acreditado tras avanzar operativamente
  el pedido también puede requerir revisión. Extender esas transiciones exige
  una decisión funcional independiente.
- La deduplicación y la lectura autoritativa resuelven notificaciones fuera de
  orden. Snapshots externos contradictorios con un pago local aprobado mantienen
  el tratamiento conservador de revisión. No se infiere una regresión financiera
  del nombre de un evento.
- La referencia mostrada en administración se deriva del contrato local
  `lauril-order-<n>-attempt-<n>`; el intento no almacena otro campo de referencia.

## Recuperación histórica propuesta — no ejecutada

No basta un update masivo de `REQUIRES_REVIEW` a `PENDING`: ese estado también
representa inconsistencias de importe, moneda, referencia o acreditaciones tardías,
y el motivo de revisión no está persistido en un campo independiente.

1. En una intervención posterior autorizada, producir un inventario de candidatos
   exclusivamente `MERCADO_PAGO`, `REQUIRES_REVIEW`, `action_required/waiting_retry`,
   con ID de recurso asociado. Primero preparar un informe sin escrituras.
2. Reconsultar por GET cada orden externa con credenciales de prueba de staging.
   Validar recurso, proveedor, referencia con número de intento, importe y moneda
   contra pedido e intento. Comprobar todos los intentos del pedido, ausencia de
   otro activo/aprobado, y ausencia de solicitudes de refund o acreditaciones
   locales. Los eventos procesados no se borran ni se reabren.
3. Sólo si el GET aún es no terminal, el pedido sigue pendiente y la reserva está
   vigente y no liberada, proponer recuperación individual a `PENDING` conservando
   ID, clave, recurso, URL e historia. Registrar auditoría operativa. Usar una
   transacción con compare-and-set del estado, recurso y `updatedAt` inspeccionados,
   revalidar el pedido y respetar el índice de único intento activo. Una colisión
   o cambio concurrente aborta la recuperación; nunca crear otra orden externa.
4. Si el GET ya aprobó, rechazó, canceló o reembolsó, utilizar el finalizador común
   y sus invariantes en una herramienta operativa acotada; no forzar `PENDING`.
   Una acreditación posterior a liberación requiere el circuito de auto-reembolso
   y por eso necesita autorización explícita de esa intervención futura.
5. Con reserva vencida, ejecutar primero el circuito de expiración autorizado y
   evaluar el estado externo; nunca rehabilitar el botón de pago. Ante diferencias
   de integridad o evidencia ambigua, conservar revisión y escalar manualmente.
6. Verificar que los recuperados vuelven a ser candidatos del reconciliador,
   conservan la misma orden y no producen otra venta ni movimiento de inventario.

No se agregó script de recuperación ni migración y no se consultaron ni
modificaron registros de Atlas, VPS o producción.

## Validación

`tests/b1-payment-status.test.ts` reúne diez pruebas dirigidas con gateways
simulados: reproducción exacta de MP-02, continuación concurrente y snapshot
demorado, aprobación/deduplicación/notificación atrasada, reconciliación,
rechazo definitivo, estados adicionales y validaciones de integridad, expiración
y acreditación tardía, refunds, inventario, inicio autorizado y vistas de cliente
y administrador con retornos manipulados. Se ajustan además los fixtures y
expectativas existentes afectados por el guard de snapshot y la política de
continuación. No se ejecuta la suite general, respetando el límite local de diez
tests; CI deberá ejecutar los restantes cuando exista un push autorizado.

Las pruebas no realizan llamadas al proveedor ni a bases reales. El build utiliza
una URI MongoDB ficticia local, pagos y correo deshabilitados, y almacenamiento
local, sin credenciales externas.

Resultado local: diez pruebas aprobadas; `npm run typecheck`, `npm run build`
y `git diff --check` satisfactorios. El primer typecheck detectó fixtures con un
campo nullable; se corrigieron y se repitieron las comprobaciones afectadas.
No se ejecutaron la suite completa ni lint global. No se hizo push, PR ni deploy.

## Verificación de cierre anterior al push controlado

Sobre `324457cd79b62f2694592f1ed857a47c59cb94ee`, por autorización expresa:

- Suite Vitest completa final: 385 pruebas, 384 aprobadas, una fallida y ninguna
  omitida. Las 48 de reconciliación y las diez específicas de B1 pasan.
- La primera corrida encontró además un fixture de reconciliación incompatible
  con el nuevo guard de snapshots. Se corrigió para asociar un recurso inicialmente
  ausente, conservando la prueba de avance del cursor; no cambió lógica productiva.
- El fallo restante, `settings.write permite guardar desde la Server Action`, es
  preexistente: el formulario del test omite los campos fiscales exigidos. Test y
  acción no cambian en este commit; también falla en la comparación acotada con el
  repositorio de pagos anterior. Se deja fuera del alcance de FIX-04/05/06.
- Pruebas adicionales: Node backup 15/15 y Chromium formulario aislado 3/3.
  Total de casos distintos ejecutados: 403; resultado final 402 aprobados y un fallo.
  Los seis E2E públicos no se ejecutaron: requieren una base local de pruebas
  preparada y catálogo disponible, no provisionados para esta verificación.
- Typecheck posterior al ajuste y `git diff --check` satisfactorios. No se repitió
  build ni se ejecutó lint. Se retiraron los archivos temporales de comparación.

La persistencia se simuló; las transacciones del fixture se serializan y no prueban
el aislamiento real de MongoDB ni la presencia de índices en el entorno remoto.
El comportamiento del checkout alojado al coincidir continuación y reintento
automático, y la idempotencia efectiva del proveedor, requieren pruebas posteriores
con Mercado Pago de prueba. No hubo acceso a Atlas, VPS, staging ni producción,
ni recuperación histórica, cobros, push, PR, merge o deploy.

## Cierre local y pendientes operativos

Por autorización posterior se completó el fixture fiscal de
`settings-permissions.test.ts` con datos ficticios. Se conservaron las aserciones
de permisos y las validaciones funcionales, sin modificar código productivo.
Resultado final: Vitest completo, 61 archivos y 385 pruebas aprobadas, cero fallidas
y cero omitidas; incluye las 48 de reconciliación y las diez específicas de B1.
El fixture de reconciliación sigue probando asociación inicial, avance de timestamp,
diferimiento al siguiente ciclo y una única venta. Typecheck y `git diff --check`
satisfactorios. No se repitieron build, backup ni E2E aislados: sólo cambiaron tests
y este informe. Los resultados previos de backup (15/15) y E2E aislados (3/3)
se conservan como evidencia anterior, no como nuevas ejecuciones.

Pendientes para intervenciones posteriores autorizadas:

- Mercado Pago de prueba: comprobar continuación sobre la misma orden junto al
  reintento automático, respuestas demoradas y eventos fuera de orden.
- MongoDB de prueba: comprobar concurrencia e idempotencia reales, aislamiento
  transaccional y presencia/efectividad de índices únicos y parciales.
- Validar expiración, ambas resoluciones de la carrera con acreditación tardía,
  auto-reembolsos y seguimiento de solicitudes fallidas o inciertas.
- Aprobar antes de la apertura comercial el procedimiento operativo de refunds
  de pedidos `PREPARING/READY_TO_SHIP/SHIPPED/DELIVERED`: comprobar el pago y
  refunds previos, coordinar logística, registrar evidencia y conciliar manualmente.
  No retroceder estados artificialmente ni reponer stock sin devolución física.
- Recuperación histórica: pendiente de autorización individual y del procedimiento
  transaccional descrito arriba; no ejecutar actualizaciones masivas ni crear otra
  orden externa.
- Los seis E2E públicos siguen pendientes, no ejecutados y no contabilizados como
  aprobados; requieren un entorno de pruebas adecuado.

El alcance del cierre sólo autoriza commit local y push normal de
`codex/b1-integration`, condicionados a validaciones y revisión del diff respecto
de `c3f9ef1819e6c7ecd0bdeec5d2aa36308336a94f` satisfactorias. No autoriza PR,
merge, deploy, acceso a VPS/Atlas, cambios en staging/producción, cobros, refunds
ni recuperación histórica. El despliegue queda para preparación posterior por la
dirección técnica y ejecución manual del propietario.

## Endurecimiento técnico OBS-07 a OBS-15 — 30/11/2026

### Base y límites de esta intervención

Trabajo local en `.worktrees/b1-integration`, rama `codex/b1-integration`, HEAD
inicial `edd7af91110607da51d08bf6bcc5495a92343d9f`, igual al commit informado de
staging, sin commits posteriores ni cambios locales al inicio. El directorio
principal estaba en `codex/b2`, HEAD `b67606688b71f9572087a3f90689636594982231`,
con modificaciones de dependencias y operaciones que se conservaron intactas.
La autorización de esta tarea **no incluye commit, push, PR, deploy, VPS, Atlas,
pagos ni refunds externos**, y prevalece sobre autorizaciones históricas del documento.
No se modificaron schema, índices, credenciales, archivos `.env` ni infraestructura.

La evidencia manual MP-01 a MP-08 suministrada por el propietario se conserva como
antecedente; no fue reproducida contra servicios reales en esta intervención.

### Diagnóstico y estado de las observaciones

| Observación | Resultado local y pendiente |
| --- | --- |
| OBS-07 | Se conserva `config.online.auto_return=all` y las tres URLs. La guía oficial de Orders lo admite para todos los resultados. No hay un defecto local demostrado que justifique cambiarlo. La causa del retorno intermitente no puede atribuirse concluyentemente al simulador: requiere evidencia del navegador y del checkout alojado. |
| OBS-08 | Se registra la demora observada entre rechazo de transacción, `action_required/waiting_retry` y acreditación dentro de la misma orden. No se dispone de mediciones para prometer plazos. No se agregan sleeps, acreditaciones artificiales ni estados nuevos. |
| OBS-09 | Mensajes diferenciados de pendiente, revisión, rechazo con reintento, pedido vencido/cancelado, refund solicitado, confirmado y parcial. El estado de solicitud se consulta después de autorizar el pedido; no se muestran IDs, códigos ni metadata financiera interna al comprador. |
| OBS-10 | Administración conserva estado del pedido e historial de intentos/refunds; agrega importe original, acumulado confirmado, saldo tras refunds confirmados, etiquetas de solicitud/confirmación y advertencia de revisión antes de despachar o reembolsar. El saldo mostrado no afirma que una operación pendiente haya fallado. |
| OBS-11 | Detalles e historial de pedidos/pagos y listados usan `es-AR`, zona `America/Argentina/Buenos_Aires`; horas en formato de 24 horas. Persistencia, comparaciones, expiraciones y fechas históricas conservan UTC. |
| OBS-12 | Se conserva `waiting_retry` como PENDING y la misma orden externa. `failed` rechaza el intento, no el pedido; processing/revisión siguen sin permitir nuevos cobros. Los parámetros de retorno y el nombre del evento no confirman ni rechazan autoritativamente el pedido. |
| OBS-13 | Corregida y validada para el escenario REG-02 de pedidos #10029/#10030 (evidencia del propietario, PASOS 25B/26, commit desplegado `008264ea069d4c98f60cc8b1634db2b2caf19b3a`): `created/null` (incluye detalle ausente normalizado) sólo es pendiente si el adaptador informa cero transacciones, importe pagado cero/ausente y cero refunds, con referencia, moneda y total íntegros. Estados/detalles desconocidos o transacciones presentes mantienen revisión. No se amplía la tabla general de estados. |
| OBS-14 | 404 individual se registra como `provider_resource_not_found`, sin cancelar ni modificar importes/inventario. Autenticación, rate limit y `UNAVAILABLE` detienen el lote sin adelantar el candidato interrumpido. La suspensión persistente de consultas repetidas queda propuesta, pendiente de aprobación. |
| OBS-15 | Se conserva skip sin recurso, sin POST de recuperación ni mutación destructiva. El checkpoint permite recorrer los demás candidatos, pero otro ciclo vuelve a visitar el intento. Suprimir estas visitas de forma persistente requiere la propuesta siguiente; no se declara inexistente el pago. |

Fuente consultada el 30/11/2026:
[URLs de retorno de Checkout Pro Orders](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/web-integration/configure-back-urls?scope=prod).
La configuración `all` coincide con el contrato oficial; no garantiza que cada
sesión del navegador haya completado el flujo del proveedor. El retorno manual
funcional y la configuración persistida son evidencia aportada, no nuevas consultas.

### Correcciones financieras

- La confirmación de un refund exige ID externo persistido, recurso/proveedor,
  importe y estado remoto `processed`, además del delta acumulado o un acumulado
  ya actualizado por una consulta anterior. El importe por sí solo no identifica
  una operación. El último PARTIAL puede completar el total; sin identidad suficiente
  se conserva el saldo autoritativo y la solicitud queda en revisión.
- Snapshots atrasados no reducen un acumulado confirmado ni disparan un segundo
  auto-refund. Datos inválidos enviados a revisión no reemplazan el importe confirmado.
- Una respuesta de POST tardía no degrada un refund CONFIRMED a SUBMITTED/revisión.
  Un auto-refund SUBMITTED no se reenvía; uno inequívoco en revisión no recibe otra clave.
- Solicitudes administrativas comprueban proveedor, moneda, importe cobrado y
  coincidencia del acumulado remoto/local. Un desfase bloquea nuevos refunds hasta
  revisión; no presume que un webhook perdido implique ausencia de refund.
- La adquisición transaccional relee las condiciones de pedido e intento mediante
  escrituras condicionales y comprueba el acumulado esperado antes de crear refund
  y auditoría. Una operación en revisión bloquea nuevos intentos administrativos.
- Formularios envían el saldo esperado; el servidor lo compara con el saldo
  autoritativo. Reenviar un formulario anterior después de confirmar un parcial
  exige actualizar el pedido, en lugar de emitir otra operación sobre el nuevo saldo.
- Los movimientos SALE originales se conservan; ningún refund repone stock.
  No se agregó lógica de descuentos/promociones ni se alteraron sus importes.

Archivos de lógica principales: `finalize-mercado-pago-payment.ts`,
`request-payment-refund.ts`, contratos/gateway y adaptadores Prisma de refunds;
`reconcile-mercado-pago-payments.ts` distingue la incidencia 404 de fallos globales.
`order-admin-actions.ts` y `order-admin-forms.tsx` trasladan la guarda de saldo.
`payment-composition.ts` expone sólo el estado de refund al detalle autorizado.
Presentación: `payment-presenter.ts`, `admin-payment-history.tsx`, páginas de pedido,
listados y `shared/domain/date-time.ts`. No se crearon nuevas capas ni dependencias.

### Recuperación sin webhook — continuación del cierre financiero

Implementada con el esquema actual en el mismo comando `db:reconcile-payments`.
La selección agrega exclusivamente intentos Mercado Pago con un PaymentRefund
CREATED/SUBMITTED/REQUIRES_REVIEW, incluso si el intento está APPROVED,
PARTIALLY_REFUNDED, REFUNDED o REQUIRES_REVIEW. Los pagos históricos sin solicitud
local abierta no generan GET. Se mantienen máximo 100 intentos, páginas de 25,
gracia de 5 minutos, cursor `(updatedAt,id)`, cutoff fijo y CAS del checkpoint.
No se crea un segundo scheduler ni se cambia infraestructura.

La selección relacional usa las relaciones e índices actuales. Sus límites de
salida y llamadas HTTP están probados; el costo de `$lookup`/filtrado interno
**no está validado en MongoDB real**. No se reutiliza como evidencia el explain
de la consulta anterior, que no tenía este filtro. Medir explain/tiempo en staging
antes de producción; no se promete un máximo de documentos internos examinados.

El finalizador relee intento y operación dentro de cada transacción/retry. Un GET
que pierde la carrera con el webhook no degrada datos ni confirma otra solicitud.
En seguimiento sólo consulta y confirma: no acredita ventas, no reserva, no
descuenta/restituye stock, no crea operaciones ni llama a `refundOrder`.
Una respuesta anterior al POST puede actualizar el saldo antes de tener ID local;
el POST tardío puede aportar ese ID sin quitar la revisión y otro GET confirma la
misma operación sin duplicarla. Se rechazan varias operaciones abiertas ambiguas.

La reconciliación de pendientes que descubre una acreditación tardía conserva la
creación transaccional del auto-refund local, pero **no envía el POST**: registra
`late_payment_refund_submission_required`. El webhook conserva su auto-refund
idempotente. Sin webhook, la devolución inicial exige intervención autorizada con
la operación/clave ya persistidas; el seguimiento no inventa un nuevo envío.

Una solicitud sin confirmar después de 24 horas pasa a REQUIRES_REVIEW con
`refund_confirmation_overdue` cuando el GET permite evaluar el caso. El log usa
`scope=refund_followup`; cualquier revisión o fallo produce resumen `partial` y
salida 1. Un 404/timeout/503 no demuestra ausencia de devolución y se informa como
fallo; no consume un contador financiero inexistente ni cierra la operación.
Las solicitudes sin resolver siguen siendo consultables en siguientes ciclos:
no existe backoff persistente por recurso con el esquema actual.

La normalización sólo calcula un acumulado confirmado cuando todos los refunds
informados tienen `status=processed`; datos sin estado, pendientes o fallidos
requieren revisión. Mantiene metadata mínima de ID/importe/estado en memoria.
No persiste bodies ni secretos. Se consultó la estructura oficial de
[refund de Orders](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro/refund-order/post)
y [GET de Orders](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro/get-order/get).

**Conocidos frente a externos sin registro:** si existe solicitud local con ID
inequívoco se confirma automáticamente. Si el POST fue incierto y no se persistió
ID, ni siquiera el mismo importe permite atribución automática: se actualiza el
saldo financiero y se mantiene REQUIRES_REVIEW. Un refund iniciado directamente en
Mercado Pago sin solicitud local se detecta por webhook o cuando el intento ya es
candidato por otra causa; no hay un barrido de todos los APPROVED. Su descubrimiento
completo necesita control manual de movimientos/reportes del proveedor o una
importación periódica con watermark y deduplicación, pendiente de diseño/aprobación.

### Procedimiento de seguimiento manual y recuperación

Sin panel nuevo. Antes de abrir comercialmente debe asignarse un responsable y
aprobarse este procedimiento. No se ejecutó contra servicios reales en esta tarea.

1. En cada día operativo revisar resúmenes/exit 1, solicitudes abiertas y
   `refund_confirmation_overdue`, `refund_correlation_unproven` y
   `late_payment_refund_submission_required`. Comparar también los movimientos
   del proveedor desde el último control para detectar refunds sin registro local.
2. Abrir un registro privado auditable con responsable, hora UTC, pedido, intento,
   refund local, ID externo cuando exista, importe original/acumulado/saldo,
   estado del proveedor y referencia de la evidencia. No registrar secretos ni
   payloads personales. Suspender despacho y nuevas devoluciones del pedido.
3. GET autoritativo: comprobar recurso, referencia, cuenta/entorno, moneda, importes
   e inventario/SALE. Si el refund conocido tiene ID coincidente, el próximo ciclo
   lo confirma. No reenviar POST para obtener confirmación.
4. Sin ID, no asociar por importe. Investigar el resultado original y su clave,
   respuesta/registro del proveedor y posible devolución directa simultánea. Una
   vinculación histórica requiere evidencia inequívoca, aprobación individual y
   corrección transaccional puntual con AuditLog antes/después; no hay herramienta
   nueva ni autorización para editar registros a mano en esta tarea.
5. Si un auto-refund CREATED aún debe enviarse, confirmar primero que no fue
   aceptado externamente. Aprobar una ejecución puntual que reutilice exactamente
   esa operación/clave y alcance total; nunca una solicitud nueva ni otra clave.
   Ante incertidumbre conservar la revisión y escalar a soporte del proveedor.
   Una posterior notificación auténtica también puede recuperar el flujo existente.
6. Por inventario insuficiente se confirma el dinero devuelto pero el intento
   queda REQUIRES_REVIEW mientras pedido/reserva sigan pendientes. Resolver reserva
   mediante la cancelación/expiración existente cuando sus invariantes lo permitan;
   ante inconsistencia, corrección puntual revisada. No reconstruir reserva, vender
   stock repuesto ni devolver unidades físicas por un movimiento de dinero.
7. Cerrar el registro sólo tras una nueva lectura que demuestre consistencia.
   Conservar evidencia y la posibilidad de reabrir; no borrar ni marcar cobro
   inexistente por un 404. Este procedimiento no autoriza operaciones remotas ahora.

### Propuesta pendiente de aprobación: OBS-14 y OBS-15

No se implementa en esta tarea: necesita persistencia de incidencias y una política
operativa de recuperación, sin convertir un error técnico en decisión financiera.

1. Agregar una incidencia por intento/tipo con contador, primera/última ocurrencia,
   próxima consulta, código sanitizado y estado OPEN/ESCALATED/RESOLVED. Proponer
   tres reintentos espaciados (5 minutos, 1 hora y 24 horas); los intervalos y el
   responsable de atender escalados requieren aprobación. Actualización CAS y
   eventos de auditoría preservan trazabilidad frente a varias corridas.
2. Agotar reintentos suspende únicamente la consulta automática de esa incidencia,
   no el pago ni los webhooks. Generar una cola operativa visible y revisión diaria;
   permitir reabrir con auditoría y programar una comprobación de recuperación.
   No borrar datos ni marcar como cobro inexistente o definitivamente cancelado.
3. Un 404 se clasifica individualmente. Auth/configuración/disponibilidad global
   detienen el lote sin consumir el presupuesto individual. No usar sólo el número
   de 404 de una corrida como prueba de un problema global.
4. CREATED sin recurso y pedido cancelado: registrar `missing_provider_resource`
   después del período de gracia y escalar recuperación por referencia externa e
   idempotencia persistida. Usar una consulta de lectura oficialmente soportada;
   exigir recurso, referencia, cuenta, moneda y total inequívocos antes de asociar
   localmente mediante transacción. Conservar la cancelación y aplicar el flujo de
   pago tardío si corresponde. No repetir POST de creación para buscar un recurso
   después de cancelar, ni usar una clave nueva.
5. El seguimiento de solicitudes conocidas ya se incorpora mediante selección
   relacional y modo de sólo consulta. La detección completa de devoluciones sin
   solicitud local exige una fuente de movimientos externa y deduplicación propia.

Comparación concreta:

| Alternativa | 404 persistente | CREATED cancelado sin recurso | Límite y recuperación |
| --- | --- | --- | --- |
| A: esquema actual | Log individual, error operativo y avance del checkpoint; revisar cuenta/entorno/referencia sin cancelar ni eliminar. | Skip trazable; investigar con consultas externas de lectura y asociar sólo con evidencia inequívoca, mediante corrección puntual auditada. | 100 por corrida evita starvation, pero no hay contador/backoff durable por incidencia. No reutilizar updatedAt ni estados financieros como presupuesto técnico. Supervisión manual obligatoria. |
| B: incidencia persistente | Contador y próximo intento independientes del estado financiero; escalado tras presupuesto. | Incidencia de recurso desconocido, revisión por referencia/idempotencia y posterior asociación auditada. | Reintentos 5 min/1 h/24 h propuestos; suspensión sólo de la consulta automática, sin impedir webhook ni recuperación manual. |

Para B se propone `PaymentFinancialIncident`: id, provider, paymentAttemptId,
kind (`PROVIDER_NOT_FOUND`/`MISSING_PROVIDER_RESOURCE`), status
(`OPEN`/`ESCALATED`/`RESOLVED`), attemptCount, firstSeenAt, lastSeenAt, nextRetryAt
nullable, lastErrorCode sanitizado, version, resolvedAt, resolutionReason y referencia
de evidencia/responsable. Fechas UTC. Unicidad `(provider,paymentAttemptId,kind)` e
índice `(status,nextRetryAt,id)`; CAS por versión, auditoría de escalado/reapertura y
presupuesto individual que no se consume en fallos globales. No se agregan estados
de pago, no se altera inventario y no hay TTL de borrado. Campos/índices/esquema,
integración de selección y cualquier automatización de avisos requieren autorización;
no se implementaron.

### Pedidos avanzados y procedimiento manual seguro

PREPARING, READY_TO_SHIP, SHIPPED y DELIVERED siguen sin admitir solicitud
administrativa automática. La confirmación de un refund remoto en esos estados
requiere revisión; no retrocede el estado logístico ni repone stock. Una aprobación
duplicada con pedido avanzado también puede requerir revisión por la política actual.

Procedimiento propuesto: suspender nuevas operaciones del pedido, verificar cuenta,
recurso, referencia, moneda, cobros y refunds en el proveedor, coordinar con logística
la detención/recepción física, documentar evidencia y responsable, aprobar el importe
y ejecutar una única operación operativa. Conciliar luego proveedor/registro local
mediante una corrección puntual revisada. Conservar SALE e historial; registrar una
devolución física sólo con evidencia de recepción, usando inventario transaccional.
No cambiar el pedido artificialmente a PAID para habilitar botones. La política y
cualquier herramienta de corrección permanecen pendientes de autorización.

### Cobertura y límites

`b1-financial-hardening.test.ts` agrega pruebas aisladas de estados created/null,
integridad, webhooks simultáneos iguales/distintos, P2002/P2034 con rollback/retry,
expiración concurrente/repetida, inventario insuficiente, pago en revisión acreditado,
parciales acumulativos y saldo restante, importes inválidos, timeout/retry, doble clic,
formulario obsoleto, respuesta POST demorada, auto-refund confirmado mientras se
envía, snapshots de refunds desordenados, ausencia de webhook, correlación ambigua,
pedidos avanzados y presentación horaria/mensajes.
Se reutilizan las pruebas de webhook/reconciliación y recuperación tardía existentes.
El fixture compartido modela unicidad de refund activo y rollback de auditoría;
el fixture F14D ahora representa el acumulado previo de 1200 centavos al iniciar
un escenario PARTIALLY_REFUNDED. Se conserva la validación de venta/stock originales.

Las transacciones simuladas se serializan: las barreras prueban intercalación de
consultas al proveedor y las guardas de los adaptadores, **no aislamiento ni locks
reales de MongoDB**. No se afirma idempotencia efectiva de Mercado Pago con mocks.
Los tests no demuestran descuentos/cupones nuevos, pues ese mecanismo no se modificó.

El seguimiento cubre ahora APPROVED/PARTIALLY_REFUNDED/REQUIRES_REVIEW con refund
local abierto. Persisten los límites descritos para ausencia de ID, devoluciones
externas sin solicitud, envío inicial sin webhook y reparación de reservas. No se
introducen transiciones logísticas ni reparaciones históricas masivas.

La revisión acumulada desde edd7af9 no encontró cambios ajenos a B1 ni secretos
expuestos. Corrigió correlación sólo por importe, regresión de estado terminal
cuando un snapshot omite acumulado, potencial venta durante un auto-refund abierto,
y pérdida de metadata de POST tardío. Mantiene claves persistidas, guardas CAS,
transacciones e inventario. El análisis y los tests no sustituyen locks/índices reales.

### Validaciones de esta intervención

#### Suite completa Vitest

`npm test -- --reporter=dot`: **63 archivos, 441 pruebas aprobadas, 0 fallidas,
0 omitidas** en la última corrida. Base de staging: 385; primera ronda: 36 casos;
continuación: 19 casos en `b1-refund-recovery.test.ts` y uno del comando operativo.
Las 421 pruebas del primer cierre quedan como evidencia preliminar aceptada. Hubo fallos intermedios de fixtures/expectativas, corregidos
y verificados nuevamente; no se cuentan corridas repetidas como casos adicionales.

#### Pruebas unitarias, integración simulada y concurrencia

La continuación cubre confirmación sin webhook en CREATED/SUBMITTED/revisión,
carreras webhook/job, parciales adicionales, respuesta incierta con/sin ID,
auto-refund enviado, falta de inventario, ausencia de POST, status remoto no
confirmado, snapshot terminal sin acumulado y 150 refunds conocidos (100 + 50).
La prueba del comando verifica salida 1 ante revisión sin fallo HTTP.

Incluidas en Vitest, con adaptadores reales sobre fixtures en memoria. Las pruebas
dirigidas también pasaron; las nueve F14D se repitieron después de corregir el
acumulado inicial del escenario parcial. No se ejecutó MongoDB real o en contenedor.
Para probar los locks/índices de MongoDB sigue siendo necesario un replica set aislado.

#### Typecheck

`npm run typecheck`: aprobado. El build final también completó su comprobación
TypeScript. No se cambió la configuración de tipos.

#### Lint

`npm run lint`: 0 errores, 6 advertencias preexistentes por símbolos sin uso en
verify-phase2-flow, layout de tienda, header-search, process-mercado-pago-webhook,
checkout-actions.test y f14d-payment-flows.test. No se hicieron limpiezas ajenas al alcance.

#### Build de producción

`npm run build`: aprobado, Next.js 16.4.6. URI ficticia
`mongodb://127.0.0.1:1/lauril_b1_isolated?serverSelectionTimeoutMS=500`, APP_URL local,
Mercado Pago deshabilitado y telemetría deshabilitada en el proceso. Sin archivos
`.env` reales ni acceso remoto; las páginas con datos permanecen dinámicas.
Se restituye sólo el archivo next-env.d.ts regenerado por el build.

#### E2E aislados

`npm exec playwright test -- --config=e2e checkout-form-isolated.spec.ts --workers=1`:
**3 aprobados, 0 fallidos**, Chromium sin servidor ni DB. No se repitieron después
de cambios exclusivamente en pagos/admin, sin afectar el formulario de checkout.
Los seis E2E públicos no se ejecutaron: necesitan catálogo y base de pruebas
preparada, fuera de las conexiones permitidas de esta tarea. No se presentan como aprobados.

#### Revisión del diff

Revisión de reglas financieras, autorización previa a lectura pública de refunds,
alcance y archivos; `git diff --check` sin errores. Working tree B1 intencionalmente
modificado, sin stage, commit ni push. El directorio principal conserva sus cambios
previos. No hay cambios de esquema ni infraestructura que aplicar.

Recomendación: **el diff puede someterse a autorización de commit y preparar un
nuevo staging controlado**, sin ejecutar commit/push/deploy en esta tarea. No hay
fallos locales pendientes ni bloqueantes técnicos de staging identificados.

| Pendiente | Clasificación | Condición de cierre |
| --- | --- | --- |
| Regresión real de GET/ID de refund, carreras e índices/locks MongoDB | Bloqueante de producción | Ejecutar el plan remoto mínimo en staging aislado; fixtures no lo sustituyen. |
| Costo/plan de la nueva selección relacional con históricos | Bloqueante de producción | Medir explain y latencia; no se cambia schema para anticipar un resultado. |
| Refund incierto sin ID, envío inicial de auto-refund sin webhook, reserva inconsistente y estados avanzados | Bloqueante de producción | Aprobar responsable/procedimiento y resolver casos financieros activos con evidencia/auditoría. La confirmación conocida con ID sí está automatizada. |
| Refund iniciado sólo en Mercado Pago sin registro local | Bloqueante de producción mientras no exista control aprobado | Control diario de movimientos/reportes y responsable; automatización de importación futura es mejora pospuesta. |
| Incidencias persistentes/backoff OBS-14/15 | Mejora pospuesta | Alternativa B requiere aprobación de schema. Alternativa A conserva logs y revisión manual; no demuestra ausencia de cobro. |
| Casos históricos 404 o sin recurso con resultado financiero incierto | Bloqueante de producción si siguen sin resolver | Clasificar individualmente con evidencia; no borrar ni dar por cancelado externamente. |
| Riesgo runtime brace-expansion/source-map-js | Bloqueante de producción pendiente de parche o aceptación fundamentada | Ver diagnóstico npm; no bloquea pruebas de staging aislado. |
| Tooling vulnerable expuesto | Bloqueante de producción si existe exposición | Corregir o aislar; no se identificó esa exposición local. |
| Parches restantes de tooling/Effect/uuid sin ruta explotable demostrada | Mejora pospuesta | Mantenimiento dirigido, sin downgrades/force; reevaluar al cambiar exposición. |
| Seis E2E públicos y UX de retorno/horarios remotos | Bloqueante de producción | Ejecutar con entorno/catálogo de prueba; no repetir E2E de checkout aislado por cambios exclusivos de backend. |

Archivos adicionales de esta continuación: `prisma-payment-attempt-repository.ts`
(selección relacional), `scripts/reconcile-payments.ts` y su test (salida operativa),
y el nuevo `tests/b1-refund-recovery.test.ts`. También se ajustan finalizador,
contrato/gateway, adaptadores de confirmación/refund, reconciliador, fixtures y
tests financieros ya modificados en el primer cierre. No hay cambios adicionales
de presentación, autenticación, dependencias, esquema ni infraestructura.

### Vulnerabilidades npm

Auditoría npm del lockfile actual: **17 alertas, 6 high y 11 moderate**, ninguna
critical. No se ejecutó `audit fix`, ni se modificaron package.json/package-lock.
El HEAD B1 ya contiene Next.js/eslint-config-next 16.4.6 y Zod 4.6.7; no aparecen
como paquetes vulnerables directos en este resultado. Esto no demuestra riesgo cero.

D = directa; T = transitiva. Desarrollo es la declaración/uso, no una garantía de
exclusión del despliegue: Prisma/@prisma/config/Effect están marcados devOptional
en el lockfile. Source-map-js y dos ramas de brace-expansion están en el árbol
productivo/compartido. No se ejecutó instalación ni se alteró el lockfile.

| Paquete instalado | Tipo / uso | Severidad | Rango afectado informado | Parche mínimo / riesgo |
| --- | --- | --- | --- | --- |
| @prisma/config 6.19.3 | T; tooling devOptional | High | >=6.13.0-dev.1 por Effect | Effect 3.22.1, validar compatibilidad del padre; audit propone retroceder Prisma, no aceptado. |
| @typescript-eslint/eslint-plugin 8.68.0 | T; dev/lint | Moderate | 6.16.0–8.72.2 | Familia 8.73.0; riesgo bajo/moderado de reglas/tipos. |
| @typescript-eslint/parser 8.68.0 | T; dev/lint | Moderate | 6.16.0–8.72.2 | Familia 8.73.0; validar lint/TS. |
| @typescript-eslint/type-utils 8.68.0 | T; dev/lint | Moderate | 6.16.0–8.72.2 | Familia 8.73.0. |
| @typescript-eslint/typescript-estree 8.68.0 | T; dev/lint | Moderate | 6.16.0–8.72.2 | 8.73.0 depende de minimatch ^11.0.1; validado en metadata npm. |
| @typescript-eslint/utils 8.68.0 | T; dev/lint | Moderate | 6.16.0–8.72.2 | Familia 8.73.0. |
| @vitest/mocker 4.1.11 | T; dev/test | Moderate | <=4.1.11 | Vitest/mocker 4.1.12; parche, validar mocks. |
| brace-expansion 1.1.18 / 2.1.4 / 5.0.9 | T; prod/archiver y dev/lint | High | <=1.1.20; 2.0.0–2.1.6; 4.0.0–5.0.11 | 1.1.21 / 2.1.7 / 5.0.12 en cada rama; parches, validar glob/exportación. |
| Effect 3.21.0 | T; Prisma devOptional | High | <=3.22.0 | 3.22.1; validar CLI/config, el padre puede fijar versión. |
| ExcelJS 4.4.0 | D; ejecución administrativa | Moderate | >=3.5.0 por uuid | Sin actualización compatible verificada que resuelva uuid; no degradar a 3.4.0. |
| minimatch 10.2.6 | T; dev/lint | Moderate | >=7.0.0 <11.0.1 | 11.0.1 mediante familia typescript-eslint 8.73.0; evitar override mayor aislado. |
| Prisma 6.19.3 | D dev declarada; devOptional instalado | High | >=6.13.0-dev.1 por Effect | Resolver Effect con padre compatible o parche transitivo validado; no retroceder a 6.12.0 a ciegas. |
| source-map-js 1.2.1 | T; Next/PostCSS/Tailwind, compartida | High | >=1.0.0 <1.2.2 | 1.2.2; parche, validar build. |
| typescript-eslint 8.68.0 | T; dev/lint | Moderate | <=8.72.2 | 8.73.0, mínima familia estable verificada tras el rango. |
| uuid 8.3.2 | T; ejecución vía ExcelJS | Moderate | <11.1.1 | 11.1.1 corrige, pero cambia major/API; no forzar bajo ExcelJS sin validación específica. |
| Vite 8.2.2 | T; dev/test | High | Advisories >=8.2.0 <=8.2.3 | 8.2.4; el rango agregado de audit muestra hasta 8.2.2, se usa el rango conservador de los advisories. |
| Vitest 4.1.11 | D; dev/test | Moderate | 2.1.0-beta.1–4.1.11 | 4.1.12, junto al Vite corregido compatible. |

Aplicabilidad y decisión comercial:

- Vite/mocker: requieren servidor/herramientas expuestos o rutas de desarrollo
  afectadas. La app se construye/inicia con Next y Vitest corre en modo run. No
  se demostró esa exposición en la configuración local. **Bloqueante de producción
  si se expone tooling vulnerable**; actualizar antes de uso compartido. Sin esa
  exposición, mantenimiento pospuesto separado del cierre de pagos.
- Lint/minimatch/brace: patrones maliciosos pueden agotar CPU/stack. No se encontró
  una entrada pública de glob; ExcelJS administra imports XLSX y exportación, sin
  glob enviado por cliente en las rutas inspeccionadas. La rama de ejecución de
  brace-expansion debe parchearse o contar con evaluación/aceptación explícita del
  riesgo antes de apertura comercial: **bloqueante de producción pendiente**.
- Source-map-js: necesita procesar offsets de mapas hostiles; no se identificó un
  endpoint público para subir source maps. Está presente en el árbol de ejecución:
  parche 1.2.2 o aceptación fundamentada antes de apertura: **bloqueante de producción
  pendiente**, no de staging aislado.
- Effect: requiere Schema.TemplateLiteral con entradas explotables; la aplicación
  no usa esa API, llega por configuración Prisma. No se demostró entrada pública.
  No tratar devOptional como ausencia garantizada. Mantenimiento pospuesto con
  validación del CLI y de despliegue; nunca aceptar el downgrade sugerido sin estudio.
- uuid: requiere v3/v5/v6 con buffer externo. El antecedente de ExcelJS es v4 y no
  se encontró uso vulnerable en el código de aplicación. No bloquea por sí solo
  staging/apertura bajo esa configuración; mejora pospuesta con seguimiento upstream.

Los parches indicados se consultaron con npm view (sólo metadata); versiones y
árbol instalado quedan en tmp/b1-hardening-validation. Ninguna alerta prueba por
sí sola ejecución remota en la tienda; las prioridades anteriores distinguen
presencia, alcanzabilidad e incertidumbre y no declaran riesgo cero.

Los conteos agrupan paquetes afectados, no 17 vulnerabilidades independientes
demostradas en rutas públicas. El árbol instalado se consultó con `npm ls --all
--json`; resultados de auditoría y validaciones se conservan localmente en
`tmp/b1-hardening-validation/`, ignorado por Git.

### Regresión propuesta para staging

Después de autorización separada, desplegar el diff revisado sólo en staging y:

1. Repetir MP-01 a MP-05 con cuentas y productos de prueba, incluidas ambas
   resoluciones de expiración/acreditación y callbacks simultáneos reales.
2. MP-06: created/null sin transacciones sigue PENDING; referencia/importe
   inconsistentes requieren revisión; 404 mantiene datos; auth/503 detienen lote.
   Verificar avance del checkpoint y atención operativa de skips/errores.
3. MP-07/08: varios parciales y último parcial que completa el total, FULL del
   saldo restante, doble clic y reenvío del formulario tras confirmación. Comparar
   original = reembolsado + saldo y confirmar registros locales sin modificar SALE.
4. Simular POST demorado/timeout y webhook adelantado/perdido: misma operación/key,
   acumulado no decreciente, confirmación sin degradación y escalado cuando corresponda.
5. Comprobar índices únicos/parciales y carreras en MongoDB de pruebas, con una sola
   SALE y liberación por pedido, sin usar staging/producción desde esta tarea.
6. Comprobar mensajes/horarios desde servidor UTC y navegador con otra zona;
   capturar retorno automático/manual y tiempos reales del simulador, sin modificar
   parámetros para forzarlo. Ejecutar los seis E2E públicos con catálogo aislado.

Plan remoto mínimo de esta continuación: confirmar un FULL y varios PARTIAL conocidos
sin entregar webhook; repetir con webhook concurrente, POST incierto con/sin ID y
auto-refund de pedido expirado. Verificar cero POST desde el job, una sola operación,
acumulado/saldo correctos, SALE e inventario intactos, revisión/exit 1 cuando falta
correlación y posterior recuperación con evidencia. Medir consulta relacional y
checkpoint entre corridas; comprobar que históricos sin refund abierto no generan GET.

No se recomienda declarar cierre productivo basándose sólo en MP-01 a MP-08.

## Continuidad de la regresión financiera B1 — GOAL-B1-01

### Referencia y procedencia de las evidencias

Base: worktree `.worktrees/b1-integration`, rama `codex/b1-integration`, commit
`008264ea069d4c98f60cc8b1634db2b2caf19b3a`. Al iniciar este Goal se comprobó
localmente la ruta, rama, HEAD y working tree limpio. Fecha documental: 30/11/2026.

La matriz siguiente fue suministrada por el propietario desde el ChatGPT Director.
También informó como aprobados: **441 pruebas automatizadas locales**, **MP-01 a
MP-08**, **PASO 21: preparación del release**, **PASO 22: activación de staging**,
**PASO 23: verificación posterior** y **REG-09: presentación, reembolsos, importes,
horarios argentinos y estados, 10/10**. Se conservan como evidencia informada por
el propietario, no reproducida en este Goal. La documentación histórica anterior
permanece como antecedente; no ordena repetir pruebas ni desplegar nuevamente.

**Avance de regresión dirigida: 3/10. REG-01, REG-02 y REG-09 aprobados para los
escenarios informados por el propietario; REG-09 conserva 10/10.** PASOS 27–38,
sobre `69acd91`, validan el defecto original OBS-16 para created/null y
waiting_retry. Created/created, procesamiento, revisión y bloqueos no contrastados
siguen pendientes. No habilita producción ni demuestra otro intento tras rechazo terminal.

### Matriz histórica del 30/11/2026 y responsabilidades

| ID | Escenario | Estado |
| --- | --- | --- |
| REG-01 | Pago aprobado y reintento | Aprobado en el escenario integrado informado (PASOS 30–37); nuevo intento tras rechazo terminal sólo con cobertura simulada previa |
| REG-02 | Clasificación created / null | Aprobado (PASOS 25B/26) |
| REG-03 | Reembolso sin webhook | Pendiente de evidencia integrada; ensayo local aislado en GOAL-B1-02 |
| REG-04 | Webhook y reconciliación concurrentes | L verificada en GOAL-B1-03; MP/staging pendiente |
| REG-05 | Reembolsos parciales acumulativos | Aprobada en #10032/8fde510: secuencia manual, integridad local/inventario y cotejo externo de los tres refunds procesados completos |
| REG-06 | Acreditación tardía y auto-reembolso | Parcialmente validada: expiración, cancelación, liberación/integridad de inventario, detección de acreditación tardía y generación del FULL comprobadas; pendiente exclusivamente confirmación externa del FULL antes de producción por HTTP 422 unprocessable_content |
| REG-07 | Timeout y recuperación financiera | #10021 aporta correlación no demostrada y bloqueo seguro informados; no acredita timeout ni recuperación |
| REG-08 | Índices y rendimiento MongoDB | Parcialmente validada: índices/selector/rendimiento conservados; solución operativa del conciliador aceptada y diferida a la etapa final de B1, sin autorización de instalación/activación actual |
| REG-09 | Estados, presentación y horarios | Aprobado 10/10 |
| REG-10 | Procedimiento operativo de recuperación | Parte operativa aceptada: Persona B responsable operativa y propietario/desarrollador responsable técnico; recuperaciones técnicas integradas no demostradas permanecen pendientes |

**Evidencia manual informada por el propietario — 30/11/2026:** en staging,
commit `8fde510a3260036d9ad403ddba9a762a4b5fa1ac`, #10032 completó parciales de
150000 y 100000 centavos confirmados con referencias externas diferentes, y FULL
del saldo de 200000 con referencia externa. Historial final informado:
«Reembolso parcial → Reembolsado», 30/11/2026 17:27:23, según pantalla; el defecto
de #10021 no se reprodujo. Se conservan los nueve casos locales dirigidos,
typecheck y build aprobados de la corrección, sin repetirlos.

**Lectura staging comprobada:** salida mongosh adjunta por el propietario
(`Texto pegado.txt`), capturada el 30/11/2026 a las 20:51:04.577 UTC, base
`lauril_ecommerce_staging`. #10032 y su único intento están REFUNDED; importe y
acumulado 450000 centavos, saldo cero. Exactamente tres solicitudes CONFIRMED del
mismo intento, referencias únicas y ninguna solicitud sin resolver:

| Tipo | Importe (centavos) | Referencia externa registrada localmente | Confirmado UTC, 30/11/2026 |
| --- | ---: | --- | --- |
| PARTIAL | 150000 | `REF01M8Q26DCBWGM3M3687YBP2GWY` | 20:26:32.227 |
| PARTIAL | 100000 | `REF01M8Q272YBK08XVBXQXCQ7Y9A7` | 20:26:55.960 |
| FULL | 200000 | `REF01M8Q281CANFK8TVF8WYASDR2M` | 20:27:23.966 |

Recurso externo del intento: `ORDTST01M8Q20FSSG55HS4X70YJDXK0Y`. El ítem registra
una unidad y su inventario una única SALE de cantidad -1, stock 96 → 95 el
30/11/2026 a las 20:25:18.244 UTC; stock actual 95, reservado 0. No hay movimientos
positivos desde el primer reembolso hasta la captura ni otras SALE vinculadas al
pedido. `allOriginalSalesMatch=false` es un falso negativo de la consulta: produjo
`expectedQuantity="01"` por coerción de cantidad y esperaba incorrectamente una
SALE positiva; la implementación registra `quantity: -sale.quantity`. Se evalúan
los valores originales, sin repetir la consulta ni modificar código funcional.

La lectura acredita integridad y ausencia de duplicados locales. No contiene
respuesta de Mercado Pago y no se encontró un artefacto externo con los tres IDs
exactos para cotejar. Único pendiente de cierre REG-05: evidencia autoritativa de
ese mismo recurso que muestre esas tres referencias procesadas, con importes
150000/100000/200000 centavos y sin operaciones adicionales. No se requiere otra
prueba financiera ni repetir las comprobaciones locales.

#10021, según capturas descritas por el propietario: original 450000 centavos,
primer parcial 150000 confirmado con referencia; segundo parcial 100000 en
revisión sin referencia, solicitado/enviado el 30/11/2026 17:03:00 según pantalla;
acumulado 250000 y saldo 200000, con nuevas solicitudes bloqueadas. Es evidencia
de contención de una correlación incierta para REG-07/10, no de timeout,
recuperación ni cierre operativo. No se interviene en ese pedido. La nueva
autorización permite sólo documentación B1 y comprobaciones de lectura; no
reactiva la propuesta histórica de reembolsos sobre #10021.

**REG-06 — diagnóstico operativo informado, 30/11/2026:** #10033, SKU BAT-003,
cantidad 1, total 450000 centavos, creado 17:57:22 y vencido 18:12:22 (hora de
pantalla). A las 18:21 sigue PENDING_PAYMENT, reserva no liberada y sin cancelación
en historial. El diagnóstico VPS capturado a las 21:21:01.889547 UTC muestra
`lauril-staging-b1` online, PID 1098561, release `b1-8fde510`, HEAD
`8fde510a3260036d9ad403ddba9a762a4b5fa1ac`, services=[] y cron=[]. Es evidencia de
ausencia de un expirador identificable por ese diagnóstico, compatible con una
carencia operativa de staging; no prueba ausencia de cualquier wrapper opaco.
El commit de la corrección de refunds no incorporó scheduler. Se prepara una
propuesta independiente en OPERATIONS.md, sin instalarla ni activarla. Antes de
autorizarla debe leerse el conjunto completo de pedidos vencidos elegibles de
staging: el job existente procesa hasta 100 por ejecución, no sólo #10033.
Se conserva #10033 sin pago ni expiración manual, sujeto a comprobar que continúa
sin acreditación/SALE y que su checkout original permite el recorrido posterior.

**REG-06 — primera expiración programada comprobada con evidencia aportada:** el
propietario instaló y habilitó el servicio/timer independientes de staging. Las
prelecturas de las 21:40:53.786 y 21:40:56.287 UTC validaron exclusivamente #10033,
450000 centavos, BAT-003 × 1, intento PENDING, approved_at=null, reembolsado 0,
sin SALE. El lanzador confirmó lectura autenticada con la configuración existente
de staging y release `b1-8fde510`; no se imprimieron credenciales. La ejecución
programada comenzó 30/11/2026 21:45:58 UTC y terminó 21:46:00 UTC (18:45:58–18:46:00
ART), Result=success, ExecMainStatus=0, expired=1, con adquisición de flock
registrada. No hubo invocación manual del expirador en el procedimiento aportado.
Las capturas posteriores muestran #10033 CANCELLED, reserva liberada el
30/11/2026 18:45:59 ART y transición Pendiente de pago → Cancelado por Sistema,
motivo «La reserva venció sin confirmación de pago». En cliente ya no hay botón
de pago y aparece el mensaje correcto de cancelación. La incidencia visual previa
no se considera corregida: sólo dejó de manifestarse al cambiar el estado.
Esto acredita cancelación/liberación registradas tras la primera activación del
nuevo timer, no la rama completa de REG-06 ni el stock reservado efectivo, el
stock físico o ausencia de SALE posteriores. Siguiente paso autorizado: lectura
puntual de #10033 y BAT-003 antes de evaluar el pago desde el checkout original
de Mercado Pago de Prueba; no generar otro pedido, pago ni reembolso.

**REG-06 — lectura previa a acreditación tardía recibida:** captura mongosh de
30/11/2026 21:52:57.018 UTC (18:52:57.018 ART), base
`lauril_ecommerce_staging`. #10033 sigue CANCELLED, reserva liberada a las
21:45:59.788 UTC, cancelación en historial a las 21:45:59.991 UTC. BAT-003 × 1,
inventario `88c81a30-d8b9-489a-8013-ef7068b61383`: físico 98, reservado 0,
disponible 98, versión 7. Sin movimientos físicos desde la creación del pedido
ni movimientos/SALE vinculados a #10033; el último movimiento físico anterior
termina en 98. Todos los checks de la lectura son true. El único intento
`723976a5-0e3f-4862-8ff6-bb5fb77906fe` permanece PENDING, proveedor created/null,
importe 450000, approved_at=null y reembolsado 0; refunds=[]. Recurso original:
`ORDTST01M8Q3Z728TKAQE2KDRZAM3DGV`. Quedan acreditadas la liberación efectiva y
la integridad local de inventario antes del siguiente paso. No es prueba de
acreditación externa ni de disponibilidad del checkout. Próxima comprobación:
inspeccionar exclusivamente el checkout original de Prueba, sin confirmar aún
el pago ni crear otro recurso. REG-06 continúa abierta por acreditación tardía
y confirmación del único auto-FULL; no se repiten consultas ni pruebas aprobadas.

**REG-06 — acreditación tardía informada y capturas posteriores:** el propietario
completó el pago de Prueba de 450000 centavos exclusivamente desde el checkout
original de #10033, aproximadamente el 30/11/2026 18:58 ART, operación Mercado Pago
`192564218456`. No efectuó reembolso manual. Las capturas mantienen CANCELLED,
la liberación original 18:45:59 ART y el historial sin transición a Pagado. El
intento aparece REQUIRES_REVIEW con proveedor processed/accredited y el mismo
recurso `ORDTST01M8Q3Z728TKAQE2KDRZAM3DGV`. Se observa una solicitud total de
450000 centavos creada 18:57:58 ART, sin estado/referencia externa informados,
envío pendiente y confirmación pendiente; acumulado confirmado 0. El cliente
muestra «Reembolso solicitado. Esperamos la confirmación de Mercado Pago».
No se atribuye CONFIRMED ni envío efectivo a esas capturas. Próximo paso: única
lectura de solicitud, intento, eventos, checkpoint e inventario de este caso.

Límite diagnóstico relevante: approved_at puede permanecer null en la ruta de
acreditación tardía sobre CANCELLED, porque se conserva el valor local anterior;
refund.created_at y event.received_at son fechas de observación, no la fecha
autoritaria de acreditación del proveedor. El reconciliador existente realiza
GET/confirmación, no el POST inicial del auto-FULL. El timer recién instalado es
exclusivamente de expiración y no demuestra existencia ni ejecución de un
scheduler de reconciliación. Si persiste CREATED sin submitted_at/ID, no consta
envío local confirmado; MongoDB por sí solo no distingue preparación por GET,
envío interrumpido, timeout o falta de notificación auténtica. No repetir el envío
ni ejecutar manualmente el reconciliador para inferir la causa.

**REG-06 — lectura de seguimiento aportada, 30/11/2026 22:05:32.605 UTC:** salida
mongosh adjunta (`Texto pegado.txt`). #10033 continúa CANCELLED, sin transición a
Pagado, con liberación original 21:45:59.788 UTC preservada. Físico 98, reservado
0, versión 7, cero movimientos/SALE y cero cambios físicos desde su creación.
Existe exactamente una solicitud FULL de 450000 centavos,
`fd13da27-7898-4ea1-9299-c6665ff80689`, del intento/recurso originales: CREATED,
sin provider_refund_id, submitted_at, confirmed_at ni failure_code; creada y
actualizada a las 21:57:58.695 UTC. El intento sigue REQUIRES_REVIEW,
processed/accredited, approved_at=null, acumulado reembolsado 0 y updated_at
21:57:59.254 UTC. No hay confirmación de refund ni referencia externa local.

Dos eventos auténticos order.processed constan FAILED, recibidos a las
21:57:58.695 y 21:58:00.623 UTC, ambos sin processed_at. Esto acota la incidencia
al procesamiento fallido del webhook, tras prepararse una única solicitud local;
no es evidencia suficiente para determinar el error HTTP ni demostrar ausencia
de intentos POST. El checkpoint de reconciliación conserva versión 26, ciclo
cerrado y updated_at 16:50:58.422 UTC, anterior al caso: no aporta evidencia de
seguimiento posterior. La ausencia de seguimiento no explica por sí sola el
fallo inicial, y el reconciliador GET-only no envía el FULL pendiente. Se requiere
únicamente leer la trazabilidad payment.provider_http del recurso original para
distinguir respuesta HTTP, timeout/red o fallo posterior; no reenviar webhooks,
ejecutar jobs ni crear otra solicitud. REG-06 permanece abierta.

**REG-06 — trazas de transporte aportadas para #10033:** el filtro PM2 devuelve
10 registros del recurso original: dos GET state con respuesta 200 y dos POST
refund, ambos con respuesta HTTP 422. Los POST tienen requestId
`0276374f-ce9a-496d-8b5e-0945c4dee610` y
`04073a65-892e-401c-880e-c7ab218f89d9`; ambos usan la misma huella de idempotencia
`096db3dfc80ea3a0c3ddb889a9fca4445887b031ed41341c6472e5c54b6a4572`.
dispatch/response/failed son fases de cada envío, no tres operaciones: la evidencia
muestra dos intentos de transporte para una misma solicitud/clave, no dos
reembolsos confirmados. Las respuestas 422 acreditan un rechazo HTTP de Mercado
Pago en esos intentos; no una mera espera de confirmación local. No hay timeout
sin respuesta HTTP en esas trazas. Continúa pendiente determinar el código
sanitizado y motivo exacto del 422: el instrumento registra HTTP, pero no
providerCode. CREATED y los webhooks FAILED son compatibles con un error tratado
como transitorio (el código contempla INVALID_REQUEST con providerCode
unprocessable_content), sin demostrar esa clasificación por sí solos; tampoco
excluyen un fallo posterior de persistencia. No se registra una causa exacta
inventada. El expirador no origina estos POST y el reconciliador GET-only no
reintenta el envío inicial. No repetir POST/webhooks ni ejecutar jobs para obtener
el error. REG-06 permanece pendiente de devolución confirmada e identificación
de la respuesta del proveedor, conservando la integridad local ya verificada.

**REG-06 — código HTTP 422 confirmado en el panel oficial de Mercado Pago:**
capturas aportadas por el propietario para la aplicación Lauril Ecommerce.
Primer rechazo el 30/11/2026 21:58:00 UTC, request ID del proveedor
`b820e386-8c7d-426f-ab18-bc77cd27950e`, duración 574 ms; segundo a las 21:58:01
UTC, request ID `6e0f41b1-e6ce-43f0-81cc-94fa52dc6f10`, duración 285 ms. Ambos
responden únicamente `{"errors":[{"code":"unprocessable_content"}]}`. Estos IDs
son del proveedor y no deben confundirse con los UUID locales de transporte ni
sus duraciones. Queda comprobado el código, no un motivo de negocio más preciso
ni su carácter temporal. La excepción existente para ese código explica el
tratamiento transitorio esperado: conserva CREATED y propaga fallo al webhook.
No se infiere insuficiencia de saldo ni que una espera garantice éxito.

Siguiente evidencia: GET directos de sólo lectura a las dos Orders originales
de #10032 y #10033 con las credenciales existentes de staging; emitir sólo
estados/importes y referencias sanitizadas. Para #10033, si existe refund remoto
no se reenvía: debe correlacionarse con la solicitud original antes de evaluar
confirmación local. Sin refund remoto, completar CREATED implica enviar un POST,
no una recuperación GET; sigue sin autorización en esta etapa. El runner recover
actual exige SUBMITTED e ID conocido, por lo que no sirve directamente para este
CREATED sin referencia. No cambiar clave ni asociar sólo por importe/horario.

Propuesta sin implementar para evitar CREATED indefinido: registrar el código
sanitizado también en errores transitorios, seguimiento GET de la operación y
escalamiento acotado a revisión/responsable sin nuevos envíos ciegos. La regla de
24 h existente depende de que se ejecute el reconciliador y observe un estado
que alcance esa rama; no es garantía general ante todos los snapshots, ni crea
un scheduler. No se habilita ninguno ni se añade un mecanismo de POST automático
en este diagnóstico. Preservar identidad, clave e inventario.

**Cotejo externo y cierre de REG-05 — GET aportados, 30/11/2026:** captura de
22:30:43.121–22:30:44.170 UTC, dos GET HTTP 200, release `b1-8fde510`, PID 1098561,
configuración existente de staging. #10032: request ID de consulta del proveedor
`385e032a-a456-41d0-ba04-22793ee2a79e`, Order refunded/refunded y único pago
`PAY01M8Q2478T3QZ2RGPRJS9GHG9T`, referencia `192542043652`, también refunded.
Original/acreditado 450000 centavos. La lista explícita devuelve exactamente los
tres IDs de la tabla local, todos processed y asociados a esa misma transacción:
150000 (`3622560188`), 100000 (`3622560352`) y 200000 (`3622558726`) centavos, donde
los valores entre paréntesis son reference_id del proveedor. Acumulado 450000,
saldo 0 y ningún refund sin procesar. Coinciden las tres referencias REF locales
con las externas, sin duplicados locales ni externos en las capturas. Junto con
la secuencia manual, el rechazo de pestaña obsoleta y la integridad de inventario
ya documentados, se cierra REG-05 para el escenario aceptado; no se atribuye
prueba de doble clic simultáneo ni de concurrencia real REG-04. Estado integrado
vigente: REG-01/02/05/09 aprobadas, 4/10; B1 continúa sin aprobación completa.
Los recuentos 3/10 previos corresponden a sus cortes históricos.

**REG-06 — estado externo actual de #10033 en esa lectura:** request ID del GET
`cf312030-199f-4f27-ae2f-4d6227df8b0e`, Order processed/accredited, importe y
acreditado 450000. Pago único `PAY01M8Q7DXGN31F9Z85G27VKDGT3`, referencia
`192564218456`, coincide con la operación informada del checkout original.
last_updated_date=21:57:57.91 UTC; no se interpreta como fecha específica de
aprobación. La respuesta no contiene la propiedad refunds; el normalizador
muestra refunds=[] y cero devuelto observado, saldo aritmético observado 450000,
pero balanceConclusive=false por ausencia de lista explícita. No es fallo del
GET ni evidencia de refund confirmado. No existe en este artefacto un ID externo
que permita confirmar directamente la solicitud local CREATED mediante GET/CAS.
No inferir un procesamiento oculto ni autorizar otro POST por ese saldo calculado.
Los dos 422 conocidos siguen sin motivo de negocio más detallado; la espera no
prueba que la causa haya desaparecido. Una recuperación que requiera enviar la
devolución es una operación financiera nueva de transporte sobre la MISMA
solicitud/clave, no una simple lectura; continúa sin implementarse ni ejecutarse.

**Decisión vigente del propietario sobre REG-05/06:** conservar REG-05 aprobada
y toda su evidencia. REG-06 se acepta parcialmente con expiración, cancelación,
liberación/integridad del inventario, detección de acreditación tardía y generación
de la solicitud FULL comprobadas. Queda exclusivamente pendiente la confirmación
externa de ese FULL, cuyo envío recibió HTTP 422 unprocessable_content en Prueba;
debe resolverse en la validación final antes de producción. No se considera
REG-06 completamente aprobada ni se atribuye el rechazo a un defecto del ecommerce
o a una limitación confirmada del entorno de Prueba. Se detiene la investigación
de #10033 en esta etapa; no intervenir tampoco sobre #10021. Los apartados previos
de diagnóstico/recuperación se conservan como antecedentes, no como autorización
para continuar esas operaciones. La próxima validación independiente es la
aceptación operativa de REG-10, mediante las evidencias ya obtenidas, sin nuevos
envíos ni cambios de estado; no acredita una recuperación financiera no ejecutada.

**REG-10 — aceptación operativa expresa del propietario:** responsable operativa:
Persona B de Lauril, encargada de ventas, administración y finanzas. Responsable
técnico: propietario y desarrollador del ecommerce. Persona B revisará diariamente
solicitudes abiertas, estados en revisión e incidencias mediante las herramientas
administrativas disponibles. Ante referencia faltante, timeout, HTTP 404, saldo
discordante o incertidumbre financiera, conservará evidencia y escalará al técnico
antes de cualquier nuevo envío. También escalará la ausencia de confirmación por
24 horas; el riesgo de duplicación exige escalamiento inmediato. Sólo se cierra
con consistencia local/externa de identidad, importe y estado, nunca por importe
solamente. Persona B no ejecuta comandos VPS, modifica MongoDB ni realiza
recuperaciones financieras técnicas. Estas reglas quedan aceptadas como
procedimiento operativo.

La aceptación cubre responsabilidades, control, escalamiento y criterio de cierre;
no demuestra recuperaciones técnicas aún no contrastadas, resolución de #10021,
confirmación del FULL de #10033 ni aprobación íntegra de REG-10. Se conservan REG-05
cerrada y REG-06 parcialmente validada con su pendiente externo antes de producción.
No se interviene en ninguno de esos dos pedidos. La siguiente validación
independiente es REG-08: lectura acotada de índices y selector/explain mediante
el modo audit de la instrumentación existente, sin ejecutar conciliación ni
operaciones financieras. Las verificaciones de scheduler/locks de conciliación
siguen separadas de la expiración de pedidos y no se consideran acreditadas por
el timer de expiración instalado. No se repiten las pruebas locales aprobadas.

**REG-08 — captura única audit staging aportada:** ejecutada el 30/11/2026
23:40:44.968–23:40:46.853 UTC, base `lauril_ecommerce_staging`, release
`b1-8fde510`, HEAD `8fde510a3260036d9ad403ddba9a762a4b5fa1ac`, instrumento SHA256
`0ded6fcc123c891203aaf28721006927d99275c344b667c1d9c9038c94fe18c2`.
Evidencia privada del VPS:
`/root/ecommerce-lauril-staging/deployment-records/reg08-audit-VzlGUa/evidence.json`.
Exit 0 y status=captured. El selector real, incluido el filtro relacional de
refunds, devolvió 13 candidatos de un máximo 25 en 42,421834 ms, por debajo del
umbral aprobado de 2000 ms; cutoff 23:35:45.108 UTC, checkpoint versión 26,
sin cursor. Volumen observado: 30 intentos y 11 refunds, sin carga sintética.

Las validaciones del instrumento comprobaron los índices requeridos, claves,
unicidad y filtros parciales de intentos, refunds, eventos y SALE. El explain
capturado muestra IXSCAN de `payment_attempts_reconciliation_cursor_idx`, 30
documentos/30 claves examinadas y usedDisk=false. Los 4 ms corresponden al tramo
de ejecución del cursor expuesto por las estadísticas sanitizadas; no se atribuye
esa cifra a la duración total de toda la agregación. nReturned=30 de ese tramo
previo a los filtros relacionales no contradice los 13 candidatos finales ni
viola el límite de página 25. El maxTimeMS servidor del explain fue 2000; el
umbral Prisma se verifica al retornar la consulta, no cancela su ejecución a 2 s.
El unique=false emitido para _id_ es producto de normalizar el atributo unique
ausente mediante !!unique, no evidencia de pérdida de la unicidad inherente de _id.

Se acepta esta evidencia de índices/selector/rendimiento para el volumen actual
de staging; no representa rendimiento productivo ni prueba nuevas carreras.
No se ejecutó conciliación ni se modificaron índices/pedidos desde la captura.
REG-08 sigue parcial: falta contrastar la configuración y exclusión operativa
del scheduler de conciliación de staging con sus registros existentes; el timer
de expiración no la sustituye. No repetir esta captura ni los tests U/L aprobados.

**REG-08 — diagnóstico operativo de conciliación aportado:** captura de sólo
lectura del 30/11/2026 23:51:54.919 UTC. PM2 `lauril-staging-b1` online, PID
1098561, release `b1-8fde510`, HEAD `8fde510a3260036d9ad403ddba9a762a4b5fa1ac`.
La configuración de la aplicación apunta a `lauril_ecommerce_staging` y
`staging.tecnoclean.shop`, Mercado Pago habilitado y token presente, sin exponerlo.
Esto describe la aplicación, no un conciliador independiente en ejecución.

Las unidades `lauril-staging-b1-reconcile-payments.service` y
`lauril-staging-b1-reconcile-payments.timer` devuelven LoadState=not-found,
inactive/dead, sin FragmentPath, DropInPaths ni habilitación. services=[],
timers=[], cron=[], pm2Reconcilers=[], locks=[], discoveryReadable=true:
faltan las unidades esperadas y no se detectaron alternativas en el alcance
inspeccionado. No se afirma ausencia universal de wrappers opacos ni de crontabs
de otros usuarios. No existen aquí frecuencia, bloqueo ni ejecuciones de ese
servicio que puedan acreditarse. La captura de índices/rendimiento ya validada
se conserva y no se repite; REG-08 continúa parcial por este faltante operativo.

Solución mínima propuesta, sin instalar ni activar: reutilizar el patrón del
expirador con lanzador independiente que resuelva el release activo, compruebe
base/host y configuración de staging y registre resultados sanitizados; ejecutar
el `db:reconcile-payments` existente bajo Type=oneshot y
`/run/lauril-staging-b1-reconcile-payments.lock`, flock -n -E 75. Timer propio:
primera activación a 5 min, posteriores 10 min después del final, precisión 30 s.
Requiere revisión del conjunto seleccionable y autorización separada: el job hace
GET externos pero actualiza snapshots/estados y checkpoint locales, y puede
alcanzar #10021/#10033. No activarlo mientras esas intervenciones sigan excluidas.
No modifica producción ni resuelve por sí solo el POST 422 del FULL de #10033.
No se crean scripts ni se aplican cambios operativos en este diagnóstico.

**REG-08 — solución operativa aceptada y diferida por el propietario:** conservar
las comprobaciones aprobadas de índices y rendimiento, sin repetirlas. Pendientes
exclusivos de la etapa final de B1: instalar servicio y timer de conciliación de
staging; resolver release dinámico y demostrar aislamiento de producción; lock
exclusivo; frecuencia de diez minutos después de finalizar cada ejecución;
registros sanitizados; comprobar y autorizar previamente el alcance financiero;
observar la primera ejecución programada y verificar sus resultados. Esta
aceptación del diseño no autoriza implementar, instalar ni activar ahora.
Permanecen excluidas las intervenciones sobre #10021 y #10033.

**Continuidad bajo las restricciones vigentes:** no queda una REG independiente
que pueda completarse sólo repitiendo lecturas o pruebas ya aprobadas. REG-05
permanece cerrada; REG-06 y REG-08 parciales; parte operativa de REG-10 aceptada.
Dependencias para el cierre: (1) puesta en marcha y comprobación del conciliador
staging, con autorización de alcance; (2) confirmación externa del FULL pendiente
de REG-06 tras el 422, sin atribuir una causa no demostrada; (3) evidencia integrada
segura y autorizada de REG-03 (recuperación sin webhook), REG-04 (concurrencia real
webhook/conciliación), REG-07 (timeout/recuperación sin duplicación) y la parte
técnica aún no demostrada de REG-10. Reutilizar U/L y evidencia real existentes;
no fabricar fallos, nuevos pagos ni carreras para cerrar criterios. Si un caso no
puede obtenerse con seguridad, requiere una decisión explícita del propietario
antes de declarar cerrado B1; no se convierte en aprobado por falta de escenario.
La incidencia visual registrada conserva pendiente su corrección o decisión
expresa de aceptación; no se transforma en una nueva prueba REG ni se corrige ahora.

**Incidencia visual registrada, sin corregir:** en la página del cliente de
#10033 el botón desaparece al vencer `reservationActive`, pero sigue el mensaje
«Podés continuar pagando en Mercado Pago. Usarás el mismo pago». El presentador
considera el intento de pago, sin contexto del vencimiento; la alternativa de
mensaje por cancelación sólo se aplica cuando el pedido ya está CANCELLED. El
botón y StartPaymentCheckout sí bloquean iniciar/continuar desde la tienda con
reserva vencida. Este defecto de presentación no demuestra liberación de reserva
ni explica la falta de ejecución del expirador. No se modificó código funcional.

Codex prepara localmente y analiza evidencia sanitizada. Las validaciones manuales
en staging y todas las operaciones en VPS, Atlas o Mercado Pago corresponden al
propietario. Esta ficha no autoriza nuevas operaciones remotas, financieras,
despliegues ni ejecuciones del reconciliador.

| REG | Validación local reutilizable | Evidencia integrada pendiente / aceptación a contrastar |
| --- | --- | --- |
| REG-01 | Clasificación, reintentos y deduplicación. | Reintento técnico con mismo recurso/clave; aprobación con una sola transición y SALE por inventario/pedido. Nuevo intento tras rechazo/cancelación según política vigente. |
| REG-02 | Matriz created/null e integridad. | Caso nominal aprobado por el propietario en PASOS 25B/26; variantes locales y checklist conservados abajo. Continuación de checkout: OBS-16 pendiente de staging. |
| REG-03 | Seguimiento de refunds locales abiertos. | Confirmación por GET de refund conocido sin nuevo POST; acumulado correcto, SALE e inventario intactos. Sin solicitud local corresponde control manual. |
| REG-04 | Intercalaciones webhook/job y guardas simuladas. | Concurrencia real sin duplicación de venta/operación ni degradación de estados. |
| REG-05 | Acumulados, saldo y formulario obsoleto. | Original = reembolsado + saldo; último parcial o FULL del saldo completa el total, sin restock. |
| REG-06 | Carrera expiración/acreditación y recuperación. | Si gana expiración: CANCELLED, reserva liberada, cero SALE y una operación FULL. Job prepara sin POST; envío inicial por webhook auténtico o intervención autorizada. |
| REG-07 | Timeout, POST demorado y snapshots atrasados. | Misma operación/clave; confirmación con correlación suficiente. Sin ID/evidencia suficiente permanece revisión, sin reenvío ciego. |
| REG-08 | Contratos de selección/checkpoint y concurrencia local conservados. | Índices y selector/explain staging verificados sobre 30 intentos/11 refunds, umbral 2 s; pendiente configuración/exclusión operativa del conciliador, sin extrapolar a producción. |
| REG-09 | Cobertura existente de presentación y horarios. | Conservar 10/10; repetir sólo aspectos afectados por cambios posteriores o evidencia contradictoria. |
| REG-10 | Procedimiento y salidas operativas simuladas. | Responsables, control diario, escalamiento y criterio de cierre aceptados; no sustituye la comprobación de recuperaciones técnicas integradas pendientes. |

Los criterios detallados corresponden al plan técnico aprobado para preparar la
regresión; no son evidencias de ejecución ni autorizaciones financieras. Cualquier
criterio adicional no documentado se propondrá para aprobación antes de cerrar
un REG. Sigue pendiente aprobar responsables/procedimientos para refunds inciertos,
reservas inconsistentes, estados avanzados, históricos y correcciones puntuales.
No asociar refunds sólo por importe ni reenviarlos para averiguar si se procesaron.

### Herramientas existentes y límites de la cobertura

Reutilizar `tests/b1-financial-hardening.test.ts`, `tests/b1-payment-status.test.ts`
y `tests/f14d-payment-flows.test.ts` para clasificación, reintentos, importes y
expiración; `tests/b1-refund-recovery.test.ts`,
`tests/mercado-pago-reconciliation.test.ts` y
`tests/reconcile-payments-script.test.ts` para recuperación, concurrencia,
checkpoint y salidas operativas. Las pruebas existentes de webhook, gateway y
concurrencia de intentos complementan integridad y deduplicación.

El fixture `tests/helpers/payment-race-fixture.ts` serializa transacciones:
no demuestra aislamiento/locks reales de MongoDB ni idempotencia efectiva de
Mercado Pago. No se repiten los 441 casos para cerrar documentación. Un futuro
Goal correctivo seleccionará como máximo 10 tests dirigidos, contando expansiones
parametrizadas y sin dividir ejecuciones para eludir el límite de AGENTS.md.

Los scripts `db:reconcile-payments` y `db:expire-orders` ya existen. Su ejecución
remota se reserva al propietario mediante un procedimiento aprobado; no se ejecutan
en este Goal. Especificación:
[PAYMENTS.md](PAYMENTS.md#reconciliación-periódica-de-mercado-pago).
Runbook: [OPERATIONS.md](OPERATIONS.md#reconciliación-de-pagos).

### Ficha de GOAL-B1-01

Registro histórico: conserva sus criterios y avance de 1/10 al cierre documental.
La aprobación posterior de REG-02 se registra separadamente al final; no reabre
este Goal ni modifica sus entregables originales.

**Estado: completado documentalmente el 30/11/2026.** Revisión del diff realizada;
`git diff --check` satisfactorio. Sólo los dos documentos autorizados modificados;
sin tests ni operaciones externas. Una ronda de edición y una de corrección del
diff. La evidencia remota permanece pendiente y el avance sigue en 1/10.

- **Objetivo:** dejar preparado y revisable el expediente de REG-02 y la continuidad
  documental de B1, sin ejecutar operaciones financieras.
- **Autorización:** propietario aprobó la primera etapa documental; sólo
  `docs/B1-PAYMENT-STATUS.md` y `docs/OPERATIONS.md` pueden modificarse.
- **Alcance y entregables:** matriz exacta, procedencia de antecedentes, ficha del
  Goal, procedimiento/checklist de REG-02, bloqueantes y próxima acción humana;
  corregir la descripción desactualizada del reconciliador en OPERATIONS.
- **Aceptación documental:** diff sólo en esos dos documentos, identificadores y
  títulos conservados, REG-09 10/10 y avance 1/10 intactos, REG-02 no aprobado,
  separación entre observación remota y cobertura local, y `git diff --check`
  satisfactorio. La evidencia remota pendiente no impide completar este Goal.
- **Presupuesto:** una ronda de edición y como máximo una ronda de corrección del
  diff. Revisión documental y Git de lectura; sin tests, build ni lint.
- **Límites:** AGENTS.md intacto; sin código, esquema, dependencias, infraestructura,
  B2/C1, conexiones externas, operaciones financieras, reconciliador, commit,
  push, merge o deploy. No activar Goals posteriores automáticamente.
- **Parada:** rama/base discrepante, cambios locales en conflicto, contradicción
  técnica sin resolver o necesidad de ampliar alcance. Registrar el pendiente y
  solicitar la decisión; no improvisar correcciones financieras.
- **Intervención humana:** propietario ejecuta PASO 24 y aporta evidencia sanitizada;
  las decisiones y operaciones posteriores requieren su intervención específica.
- **Cierre:** se acredita mediante revisión del diff y comprobación de formato;
  completar esta ficha no cierra REG-02 ni ningún bloqueante productivo.

Las fichas futuras se agregan aquí con los mismos campos, sin archivos paralelos
de instrucciones. Cada evidencia por REG debe identificar commit desplegado,
entorno, hora UTC, resultado esperado/observado, procedencia y referencia privada
sanitizada. No incluir tokens, claves, cookies, firmas ni payloads personales
completos. Conservar antecedentes sin inventar fechas, IDs ni resultados faltantes.

### PASO 24 — Inicio de REG-02

**Próxima acción concreta del propietario:**

1. Ingresar a `https://staging.tecnoclean.shop`.
2. Agregar una unidad de Limón, SKU `BAT-012`.
3. Completar el checkout con datos de prueba.
4. Avanzar hasta la pantalla de Mercado Pago.
5. No efectuar el pago todavía.
6. Informar el número de pedido generado.

La navegación crea pedido/reserva e intento de pago: es una operación manual de
prueba del propietario, no una lectura ejecutable por Codex. Detenerse ante entorno
o cuenta incorrectos, importe inesperado o pago ya efectuado. No crear pedidos
adicionales ni pagar para forzar estados. Si se abandona el caso, no borrar registros
ni editar stock: tratar cancelación/expiración mediante el flujo existente y la
intervención autorizada que corresponda.

#### Checklist de aceptación de REG-02

1. **Precondiciones:** identificar pedido de PASO 24, entorno y commit desplegado;
   confirmar reserva vigente al observar el caso. Usar datos de prueba.
2. **Caso nominal documentado:** GET autoritativo con `created`, detalle `null`
   (o `created` como variante diferenciada), cero transacciones, importe pagado
   cero y recurso, referencia, moneda e importe esperado coherentes. Debe conservar
   intento PENDING, pedido PENDING_PAYMENT, reserva y cero SALE, sin cambio físico
   de stock. Llegar a la pantalla de MP no demuestra este estado por sí solo.
3. **Variantes locales documentadas:** detalle desconocido, transacciones presentes
   o cantidad no informada y discrepancias de referencia/moneda/importes requieren
   revisión sin venta. Reutilizar los casos parametrizados de
   `b1-financial-hardening.test.ts`; no alterar datos remotos para provocarlos ni
   contarlos como nuevos casos integrados aprobados por la cobertura previa.
4. **Evidencia pendiente del propietario:** número de pedido; hora UTC y commit del
   entorno; extracto sanitizado del estado autoritativo y de pedido/intento,
   reserva, stock y SALE suficiente para contrastar el caso, sin secretos/PII.
   Las lecturas remotas posteriores se prepararán como procedimiento puntual,
   sin autorizar ahora comandos, consultas o jobs adicionales.
5. **Resolución:** si devuelve otro estado, falta evidencia, expiró la reserva o
   hay contradicciones, registrar resultado y mantener pendiente. No forzar estados
   ni inferir aprobación. Cerrar REG-02 requiere evidencia suficiente y aceptación
   del resultado; este Goal sólo prepara el expediente.

### Continuación y bloqueantes productivos

Tras contrastar REG-02, continuar con REG-01; después REG-03 a REG-08 y REG-10
mediante Goals acotados y autorizados por separado. No repetir MP-01 a MP-08,
PASOS 21–23 ni REG-09 por defecto. Un defecto reproducible requiere un Goal
correctivo independiente y sólo revalidar escenarios afectados. Todo procedimiento
para VPS debe cumplir AGENTS.md: objetivo, comandos exactos y directorio, resultado
esperado, riesgos/parada y reversión cuando corresponda, separando lectura de mutación.

Siguen abiertos, sin nueva evidencia de resolución, los bloqueantes de la tabla
anterior de pendientes productivos: GET/identidad de refund y concurrencia real;
índices/locks MongoDB; costo de selección relacional; refunds inciertos sin ID,
envío inicial sin webhook, reservas inconsistentes y pedidos avanzados; control
aprobado de refunds sólo externos; históricos 404/sin recurso inciertos; riesgo
runtime brace-expansion/source-map-js; tooling vulnerable si está expuesto; seis
E2E públicos y aspectos de retorno/horarios remotos aún no cubiertos por evidencia
específica. REG-09 10/10 se conserva: el pendiente histórico de UX/horarios no se
cierra por inferencia ni exige repetir esa aprobación; se deben identificar los
aspectos remotos faltantes y aportar evidencia específica. No intervenir en B2/C1
para resolver estos pendientes. Las mejoras pospuestas OBS-14/15 y mantenimiento
de dependencias conservan su clasificación; no se implementan aquí.

## REG-02 aprobado y OBS-16 — 30/11/2026

### Evidencia informada por el propietario: PASOS 25B y 26

Entorno: staging, commit desplegado
`008264ea069d4c98f60cc8b1634db2b2caf19b3a`. No se accedió al VPS, Atlas ni
Mercado Pago desde esta intervención; la evidencia real siguiente fue suministrada
por el propietario, no reproducida localmente.

- **PASO 25B:** pedidos **#10029 y #10030**, cada uno PENDING_PAYMENT, con un
  único intento PENDING, proveedor `created`, detalle `null`, recurso y URL de
  checkout existentes, HTTP 200, referencias externas correctas, importe de
  **$4.500 (450000 centavos) por pedido**, ninguna transacción externa, reserva
  vigente y ausencia de opción para continuar pagando.
- Inventario **BAT-012: 99 unidades físicas, 2 reservadas, versión 5**; cero SALE.
- **PASO 26:** ambos pedidos fueron seleccionados y procesados por el reconciliador;
  conservaron PENDING_PAYMENT/PENDING, actualizaron timestamps de los intentos y
  mantuvieron inventario y ventas intactos. Resultado informado:
  **VALIDACION REG-02: OK**.

Resumen informado de la corrida, sin reinterpretar su alcance:

```json
{"status":"partial","scanned":12,"reconciled":0,"unchanged":5,"skipped":3,"requiresReview":0,"failed":4,"cycleCompleted":true,"checkpointAdvanced":true,"checkpointConflict":false,"checkpointVersion":26,"exitCode":1}
```

**REG-02 queda aprobado para este escenario; OBS-13 corregida y validada en ese
alcance. Avance dirigido: 2/10.** El resumen partial/exit 1 no demuestra éxito global
del job ni cierra otras incidencias. El cuarto HTTP 404 correspondió a
`refund_followup`: evidencia adicional de **OBS-14**, que sigue pendiente en sus
aspectos operativos. Un 404 no prueba ausencia de cobro o reembolso; no autoriza
cancelación, borrado, asociación por importe ni reenvío financiero. No se implementó
una solución de OBS-14.

### OBS-16: defecto confirmado y corrección local pendiente de staging

Causa raíz: el finalizador admite created/null con cero transacciones y controles
de integridad, pero `canContinuePayment` sólo admitía created/created. La página y
el caso de uso compartían esa política, ocultando la continuación aunque el
checkout original y la reserva permanecieran vigentes.

La corrección conserva el modelo de datos existente: el intento no persiste la
cantidad de transacciones, por lo que created/null sólo habilita una opción de
continuación **sujeta a revalidación en servidor**. Antes de devolver la URL existente,
`StartPaymentCheckout` consulta GET y exige el mismo proveedor/recurso, referencia,
moneda y total; estado created con detalle null/created; cantidad explícita de cero
transacciones, sin ID de transacción, importe pagado cero/ausente, refunds acumulados
cero, lista de refunds vacía/ausente y sin fechas de aprobación/rechazo. Cantidad
no informada, inconsistencias, procesamiento o errores de consulta bloquean la
continuación, sin POST, nuevos intentos ni escritura de snapshots desde esta rama.

Después del GET relee pedido e intento: conserva propietario, PENDING_PAYMENT,
reserva vigente y no liberada, importes/moneda, recurso/URL y snapshot elegible sin
cambios. La política bloquea indicadores locales de aprobación/rechazo/refund y
mantiene estados terminales/revisión fuera de la continuación. Se conservan la
sesión/autorización server-side, la URL segura y el comportamiento existente de
created/created y waiting_retry. Se diferencia el mensaje de continuación del de
espera de acreditación; no se agregan estados ni reglas de acreditación.

### Validación local y límites

- Suite Vitest expresamente autorizada para esta tarea: **64 archivos, 451 pruebas
  aprobadas**, cero fallidas. Incluye diez regresiones nuevas entre
  `b1-obs16-checkout.test.ts` y `b1-payment-status.test.ts`.
- `npm run typecheck`: aprobado tras corregir el fixture que representaba la
  ausencia de una propiedad opcional con undefined. La primera corrida dirigida
  detectó además un fixture de ownership que removía el intento de la búsqueda;
  se corrigió simulando una respuesta incoherente del repositorio, sin cambiar
  lógica productiva para acomodar el test.
- Regresión dirigida tras ajustar el fixture opcional: **9/9 aprobadas**. Lint
  dirigido a los cinco archivos TypeScript modificados: aprobado sin errores ni
  advertencias. `git diff --check`: satisfactorio. No se ejecutó build.
- Cobertura: created/null, created/created, reutilización repetida sin POST,
  waiting_retry, botón/mensajes, incertidumbre remota, integridad, cuenta/ownership,
  reservas vencidas/liberadas y cambios durante GET. DB y gateway simulados;
  no demuestra locks MongoDB ni comportamiento efectivo del proveedor.
- Reutilizar una URL no crea un cobro desde este caso de uso. Un cambio remoto
  posterior al GET puede ocurrir; no hay transacción distribuida. El webhook y
  finalizador conservan su autoridad sobre acreditación, reserva e inventario.
  Un GET fallido conserva el bloqueo seguro; no se reintenta automáticamente.

### Regresión mínima pendiente de OBS-16 en staging

Próxima acción del propietario, tras preparación y despliegue separados autorizados:
usar un pedido de prueba con reserva vigente y created/null sin transacciones
(no asumir vigentes #10029/#10030). Volver sin pagar, comprobar botón y mensaje,
continuar dos veces y verificar el mismo intento, recurso y URL, sin POST de
creación adicional, sin nueva SALE ni alteración física de stock. Contrastar
created/created y waiting_retry; verificar que procesamiento/revisión y reservas
vencidas o liberadas no permiten continuar. No forzar estados mediante ediciones
de base de datos; usar evidencia y flujos de prueba autorizados.

Registrar commit efectivamente desplegado, hora UTC, pedido y evidencia sanitizada.
**OBS-16 no está cerrada definitivamente:** corrección local validada, pendiente de
esta comprobación real. REG-02 aprobado no sustituye dicha regresión. Los demás
bloqueantes productivos se conservan; GOAL-B1-01 permanece completado. No se creó
un nuevo Goal, no se hicieron commits, push ni deploy en esta tarea.

## GOAL-B1-02 — Recuperación financiera REG-03

### Contrato vigente y procedencia — 30/11/2026

Objetivo completo: preparar y conducir la validación de un refund local conocido
mediante GET autoritativo sin depender del webhook, sin segundo POST, conservando
identidad, acumulado/saldo, historial, SALE e inventario. No confundir completar
la herramienta local con aprobar REG-03 o cerrar el Goal financiero.

El propietario aprobó el diagnóstico y autorizó implementación, pruebas,
documentación y commits locales acotados en B1. No autorizó push, deploy, acceso
remoto, escrituras en bases existentes, refunds externos, consumo de #10031,
reconciliación global de staging ni intervención sobre webhooks reales. #10021
permanece reservado para REG-05. GOAL-B1-01 no se reabre; B2/C1 quedan fuera.

Evidencia **informada**, no reproducida: release staging
`b1-20261130T170831Z`, commit `69acd91f11928c07ffc9f901601b2ef53bbeff97`,
PID 1093243, Build ID `tQYwL30reqxWort-hxa8z`, PASOS 27–38. #10029/#10030
cancelados por expiración, dos reservas liberadas, cero SALE. #10031 pagado por
450000 centavos ARS, una transacción rechazada y una acreditada, mismo intento y
recurso tras waiting_retry, una SALE de -1 y una transición a PAID, cero refunds.
BAT-012 quedó en físico 98, reservado 0, versión 9. Acreditación UTC
2026-11-30T17:31:07.246Z anterior al vencimiento 17:32:16.980Z.

REG-01 aprobado para ese escenario; `b1-payment-status.test.ts` y
`payment-attempt-concurrency.test.ts` ya cubren de forma simulada un intento nuevo
tras rechazo terminal, variante no demostrada por #10031. OBS-16: defecto original
validado; complementos created/created, procesamiento/revisión y cualquier bloqueo
no contrastado siguen pendientes. El texto histórico anterior conserva su fecha.

### Diagnóstico y solución local

El comando operativo existente no filtra por pedido y puede confirmar ventas de
otros candidatos. Tampoco cuenta cada HTTP saliente. No hay un mecanismo existente
para garantizar que un webhook real no confirme antes de tomar la evidencia.
No se modifica ese comando ni la composición productiva.

`npm run validate:b1:reg03` levanta su propio mongod efímero (replica set de un
nodo, loopback, puerto y directorio nuevos) y un servidor HTTP simulador local.
No acepta URI, pedido, endpoint ni credenciales como argumentos; rechaza variables
externas de DB/pagos y NODE_ENV=production, no carga dotenv y pasa una URI propia
explícita a Prisma. Comprueba el PID del mongod antes de iniciar el replica set.
Necesita mongod y mongosh ya instalados en PATH; no instala servicios ni descarga
dependencias. No se conecta a un MongoDB preexistente, ni siquiera local.

El fixture contiene sólo datos sintéticos. Se crean pedido PENDING_PAYMENT y
reserva inicial; la aprobación, SALE y cambios financieros pasan por el finalizador,
RequestPaymentRefund y los adaptadores Prisma reales. El gateway real serializa
y normaliza respuestas HTTP del simulador. Se genera un FULL de 450000 centavos
con ID LAB-REFUND; no es #10031 ni una operación de Mercado Pago.

El simulador confirma externamente su única operación y no envía notificaciones.
Así se obtiene de forma determinista SUBMITTED local con ID conocido y acumulado
local cero, frente a GET procesado con acumulado total. No hay webhooks reales
desactivados, interceptados ni retenidos. Se espera la gracia real de cinco minutos;
no se cambia el reloj, timestamps ni checkpoint. El checkpoint sólo lo administra
el repositorio real mediante el ciclo normal del reconciliador.

La selección real se envuelve con una guarda: antes de cualquier GET/finalización
cada candidato debe pertenecer al intento/pedido sintético y ser refund followup;
una discrepancia aborta. La base nueva contiene una única solicitud. No se invoca
el script operativo global. El transporte permite un solo POST inicial y únicamente
GET en reconciliación; fija origen/ruta y rechaza redirects. Cuenta intentos de
HTTP y los compara con los recibidos por el simulador: una operación externa única
por sí sola no demuestra un único POST.

Snapshots por lista permitida, importes como strings decimales de centavos,
huella SHA-256 de idempotencia, métodos/rutas/fase, resúmenes y logs por intento
se escriben en `tmp/b1-reg03/run-*/evidence.json`. No se guardan headers, claves,
tokens, cuerpos personales ni excepciones crudas. Registra HEAD, working tree
sucio/limpio, huellas de scripts y diff de lógica/schema/package para trazabilidad.
En error devuelve exit 1 y evidencia fallida; cierra servidor, cliente y proceso
propios. Borra sólo su directorio Mongo generado después de verificar la ruta;
conserva evidencia y log técnico local. SIGINT/SIGTERM solicitan aborto y limpieza;
una terminación forzada del proceso/SO puede impedirla. No existe reversión
financiera porque el simulador no mueve dinero.

### Aceptación y niveles de evidencia

| Criterio | Evidencia local exigida | Evidencia integrada pendiente |
| --- | --- | --- |
| 1. Solicitud y operación identificables | Solicitud creada por caso de uso, ID externo persistido y GET coincidente | IDs genuinos del proveedor de prueba |
| 2. Recuperación autoritativa | SUBMITTED previo, GET procesado, log del job y CONFIRMED posterior | Mismo recorrido con Mercado Pago |
| 3. Cero segundo POST | Guarda activa, ledger de cliente y servidor, 1 POST inicial/0 en seguimiento | Trazabilidad completa de transporte externo |
| 4. Identidad original | Mismo refund, recurso, importe y hash de clave | Correlación genuina original |
| 5. Saldo | 450000 = 450000 + 0 | Lecturas reales consistentes |
| 6. Inventario y SALE | Snapshots idénticos antes/después | Comparación del entorno autorizado |
| 7. No duplicación | Una solicitud, auditoría, transición y operación; segunda corrida estable | Idempotencia real del proveedor |
| 8. Incertidumbre | Cobertura simulada previa de ID ausente/distinto y guardas nuevas | Casos inciertos no se fuerzan aquí; REG-07 pendiente |
| 9. Evidencia | JSON sanitizado y reproducible, revisión y hora UTC | Evidencia integrada revisada por propietario |
| 10. Límites | Nivel explícito, reg03Approved=false | Aceptación final sin extrapolar niveles |

1. **Unitario/simulado:** guardas de configuración/transporte y pruebas previas;
   no demuestra persistencia ni servicios externos.
2. **Integración con persistencia aislada:** este runner, transacciones MongoDB y
   adaptadores reales, proveedor HTTP simulado. No demuestra índices productivos,
   concurrencia bajo carga ni entrega de notificaciones de Mercado Pago.
3. **Integrado con Mercado Pago de prueba:** pendiente, sin autorización financiera
   ni ejecución en esta etapa. Un webhook simulado desde el panel no acredita por
   sí solo un refund genuino y recuperable.
4. **Operativo en staging:** pendiente; exige versión/configuración/alcance aprobados
   y evidencia del entorno. Un éxito local no cambia la matriz a aprobado.

### Notificaciones de prueba y próxima intervención

Consulta oficial del 30/11/2026:
[Checkout Pro Orders: notificaciones](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/notifications).
Documenta URL HTTPS según entorno Prueba/Producción, simulación y consulta por GET
de recursos no notificados. No documenta una pausa selectiva determinista por
refund. Separar entornos no demuestra que cambiar la URL de prueba actual deje
intacto staging: puede compartir aplicación/configuración.

Alternativa externa a evaluar, no implementada ni autorizada: una aplicación/cuenta
de pruebas exclusiva con pedidos nuevos y configuración separada, verificando que
no comparte notificaciones con staging/producción. Antes de cualquier operación
deberán aprobarse aislamiento, recepción de notificaciones, trazabilidad y presupuesto
de prueba; no usar capturadores de terceros con datos sensibles. No se promete
control temporal de entrega sin validar esa capacidad. La opción segura actual
es el simulador local; otra opción es aprovechar una solicitud conocida pendiente
que ocurra naturalmente, sin provocar ni repetir refunds para obtenerla.

El propietario sólo necesita decidir/aportar una vez esa separación y la autorización
del siguiente nivel. No necesita ejecutar comandos repetitivos en el VPS para este
ensayo. #10031 sigue candidato condicional FULL: dos pagos externos impiden elegir
PARTIAL inequívoco con el adaptador actual; revalidar datos antes de consumirlo.
No se solicita ni habilita su consumo aquí.

### Reutilización y condiciones de parada

| REG | Reutilizable después | Evidencia que no reemplaza |
| --- | --- | --- |
| 04 | Mongo efímero, transporte y snapshots; añadir barreras en otro alcance | Carrera con webhook auténtico/proveedor real |
| 05 | Casos de uso y contabilidad; ampliar simulador para PARTIAL | Refunds parciales externos; conservar #10021 |
| 06 | Fixture y finalizador para carreras de expiración | Acreditación tardía/refund real; sólo con autorización |
| 07 | Guarda de POST y ledger; añadir fallos controlados locales | Resultado incierto e idempotencia externa |
| 08 | Replica set local para pruebas dirigidas futuras | Índices/locks/explain y costo real en staging; no requiere refund externo |
| 10 | JSON único, motivos de revisión y salida automática | Responsable, control diario y aprobación del procedimiento; puede reutilizar operaciones existentes |

No se implementan estos escenarios ahora. Detener ante configuración externa,
fallo de inicio/limpieza, destino/ruta/candidato inesperado, segundo POST, ID ambiguo,
saldo incorrecto, historial duplicado, cambios de stock o SALE. No editar datos,
fechas ni checkpoint para continuar. Todos los bloqueantes productivos enumerados
en «Continuación y bloqueantes productivos» siguen abiertos salvo evidencia
específica; no se corrigen observaciones ajenas ni vulnerabilidades aquí.

### Resultado local comprobado y evaluación de cierre

Aplicada `.agents/skills/cerrar-goal/SKILL.md`: alcance local implementado y
verificado; **GOAL-B1-02 financiero pendiente, REG-03 no aprobado, avance 3/10**.
La aprobación del diagnóstico autoriza esta herramienta, no el siguiente nivel.

- Cuatro pruebas nuevas de seguridad/transporte aprobadas en
  `tests/b1-reg03-lab.test.ts`; no se repitieron suites previamente aprobadas.
- Dos ensayos de integración aislada aprobados (corrida inicial y versión final).
  Total local: cuatro casos Vitest y dos ejecuciones del escenario, dentro del
  límite de diez. MongoDB 7.0.9 local, Node v24.18.1; no equivalen a Atlas/staging.
- Typecheck final y ESLint sólo de los tres archivos TypeScript nuevos aprobados;
  `git diff --check` satisfactorio. El primer typecheck detectó tipos ProcessEnv
  incompatibles con la definición de NODE_ENV de Next; se corrigieron antes del
  resultado final. No se ejecutaron suite completa ni build.
- [Evidencia final sanitizada](evidence/b1-reg03-local-20261130.json), ejecución
  2026-11-30T17:54:20.219Z–17:59:26.244Z: 4 GET, 1 POST inicial, 0 POST de
  reconciliación. SUBMITTED con ID conocido pasó a CONFIRMED, 450000 centavos
  reembolsados/saldo 0; misma identidad/huella de clave, una auditoría y transición
  de refund, cero eventos de webhook. SALE -1 e inventario 99/0/versión 1 intactos.
  Corrida posterior scanned=0, snapshot idéntico, cleanupOk=true; carpeta Mongo
  temporal eliminada. Se comprobaron las huellas de los scripts contra el JSON.
- La evidencia se obtuvo sobre HEAD base `69acd91` con cambios locales aún sin
  commit; sourceDirty=true y huellas permiten identificar la versión ejecutada.
  El commit local contiene esos scripts y este artefacto; no atribuir la ejecución
  al código sin modificar del HEAD base. No hubo push, deploy ni acceso a servicios
  reales. #10031/#10021 permanecen intactos; B2/C1 fuera del diff.

Los bloqueantes de reproducibilidad y conteo están resueltos **en el laboratorio
local**. Siguen pendientes a nivel externo: confirmar aplicación/cuenta de prueba
exclusiva sin solapamiento de notificaciones y aprobar una operación de prueba,
su observabilidad y procedimiento integrado. No hay comandos VPS que el propietario
deba repetir ahora. Hasta esa decisión/evidencia, no continuar con refunds externos,
no consumir pedidos y no cerrar el Goal ni los bloqueantes productivos anteriores.

### Preparación externa: configuración y decisión pendiente — 30/11/2026

**Revisión histórica:** la decisión definitiva de aplicación única y la ficha
GOAL-B1-03 siguientes sustituyen cualquier propuesta de aplicaciones adicionales
y la petición de buscar otra aplicación. No ejecutar este procedimiento anterior.

El propietario aprobó el alcance local y evidencia de `63bd77a15a0f5cc2d244ffcf6141ebc37cbc0b06`.
Se conserva ese runner y `evidence/b1-reg03-local-20261130.json` sin cambios y sin
repetir sus pruebas. GOAL-B1-02 abierto, REG-03 pendiente, avance 3/10. Esta etapa
autoriza preparación local y commits, no operaciones financieras ni consumo de
pedidos; conserva todas las restricciones anteriores. El último mensaje termina
en «Consumir los»; no se interpreta como relajación de ninguna restricción.

#### Configuración comprobada frente a información faltante

| Punto | Comprobado localmente | Pendiente del propietario |
| --- | --- | --- |
| Integración | Checkout Pro Orders, API fija `https://api.mercadopago.com`; no Preferences | Aplicación efectiva usada por staging |
| Selección de entorno | Se inyectan ACCESS_TOKEN y APP_URL; ENABLED es habilitación, no selector sandbox. NODE_ENV tampoco selecciona cuenta de MP | Credencial de staging obtenida del selector Prueba y cuenta de prueba correspondiente |
| Configuración local | B1 sólo contiene .env.example y .env.backup.example; no hay .env efectivo de staging disponible | Configuración efectiva del release, no deducible de ejemplos ni dominio staging |
| Retornos | createCheckout envía success_url/failure_url/pending_url en config.online, derivados de APP_URL | APP_URL efectivo de staging; no es la URL del webhook |
| Notificaciones por solicitud | No envía notification_url ni otro callback de notificación particular | URLs y eventos efectivos del panel por aplicación/entorno |
| Producción | OPERATIONS registra históricamente pagos habilitados y URL `https://tecnoclean.shop/api/payments/mercado-pago/webhook` | Vigencia y separación actual; registro histórico no es lectura del panel actual |
| Staging | PASOS 30–37 informan prueba integrada y eventos auténticos procesados | URL/configuración de Prueba y si comparte aplicación/cuenta con producción |

La documentación oficial de [credenciales Orders](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-orders/resources/credentials)
indica que los tokens de prueba también pueden empezar por APP_USR. No aceptar
el prefijo como prueba de sandbox ni exigir TEST como condición. La procedencia
del selector Prueba y la identidad de aplicación/cuenta deben verificarse antes
de cualquier POST; no copiar el token al chat, a un manifest ni a evidencia.

[Notificaciones Orders](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/notifications)
documenta URL por Prueba/Producción, evento Order, simulación y monitor de envíos.
La [creación de order](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro/create-order/post)
consultada no ofrece un mecanismo verificado de pausa selectiva. No añadir un
notification_url supuesto a Orders basándose en Preferences ni tratar URLs de
retorno del navegador como redirección de webhooks.

**Hallazgo:** ProcessMercadoPagoWebhook persiste PaymentEvent antes de buscar el
intento por providerResourceId. Si no existe, devuelve unknown_provider_resource
sin finalizar el evento (queda RECEIVED); el handler responde 200. No importa el
pago desde external_reference ni modifica dinero/inventario por ese camino, pero
sí escribe metadata en la base del receptor. Por eso una base local separada NO
garantiza cero efectos en staging si las nuevas órdenes comparten su aplicación
y le envían notificaciones. No usar este efecto secundario como técnica de prueba.

#### ¿Hace falta otra aplicación? — propuesta histórica sustituida

La decisión definitiva registrada al final de este expediente sustituye esta
propuesta: sólo Lauril Ecommerce, sin crear aplicaciones ni usar Tecnoclean Ecommerce.

No está demostrado todavía. Decisión condicional, sin cambiar paneles existentes:

- Reutilizar una aplicación/cuenta de prueba ya disponible si su configuración
  de Prueba no entrega a staging, producción ni otros consumidores en uso y puede
  dedicarse al ensayo sin cambiar notificaciones existentes. Una aplicación con
  Producción en uso no exige automáticamente otra: hay que probar la separación
  efectiva de su entorno Prueba y cuenta; nunca usar su credencial productiva.
- Si Prueba ya entrega a staging, no reutilizar esa configuración bajo el requisito
  de cero efectos remotos, aunque ignore el recurso nuevo. Buscar primero una
  aplicación de prueba ociosa existente. Sólo si no existe una apta será necesaria
  otra aplicación, creada después de decisión expresa, para aislar notificaciones
  y credenciales sin alterar las actuales.
- El vendedor debe ser el de prueba vinculado a la aplicación elegida; no asumir
  que una nueva aplicación admite el vendedor anterior. El comprador de prueba
  existente puede evaluarse para reutilización (Argentina, distinto del vendedor,
  compatible con esa integración), sin crear cuentas preventivamente.
- Una configuración vacía de notificaciones en una aplicación dedicada es candidata
  para el ensayo sin receptor local; aún debe comprobarse que permite el flujo
  de prueba. Si exige callbacks o se detectan entregas a un entorno existente,
  detenerse. No desactivar URLs actuales, rotar secretos ni montar un capturador
  de terceros. Un receptor exclusivamente de laboratorio requeriría diseño y
  aprobación separados; no se presupone ni se implementa retención de webhooks.

#### Adaptación mínima del runner antes de operar externamente

No se habilitó modo externo: el comando aprobado sigue rechazando credenciales,
endpoints externos y argumentos. Sin confirmar aplicación/cuenta/notificaciones
no es seguro relajar esas guardas. No se crea otro framework ni infraestructura.
Tras confirmar las precondiciones, adaptar el mismo flujo, no copiarlo:

1. Reutilizar bootstrap Mongo propio, snapshots permitidos, candidatos acotados,
   repositorios/finalizador y evidencia. Preparar fixture con Customer de prueba
   para StartPaymentCheckout; el fixture local actual es guest y simula asociación
   del recurso. El flujo externo debe crear/asociar la orden mediante el caso de
   uso real, con URLs de retorno exclusivas del laboratorio y compatibles con MP,
   nunca de staging/producción. No imprimir checkout URL ni datos del comprador
   en el JSON compartible; la interacción de pago requiere canal local privado.
2. Activación externa explícita, deshabilitada por defecto, con manifest no secreto
   de aplicación/cuenta/entorno y aprobación por corrida; credencial sólo desde
   entorno privado. Verificar procedencia de Prueba y respuesta/identidad del
   proveedor, sin confiar únicamente en prefijo de token o ID de recurso.
3. Extender el transporte con origen fijo de Mercado Pago y rutas por fase:
   creación (máximo un POST /v1/orders), confirmación de pago (GET), solicitud
   (máximo un POST /v1/orders/{id}/refund), reconciliación (sólo GET del recurso
   recién creado). Sin URLs arbitrarias, redirects ni retry automático de POST.
   Contabilizar por ruta/fase: un checkout POST y un refund POST son DOS POST
   iniciales distintos; el criterio exige un solo refund POST y cero en seguimiento.
4. Conservar solicitud, recurso, clave e intento en la base aislada y un diario
   privado durable antes de enviar POST. El finally actual elimina la DB incluso
   al fallar: no reutilizar esa política para dinero externo incierto. Preservar
   los datos de la corrida ante timeout/ID ausente/crash, bloquear reenvíos y no
   crear otra operación/clave al reiniciar. Limpiar sólo tras resolver y conservar
   evidencia. Esto no requiere servidor permanente ni escritura manual de estados.
5. No conectar el procesador de webhook a la DB del laboratorio. Con escritor
   financiero exclusivo del runner, el POST administrativo deja SUBMITTED y los
   GET de observación no finalizan estados: el punto intermedio local es estable
   aunque MP ya haya confirmado. Es integración sin dependencia de recepción local,
   no evidencia de pérdida de entrega en staging. No sustituye una validación
   operativa allí si sigue siendo requisito de aceptación.

#### Procedimiento externo mínimo propuesto — aún no ejecutable

1. Aprobar identidad, separación de notificaciones, importe y modo de prueba;
   comprobar que no hay otras escrituras/consumidores en la DB nueva del ensayo.
2. Crear un pedido sintético nuevo por 450000 centavos ARS y una única orden
   externa de prueba. #10031 y #10021 quedan excluidos. Registrar recurso,
   referencia e identidad local, sin reutilizar/importar pedidos remotos.
3. El propietario completa UNA compra con comprador/tarjeta de prueba; el runner
   consulta hasta comprobar una acreditación íntegra y ausencia de refunds. Usar
   límites de espera/intentos; rechazo o multiplicidad inesperada detienen el ensayo.
4. Confirmar PAID con el finalizador real en la DB aislada y tomar baseline de
   historial/SALE/inventario. Obtener autorización efectiva del único FULL previsto
   antes de enviarlo; no deducirla de la aprobación de planificación/local.
5. RequestPaymentRefund crea la solicitud con su clave y emite exactamente un
   POST de refund. Exigir ID externo inequívoco persistido. Si falta o la respuesta
   es incierta, detener con datos preservados/revisión, sin intentar otro POST.
6. Consultar por GET hasta refund processed con ID/importe coincidentes. Tomar
   evidencia conjunta de externo confirmado y local aún SUBMITTED/confirmedAt null.
   No llamar al finalizador durante esta observación ni modificar datos a mano.
7. Tras la gracia natural y elegibilidad del ciclo, ejecutar la reconciliación
   acotada del runner con bloqueo de POST, nunca el comando global en staging.
8. Verificar misma solicitud CONFIRMED, misma identidad/huella, 450000 acumulados
   y saldo 0; log atribuible al job y cero eventos de webhook en esa DB.
9. Verificar una única operación de refund, transición/auditoría esperadas y SALE,
   reserva e inventario intactos. Ledger del runner cubre HTTP backend, no las
   solicitudes del navegador ni otros consumidores; el aislamiento es precondición.
10. Segunda corrida estable, nueva lectura autoritativa consistente y evidencia
    sanitizada única. Si hay desacuerdo, preservar y revisar, no declarar REG-03
    aprobado. No borrar identidades antes de cerrar la operación externa.

Esto exige dos acciones humanas en el recorrido posterior: habilitar privadamente
la credencial aprobada y completar el checkout de prueba. El resto puede ser un
único ensayo automatizado con su JSON; no requiere SSH, reconciliador global,
comandos repetidos en VPS, captura manual de estados ni cambios de webhook.

#### Única comprobación agrupada solicitada al propietario ahora

En Mercado Pago Developers → Tus integraciones → aplicación usada por staging:

- **Credenciales, selector Prueba / Producción:** indicar sólo si staging utiliza
  las de Prueba y si es la misma aplicación que producción (alias iguales/distintos,
  sin Access Token, Public Key, Client Secret, firmas ni credenciales de cuentas).
- **Configuración de Webhooks**, revisar ambos selectores sin Guardar/Restablecer:
  indicar destino (staging/producción/otro/sin configurar), host/ruta sin query
  sensible y si Order está seleccionado. No enviar secretos ni bodies de eventos.
- **Datos/cuentas de prueba:** confirmar vendedor y comprador de prueba Argentina,
  distintos y disponibles; responder sí/no/desconocido, sin emails ni contraseñas.
- Indicar si ya hay otra aplicación de prueba disponible y sin consumidores activos.
  No crear otra aún: con este único bloque se decide si es realmente necesaria.

No se pide acceso al VPS. Si no se conoce qué aplicación usa staging, indicar
«desconocido» y consultar el registro privado de configuración previamente usado,
sin copiar su .env ni valores sensibles. No se puede concluir separación efectiva
con el dominio de staging, las evidencias de pagos o el prefijo del token.

La operación que requerirá aprobación posterior es concreta: **un pedido y checkout
nuevos de prueba por ARS 4500, un pago de prueba y un FULL de 450000 centavos sobre
esa misma orden**, con GET/reconciliación sólo en la DB aislada y cuenta aprobadas.
No está autorizada ni implementada esa ejecución externa en esta revisión.

Estado de esta preparación: diagnóstico y procedimiento versionados; siguiente
paso dependiente de la respuesta agrupada anterior. No se cambiaron scripts,
schema, dependencias ni configuraciones. Se conserva evidencia local aprobada;
validación proporcional: revisión del diff/formato, sin repetir tests o ensayos.
GOAL-B1-01 cerrado; GOAL-B1-02 abierto; REG-03 pendiente; bloqueantes productivos,
REG-09 10/10 y avance 3/10 conservados.

## GOAL-B1-03 — Regresiones locales agrupadas

### Decisión vigente y contrato autorizado

El propietario decide usar **Lauril Ecommerce** como única aplicación para staging
y producción, con credenciales y notificaciones propias de cada entorno.
**Tecnoclean Ecommerce queda fuera de alcance.** No crear/modificar aplicaciones
ni cambiar, interceptar o desactivar webhooks. La separación mediante aplicaciones
independientes es sólo una mejora futura; sustituye las propuestas anteriores y
no constituye precondición exigida para continuar B1.

GOAL-B1-01 permanece cerrado. GOAL-B1-02 abierto y REG-03 pendiente externo, con
su runner y evidencia aprobados conservados. La documentación oficial consultada
continúa describiendo URLs Prueba/Producción y GET, sin mecanismo verificado de
pausa selectiva por order en Checkout Pro Orders. Una solicitud conocida que
quede naturalmente pendiente podría recuperarse con el flujo existente después
de autorización; no se garantiza reproducibilidad ni se provocará esa ventana.
Usar otra base con la misma aplicación puede generar eventos desconocidos en el
receptor de staging: no satisface cero efectos remotos. No se implementa modo externo.

**Identificador:** GOAL-B1-03, disponible al iniciar en `9cd4f9d`.
Ficha persistente en este expediente. El gestor de Goals de la conversación rechazó
el alta por tener GOAL-B1-02 sin terminar; no se completó, reemplazó ni alteró ese
Goal para eludir la limitación. Esta ficha versionada registra el nuevo alcance.

**Objetivo local:** aportar evidencia reproducible con MongoDB efímero real y
proveedor HTTP simulado para las partes independientes de REG-04/05/06/07/08/10,
clasificar las diez regresiones y preparar un único procedimiento externo futuro.
No redefine la aprobación integrada de ninguna REG ni pretende cerrarlas por mocks.

**Alcance:** nueve escenarios locales: dos órdenes de carrera webhook/job; parciales
acumulados con formulario obsoleto; expiración primero y acreditación primero;
POST demorado con ID y timeout sin ID; índices/concurrencia de adquisición y venta;
fallo GET y recuperación operativa posterior. Reutilizar bootstrap, transporte y
snapshots de REG-03, casos de uso y adaptadores; mantener aislamiento por escenario.

**Dependencias:** mongod/mongosh existentes, cliente Prisma generado y schema actual;
fuente financiera sólo sintética. Ninguna dependencia de aprobación de REG-03 externo.
No cambiar esquema, dependencias, arquitectura ni controles productivos.

**Aceptación local:**

1. Todos los escenarios usan una base nueva del mongod propio y sólo HTTP loopback,
   sin dotenv, credenciales reales ni IDs de pedidos existentes.
2. Las transiciones financieras, expiración, refunds y venta pasan por casos de uso
   y adaptadores reales; no actualizar estados, timestamps ni checkpoint a mano.
   Esperar elegibilidad natural de cinco minutos una sola vez por lote preparado.
3. Demostrar carreras y revisión/identidad/acumulados/saldo con snapshots y ledger;
   cero refund POST en reconciliación y sin duplicación de SALE/operaciones/historia.
4. Instalar los índices existentes en el Mongo propio reutilizando el script actual,
   comprobar presencia y comportamiento concurrente sin extrapolar rendimiento real.
5. Cada escenario produce resultado y evidencia sanitizada con procedencia/revisión,
   limitaciones, estado previo/posterior y limpieza comprobada. El lote falla si un
   caso requerido falla; permitir repetir sólo el caso afectado con selector cerrado.
6. Matriz por nivel/dependencias, procedimiento externo consolidado y bloqueantes
   actualizados; aprobación final conserva REG-01/02/09, 3/10, salvo evidencia nueva.
7. Typecheck, lint acotado y como máximo diez casos dirigidos; no repetir suites ni
   integración REG-03 aprobadas sin cambio relevante. Commit local revisable, sin push.

**Restricciones/parada:** cero operaciones/DB reales, acceso VPS, cambios staging/
producción, uso de Tecnoclean Ecommerce, consumo #10031/#10021, configuración de
webhooks, pushes/deploys o cambios B2/C1. Abortar ante entorno/destino inesperado,
candidato ajeno, segundo POST no previsto, identidad ambigua fuera de un caso
negativo declarado, duplicación, stock inconsistente, falta de limpieza o fallo.
Los casos inciertos conservan revisión, sin reenvío. No ampliar criterios externos.

**Evidencias requeridas:** JSON único por lote con resultados separados y hashes de
fuente; ledger HTTP por caso/fase, snapshots con importes en centavos e identidades
sin claves/PII; índices observados; salidas de validación y limitaciones de cada REG.
Estado inicial de esta ficha: en ejecución local. Cierre según `$cerrar-goal` sólo
contra estos siete criterios locales; GOAL-B1-02 y aprobaciones externas siguen aparte.

### Clasificación completa por nivel y dependencias

U = pruebas unitarias/integración simulada previas; L = MongoDB efímero real con
HTTP simulado; MP = proveedor de prueba; S = entorno staging real. L no sustituye
MP/S. Los nueve escenarios nuevos fueron verificados en el resultado local siguiente.

| REG | Estado integrado conservado | Evidencia disponible y alcance L | MP / staging pendiente | Dependencia e intervención imprescindible |
| --- | --- | --- | --- | --- |
| 01 | Aprobada en escenario ejecutado | U previa y PASOS 30–37 informados; una SALE y mismo recurso. Otro intento terminal sólo U previa | Variante de nuevo intento terminal no observada; no reabrir el escenario aprobado | Ninguna para continuar las pendientes |
| 02 | Aprobada PASOS 25B/26 | U previa y evidencia informada created/null | Complementos OBS-16 created/created/procesamiento/revisión/bloqueos no contrastados; sin ampliar aprobación | Conserva independencia de refunds |
| 03 | Pendiente externa; L aprobada | JSON `b1-reg03-local-20261130.json`, 1 POST inicial/0 seguimiento | MP: refund local conocido, GET/ID real y ventana local pendiente; S: recuperación operativa si exigida | No garantiza ventana sin modificar webhooks; sólo caso naturalmente pendiente y autorizado. No bloquea L de otras REG |
| 04 | Pendiente | U previa; L nuevo en ambas intercalaciones sobre transacciones reales | MP/S: eventos auténticos y carrera real sin duplicación ni degradación | Puede compartir refund de REG-05; no requiere aprobar REG-03. Propietario autoriza operación y observación de carrera; si no ocurre no se aprueba |
| 05 | Pendiente | U previa; L nuevo PARTIAL + PARTIAL + FULL del saldo, formulario obsoleto y reenvío SUBMITTED | MP/S: acumulados, saldo, formulario obsoleto, doble clic y correlación real | #10021 reservado. Propietario opera una secuencia de parciales aprobada; no consumir aquí. Doble clic simultáneo no se atribuye al ensayo L secuencial |
| 06 | Pendiente | U previa; L nuevo expiración primero (job prepara sin POST, webhook simulado envía) y acreditación primero | MP/S: ambas resoluciones reales de expiración/acreditación, auto-refund íntegro | Depende de expirador y ciclo de pago, no REG-03. Requiere pedidos nuevos con reservas y pago de prueba autorizados |
| 07 | Pendiente | U previa; L nuevo POST demorado con ID, timeout sin ID, saldo monótono y bloqueo administrativo | MP: idempotencia/resultado incierto verdadero; S: seguimiento y revisión sin reenvío | Puede reutilizar una incidencia genuina de otro caso, nunca provocar reintento ciego ni exigir aprobación previa de REG-03 |
| 08 | Pendiente de entorno real | U previa; L nuevo schema/índices existentes instalados y adquisición/confirmación concurrentes | S/Mongo: presencia efectiva, locks, explain de selección relacional actual y latencia representativa | Independiente de operaciones financieras MP. Propietario autoriza auditoría de sólo lectura y volumen/umbral antes de medir |
| 09 | Aprobada 10/10 | U/evidencia previa e informada; no se repite | Sólo aspectos remotos expresamente pendientes; no invalidar 10/10 | Ninguna; conservar aprobación |
| 10 | Pendiente funcional/operativa | U previa; L nuevo GET 404 → partial, mismo refund recuperado por GET consistente; revisión sin ID en REG-07 | S: responsable, control diario, escalamiento, lectura de cierre; aprobación financiera/funcional | Reutiliza evidencia REG-05/06/07; no exige crear otro pedido. Propietario designa responsable y aprueba runbook |

Todas las pendientes tienen trabajo local independiente; ninguna adquiere aprobación
integrada por ejecutar U/L. La presencia y concurrencia en una base recién creada
no validan el costo del filtro relacional ni la configuración real del scheduler.
No se altera la aceptación: snapshots atrasados/otros estados, 24 horas, doble clic,
firmas entrantes y rendimiento no ejecutados en este lote conservan su evidencia U
anterior y sus límites; no se atribuyen al nuevo ensayo con MongoDB.

### Procedimiento externo consolidado — preparado, no autorizado

**Reglas comunes:** sólo Lauril Ecommerce; Prueba para staging y Producción para
producción, sin cambiar configuración ni usar Tecnoclean Ecommerce. Confirmar
privadamente origen de credenciales y URLs actuales por entorno, no suponer que
APP_USR implica producción/prueba. No compartir secretos. Registrar revisión,
cuenta/entorno y horas UTC en una única evidencia sanitizada por bloque.

**Bloque A — una comprobación previa, sin pedidos ni VPS:** propietario confirma
en Tus integraciones → Lauril Ecommerce → Credenciales y Configuración de Webhooks
que staging usa Prueba, con URL de staging y evento Order; Producción conserva su
URL productiva. Sólo lectura del panel: no Guardar, Restablecer ni enviar simulaciones
a entornos en uso. Conservar los registros ya proporcionados; pedir únicamente
faltantes/contradicciones, sin revalidar pagos aprobados.

**Bloque B — REG-08, independiente y sin dinero:** autorizar una auditoría de sólo
lectura del entorno de staging y su base: índices únicos/parciales y cursor,
configuración de exclusión del job, consulta/agregación REAL de Prisma con filtro
relacional de refunds y sus estadísticas. Usar un paquete único de resultados
sanitizados (sin env, cuerpos, PII ni URI) con revisión/índices/plan/latencia/cutoff.
No reutilizar el explain anterior a ese filtro. Volumen y umbral aún requieren
aprobación; no preparar carga ni introducir índices en el entorno remoto.

**Bloque C — REG-05 + observación de REG-04 + evidencia REG-10:** mantener #10021
reservado hasta autorización conjunta de los importes contra su saldo actual.
Una secuencia de parciales y FULL del saldo permite verificar acumulados y
formularios obsoletos con el mismo pedido, sin stock nuevo ni otra compra. El
backend debe trazar por método/ruta/fase y preservar identidades antes del primer
POST; no contar operaciones únicas como prueba de POST único. Conservar eventos
auténticos, auditorías, historia y SALE/inventario antes/después en el mismo JSON.
La carrera con una reconciliación acotada sólo cuenta para REG-04 si ocurre y queda
demostrada; no cambiar ni demorar webhooks para lograrla. El reconciliador global
no está autorizado: falta preparar/revisar la instrumentación acotada de staging
antes de aprobar este bloque. El runner actual es exclusivamente local.

**Bloque D — REG-06:** requiere dos resoluciones distintas; no convertir un pedido
pagado en pendiente ni reutilizar #10021. Preparar sólo los pedidos de prueba que
falten: para expiración primero, conservar checkout antes de expirar y pagar según
flujo de prueba admitido después de liberación; para acreditación primero, comprobar
confirmación y posterior expirador sin cancelación. Cada rama debe aportar evidencia
propia; compartir datos logísticos/variantes, nunca identidad financiera. Conservar
respectivamente cero SALE/stock intacto con FULL conocido y una única SALE sin
refund indebido. No modificar reloj, reserva ni estados. Detener si el proveedor
no admite el recorrido de prueba; no forzar cobros ni usar datos productivos.

**Bloque E — REG-03/07 oportunistas y cierre REG-10:** si C/D dejan naturalmente
una solicitud local abierta con ID externo inequívoco y refund procesado, proponer
una recuperación acotada GET de ESA operación, sin otro POST. #10031 continúa
conservado como candidato FULL, no se consume sólo para intentar obtener la ventana.
Si todo llega por webhook, documentar que REG-03 no se ejercitó y conservarla
pendiente. Un timeout auténtico sin ID exige revisión y evidencia, no asociación
por importe ni reenvío para averiguar; no crear fallos de red deliberados sobre
operaciones externas en esta etapa. REG-07 sigue pendiente si no existe un caso
seguro. REG-10 utiliza las operaciones ya producidas, con responsable, control
diario, escalamiento y nueva lectura consistente aprobados por el propietario.

**Instrumentación y límites del procedimiento:** la secuencia/checklist anterior
está preparada, no hay comandos financieros ni ejecutable externo habilitado. Antes
de pedir autorización de ejecución, hacer concreta y revisable la captura acotada
de C/E (selección, manifest, conservación ante incertidumbre, transporte GET-only),
y el paquete de lectura de B. No prometer hoy un comando de staging inexistente ni
delegar una cadena de comandos manuales repetitivos al propietario. No instalar
infraestructura permanente, cambiar aplicaciones/webhooks o conectar el laboratorio
a bases reales para acelerar. Cada aprobación futura debe limitar recursos,
importes, escrituras admitidas y limpieza. Ante cualquier cambio de identidad,
importe, entorno, duplicado o reserva incoherente, detener sólo el bloque afectado,
preservar evidencia y continuar los independientes cuando sea seguro.

**Aprobación:** comparar cada REG con su aceptación original. No sumar aprobaciones
por observaciones incidentales ni completar REG-03 mediante el laboratorio.

### Resultado y cierre exclusivamente local de GOAL-B1-03

**Resultado: completado el alcance local de la ficha.** Evaluación mediante
`.agents/skills/cerrar-goal/SKILL.md`; no se declara completado GOAL-B1-02 ni se
marca completado el Goal anterior en el gestor para registrar este cierre.

[Evidencia estructurada comprobada](evidence/b1-group-local-20261130.json):
ejecución 2026-11-30T18:28:26.233Z–18:34:15.879Z, base de revisión `9cd4f9d`,
MongoDB 7.0.9 y Node v24.18.1, fuentes locales con huellas verificadas antes del
commit. El archivo no atribuye su ejecución al código sin modificar de `9cd4f9d`.
Nueve resultados passed; cleanupOk=true, carpeta Mongo eliminada; cero nuevas
aprobaciones integradas (`regressionsApproved=[]`). El JSON original REG-03
aprobado permanece idéntico a HEAD anterior.

| Escenario nuevo | Resultado comprobado | Límite conservado |
| --- | --- | --- |
| R04_WEBHOOK_FIRST / R04_JOB_FIRST | Ambas intercalaciones, misma solicitud/clave, una transición refund, una SALE; evento repetido deduplicado; job sin POST | Processor real con notificación sintética; no firma/entrega MP real |
| R05_PARTIALS | 100000 + 150000 + 200000 = 450000; dos PARTIAL y FULL del saldo, formulario obsoleto bloqueado y SUBMITTED reutilizado sin POST; inventario intacto | No prueba doble clic simultáneo ni parciales del proveedor |
| R06_EXPIRE_FIRST | Expirador real cancela/libera; job prepara FULL CREATED sin POST; processor simulado envía una vez y confirma misma operación; cero SALE, stock físico 100/reservado 0 | Vida inicial breve del fixture; no reloj/fechas alterados, no carrera MP |
| R06_PAYMENT_FIRST | Aprobación confirma una SALE; expirador no cancela ni crea refund; físico 99/reservado 0 | No sustituye la rama externa |
| R07_DELAYED_POST | GET/webhook adelanta acumulado antes de respuesta POST; ID tardío conserva revisión y otro GET confirma misma identidad/clave sin otra devolución | Demora inducida sólo en simulador |
| R07_TIMEOUT | Provider simulado procesa pero POST vence sin ID local; GET conserva saldo real y solicitud REQUIRES_REVIEW/refund_correlation_unproven; nuevo refund bloqueado, sin reenvío | No se vincula por importe ni resuelve incertidumbre externa real |
| R08_INDEXES_RACE | Schema e índices existentes instalados en DB nueva; adquisición simultánea comparte intento; dos transacciones sincronizadas requieren 4 lecturas/reintentos y dejan una SALE, historia y versión 1 | Presencia y concurrencia locales, no explain/latencia ni todos los índices negativos del entorno real |
| R10_RECOVERY | GET 404 produce summary partial/failed=1, conserva SUBMITTED; siguiente GET confirma la misma operación; corrida estable y sin POST | Se verificó resumen, no exit code del CLI global ni aprobación del responsable |

**Validaciones:** nueve escenarios nuevos de integración aislada (32 GET y 9 POST
del simulador para sus distintas operaciones; todos los POST de reconciliación=0)
y un único caso Vitest afectado del simulador, aprobado (otros tres no seleccionados).
Diez casos distintos dirigidos; no suite completa ni nuevo ensayo REG-03. Hubo
repeticiones acotadas de REG-08 y reconstrucción del lote tras corregir fallos
instrumentales: resolver el CLI como `prisma/build/index.js`, consultar metadata
de índices con mongosh de sólo lectura en vez de devolver el cursor mediante
Prisma raw, y continuar casos independientes ante fallo individual. No se detectó
ni corrigió un defecto de negocio. Typecheck, ESLint de los tres scripts afectados
y `git diff --check` satisfactorios; no build, push, deploy ni servicios reales.

**Auditoría de los siete criterios locales:**

1. Aislamiento: config guard, URI generada y proceso propio; nueve DB sintéticas,
   endpoints loopback y selector cerrado de escenarios; sin clientes remotos.
2. Mutaciones sólo por fixture inicial y casos de uso/adaptadores; schema/índices
   sólo en esas bases; expiración y cinco minutos naturales sin editar registros.
3. Snapshots/ledgers y asserts por caso prueban identidad, acumulados, bloqueo,
   estabilidad y ausencia de duplicados dentro del nivel L descrito.
4. Se reutilizaron schema e instalador; índices observados y reintentos Mongo
   reales documentados sin afirmar rendimiento ni configuración de staging.
5. JSON único versionado, huellas verificadas, límites explícitos y limpieza
   comprobada. Los intentos instrumentales fallidos no se cuentan como aprobaciones.
6. Matriz completa y secuencia externa consolidada conservan la aceptación y
   limitaciones, una sola aplicación Lauril Ecommerce y pedidos reservados.
7. Validaciones proporcionales aprobadas y cambios acotados para commit local.
   El commit de este cierre contiene código, ficha y evidencia verificables.

**Continuidad:** REG-01/02/09 son las únicas completamente aprobadas en sus
escenarios aceptados: avance 3/10. REG-03/04/05/06/07/08/10 permanecen pendientes
de las evidencias MP/S/funcionales indicadas. Todos los bloqueantes productivos
anteriores siguen abiertos. No hubo intervención del propietario durante L.
Para el siguiente bloque externo basta agrupar confirmación de entorno Lauril,
autorización específica de recursos/importes y responsable operativo; no pedir
otra aplicación ni cambios de webhooks. Antes de esa autorización debe quedar
concreta la instrumentación acotada pendiente, como exige el procedimiento.

## Continuidad consolidada de finalización B1 — 30/11/2026

Se conserva GOAL-B1-02 abierto por dependencia externa; no se crearon Goals por REG ni se modificó su estado para eludir el gestor. GOAL-B1-01 y el alcance local de GOAL-B1-03 permanecen completados. La instrucción vigente agrupa la finalización en este mismo expediente.

Procedimiento vigente y autorización propuesta: [B1-EXTERNAL-VALIDATION.md](B1-EXTERNAL-VALIDATION.md). Sustituye la indicación anterior de que faltaba preparar comandos acotados de auditoría/captura/recuperación. Sólo Lauril Ecommerce; sin modo externo en los runners de laboratorio aprobados. `scripts/validate-b1-staging.ts` es el instrumento operativo separado: manifest de autorización/revisión/base/vencimiento, audit de sólo lectura con selector real/explain/índices, observe GET acotado y recover de un refund SUBMITTED conocido por el finalizador real/CAS, sin POST, checkpoint global ni edición directa de estados. Conserva evidencia ante fallo y no sobrescribe salidas. Ledger limitado al proceso, sin aprobar automáticamente una REG. El adaptador incorpora trazabilidad mínima de envíos HTTP mediante hashes y requestId, sin headers, cuerpos, URLs ni credenciales; no cambia clasificación, idempotencia ni reglas financieras.

No se identificaron defectos nuevos de negocio; se completó instrumentación pendiente. #10021/#10031 intactos; evidencias anteriores preservadas; B2/C1 y AGENTS.md sin modificar. Sin consultas a Atlas/Mercado Pago, acceso VPS, operaciones remotas/financieras, push, merge ni despliegue.

Estado integrado inalterado: REG-01 aprobada en su escenario informado; REG-02 aprobada (OBS-16 conserva complementos de staging pendientes); REG-09 aprobada 10/10. REG-03/04/05/06/07/08/10 pendientes externas/operativas, con la cobertura U/L previa intacta. **3/10; B1 no aprobado por completo.** REG-03/07 no se forzarán; REG-04 exige carrera observada y REG-06 sus ramas reales. Sin evidencia segura, resolución, postergación expresa o mantenimiento como bloqueante son decisiones del propietario, no cierres automáticos.

Simplificaciones justificadas de AGENTS.md, sólo propuestas: unir «Validación proporcional»/«Validación completa» (repiten límite de tests y preferencia por CI); reunir «Protocolo inicial»/«Contexto y búsquedas»/«Principio general» (repiten búsqueda dirigida/lectura mínima). Mantener invariantes financieras, aislamiento, protección de secretos, alcance y restricción del VPS. El texto de AGENTS.md no exige Goals por regresión: ese requisito histórico del expediente queda sustituido por la instrucción consolidada actual, sin modificar el archivo de instrucciones.

Corrección adicional necesaria para el bloqueante runtime ya registrado: overrides acotados de minimatch 3.1.5 → brace-expansion 1.1.21 y minimatch 5.1.9 → brace-expansion 2.1.7; source-map-js 1.2.2. Resolución e instalación exclusivamente con caché npm offline, sin scripts ni red. Se comprobó glob en ambas ramas, roundtrip de source maps y exportación/lectura Excel. Se conserva brace-expansion 5.0.9 de tooling y uuid con su clasificación previa; no se declara auditoría completa ni ausencia de vulnerabilidades. Los tres parches runtime quedan resueltos en el código local; todavía no están desplegados ni contrastados mediante build/CI del release. No se ejecutó build porque el layout usa next/font/google y la instrucción vigente impide operaciones remotas antes de autorización; no sustituirlo por una compilación con configuración alterada.

Validación final de esta preparación: ocho casos dirigidos distintos aprobados (cuatro guardas/parser/transporte, auditoría completa con selector real e índices/explain, recuperación del comando tras gracia natural y bloqueo previo a ella, trazabilidad sanitizada tolerante a fallo de logger, compatibilidad de los tres parches runtime). Hubo correcciones y repeticiones acotadas del arnés de recuperación y de auditoría al endurecer sus guardas; no se repitieron las REG aprobadas ni el laboratorio 9/9. Typecheck, lint de los tres archivos de código afectados y revisión de diff satisfactorios. [Evidencia local del instrumento](evidence/b1-staging-instrument-local-20261130.json): audit/recovery con huellas registradas por corrida; la corrección posterior de la variable del subproceso mongosh afecta sólo audit, no el recorrido recover ya validado; no nuevas aprobaciones integradas. No build ni auditoría online. Recomendación: revisión e incorporación a staging después de la autorización agrupada, sin merge ni habilitación productiva hasta resolver criterios y bloqueantes restantes.


## Finalización consolidada B1 — corte local histórico, 30/11/2026

La autorización consolidada permite cambios funcionales/pruebas/documentación
exclusivamente en b1-integration. Sustituye las restricciones históricas que
impedían preparar código; no habilita remotos, instalación/activación, push ni
despliegue. Los registros anteriores se conservan como evidencia histórica.
No se intervino en #10021/#10033 ni en B2/C1/producción. REG-05 sigue aprobada;
REG-06 conserva toda su evidencia aceptada y el pendiente externo del FULL tras
HTTP 422 unprocessable_content, sin atribuir una causa no demostrada.

### Corrección visual y trazas

El detalle del cliente usa reservationActive también para el mensaje: con reserva
vencida/liberada o pedido cancelado no invita a continuar pagando, aun si el pedido
sigue PENDING_PAYMENT antes del expirador. No cambia estados ni afirma liberación
por vencimiento; mantiene mensajes de acreditación/revisión/reembolso y prioridad
de solicitudes abiertas. Se verificó el render con el arnés existente y mocks;
no acredita una sesión E2E de Next.js ni actualización automática de una pestaña
que permanezca abierta al vencer.

payment.provider_http agrega providerCode al registro failed de la misma requestId,
usando el parser/sanitizador existente (máximo 100 caracteres, alfanumérico,
guion/guion bajo). Conserva status HTTP en failed cuando hubo respuesta; timeout
sin respuesta conserva null. dispatch/response siguen registrados antes de leer
el cuerpo; providerCode es null hasta extraerlo. No registra body/headers/URL/PII,
ni cambia clasificación financiera. Código inválido/no parseable queda null;
fallar el logger no altera el resultado del gateway. Esto permite diagnosticar
futuros errores sin explicar retroactivamente el 422 conocido.

### REG-03 — recuperación sin webhook

Laboratorio existente con MongoDB real efímero y proveedor HTTP loopback: refund
con ID conocido, gracia natural de cinco minutos, cero eventos webhook, GET-only
en conciliación, exactamente un POST inicial y un refund remoto simulado. Termina
CONFIRMED/REFUNDED, saldo cero, misma solicitud/clave, SALE e inventario intactos;
repetición sin cambios. Cobertura técnica local aprobable. Falta confirmación
integrada equivalente con recurso de Prueba autorizado si se exige cierre de REG.

### REG-04 — concurrencia webhook/conciliación

Ambas intercalaciones del procesador real y conciliador sobre MongoDB local
pasaron: gana webhook y gana job, con lectura concurrente demorada. Misma solicitud,
ID y huella; sin degradación de CONFIRMED ni segunda SALE/refund/POST. Los webhooks
se invocan como caso de uso, sin entrega HTTP/firma real. Cobertura local aprobable;
la carrera integrada requiere intervalos superpuestos y correlacionados de
notificación auténtica y conciliación en staging, no una secuencia manual.

### REG-07 — timeout y ausencia de duplicación

POST demorado y timeout después de aceptación simulada pasaron sin duplicación.
Cuando no se recibe ID externo, el GET recupera acumulado/saldo autoritativos pero
la solicitud queda REQUIRES_REVIEW con refund_correlation_unproven; una nueva
solicitud se bloquea. No es una confirmación por importe ni una recuperación
financiera cerrada. Con ID conocido, la recuperación GET conserva la identidad y
confirma sin reenvío. Contención e idempotencia locales aprobables; demostrar
un timeout real y su recuperación/correlación suficiente sigue siendo externo.
No fabricar fallos sobre pagos reales ni usar #10021 como prueba de timeout.

### REG-10 — comprobaciones técnicas

R10_RECOVERY verificó HTTP 404, preservación de SUBMITTED, siguiente conciliación
GET exitosa, confirmación única, repetición sin cambios e inventario intacto.
Dos pruebas dirigidas adicionales acreditan escalamiento a las 24 horas sin POST
y que un 503 global no adelanta el candidato/checkpoint. Se reutiliza, sin repetir,
la evidencia previa del instrumento recover con baseline, GET acotado y CAS
(evidence/b1-staging-instrument-local-20261130.json). Cobertura técnica local
completada; responsables y procedimiento aceptados se conservan. Su aprobación
integrada sigue dependiendo de recuperación externa y cierre consistente.

### REG-08 — paquete operativo preparado, sin instalar ni activar

Lanzador y service/timer revisables en scripts/ops/b1-staging; procedimiento en
OPERATIONS.md, sección del paquete independiente. Reutiliza guardas del expirador,
resuelve release dinámico, base/host exactos, flag/token existentes, lock exclusivo
propio, logs permitidos y timer diez minutos después del fin. Sintaxis comprobada;
PM2/proc/dotenv reales, systemd-analyze verify, flock y primera ejecución programada
quedan para Linux/staging con autorización separada. No repetir índices/selector/
rendimiento aprobados. No activar mientras el conjunto seleccionable pueda
intervenir en #10021/#10033 bajo la exclusión vigente.

### Resultados y evidencia preservada

Diez casos dirigidos distintos, diez aprobados: cuatro Vitest y seis del laboratorio
(REG-03, dos REG-04, dos REG-07, un REG-10). Sin repetir REG-05/06/08 aprobadas.
Typecheck, lint sólo de código modificado, node --check del lanzador y diff --check
satisfactorios. MongoDB efímero y simuladores cerrados con cleanupOk=true. No suite
completa, build, consultas ni escrituras remotas. El selector del laboratorio ahora
admite varios nombres explícitos, rechaza desconocidos/duplicados y conserva el
comportamiento por defecto; permite compartir una sola espera natural de gracia.

- [Índice y hashes de esta preparación](evidence/b1-consolidated-local-20261130.json).
- [REG-03 nueva evidencia](evidence/b1-consolidated-reg03-20261130.json).
- [REG-04/07/10 nueva evidencia](evidence/b1-consolidated-group-20261130.json).
- [Cuatro pruebas Vitest](evidence/b1-consolidated-vitest-20261130.json).

No se aprueba una REG integrada nueva mediante simulación. Permanecen REG-01/02/
05/09 aprobadas (4/10), REG-06/08 parciales y aceptación operativa REG-10 preservada.
Se puede aprobar el alcance técnico local indicado de REG-03/04/07/10; no confundir
esas aprobaciones con cierre externo. Se conservan complementos externos históricos
como OBS-16/E2E pendientes, sin repetir evidencias válidas ni ampliarlos aquí.

Próximo paso: revisión del paquete y autorización separada de incorporación a
staging y del conjunto seleccionable. Resolver antes la incompatibilidad entre el
job global y los pedidos excluidos; luego comprobar las unidades y una primera
corrida programada. Agrupar la evidencia externa imprescindible REG-03/04/07/10 y
el pendiente 422/confirmación FULL de REG-06 bajo alcance expresamente autorizado,
reutilizando casos existentes permitidos. Si un escenario externo obligatorio no
ocurre con seguridad, sigue pendiente o requiere una decisión explícita de alcance;
no se aprueba por simulación ni por ausencia de oportunidad.


## Runner acotado — preparación local autorizada para el candidato consolidado

Implementado scripts/validate-b1-scoped-reconciliation.ts, sin cambio de negocio,
esquema, dependencias ni exposición pública. Reutiliza selector/finalizador/job
reales; única allowlist de fixture, GET-only, checkpoint propio en memoria y
escrituras transaccionales limitadas al seguimiento del refund autorizado.
Rechaza #10021/#10033 por manifest y por número real en la transacción; no se
accedió a los pedidos reales. Los centinelas de prueba con esos números existen
sólo en MongoDB efímero local. Preservar todas las aprobaciones anteriores,
especialmente REG-05 y la parte aceptada de REG-06; 422/FULL externo sigue pendiente.

Diez casos NUEVOS de aislamiento aprobados; no se repitieron los diez anteriores.
Se corrigió durante desarrollo el aborto de violaciones de alcance en GET: el job
normal las trataría como error de candidato, el runner las propaga como aborto.
Se repitieron sólo comprobaciones afectadas por ese cambio y guardas adicionales.
MongoDB real local acredita rollback y ausencia de cambios en pedidos ajenos,
inventario/SALE, eventos, auditorías y checkpoint global; selección antes de la
gracia devuelve cero sin GET. La prueba inyecta reloj sólo localmente; el CLI no
admite override de tiempo y las integradas requieren gracia natural.

Resultados/huellas: evidence/b1-scoped-local.json y artefactos vinculados.
Typecheck, lint dirigido y diff check aprobados; sin build/suite global, remotos,
push, despliegue, servicios ni finanzas externas. No nueva REG integrada aprobada.
Secuencia y alcance vigentes: B1-EXTERNAL-VALIDATION.md, sección del runner
implementado. REG-03/10 comparten devolución; REG-04/08 otra fase del mismo pedido
cuando sea viable; timeout financiero REG-07 no se sustituye por timeout GET.


## Antecedente de aceptación y guarda REG-08 — 30/11/2026

Esta sección actualiza el estado operativo; conserva intactas las evidencias
históricas y sustituye sus restricciones de selección de #10021/#10033 sólo
para el seguimiento GET/CAS autorizado. No autoriza nuevos POST, claves de
idempotencia ni modificaciones manuales de estados financieros.

- REG-03, REG-04 y REG-07: aceptadas por el titular para esta etapa mediante la
  cobertura automatizada existente. Recuperación externa sin webhook,
  concurrencia auténtica y timeout financiero real, respectivamente, no ejercitados.
- REG-10: aceptados el procedimiento, cierre financiero consistente y cobertura
  técnica local; recuperación externa no ejercitada.
- REG-05: definitivamente aprobada. Evidencias anteriores conservadas sin repetir.
- Pedido #10034: lote integrado finalizado; un pago de Prueba ARS 4.500,
  PARTIAL ARS 1.500 y FULL del saldo ARS 3.000 confirmados; saldo cero e inventario
  sin cambios por devoluciones. El timer transitorio verificó la guarda terminal,
  no recuperación ni recurrencia permanente. Registro privado comunicado por el
  propietario: b1-10034-v3fUk8, closure-result-2fe752f7-4394-41a9-a508-8ed1cc717366.json.
- REG-08: guarda local implementada exclusivamente en conciliación antes de los
  dos caminos que pueden adquirir una devolución nueva. Persiste REQUIRES_REVIEW
  y registra late_payment_requires_review; no crea devolución ni clave. El estado
  sigue visible en la alerta administrativa existente. La revisión diaria de
  intentos REQUIRES_REVIEW incluye expresamente los que carecen de devolución;
  no depender del selector automático ni de la permanencia del journal para
  mantener abierto el caso. Webhook conserva su auto-refund legítimo. Solicitudes
  existentes conservan confirmación GET/CAS con correlación suficiente.

Nueve casos dirigidos aprobados, typecheck satisfactorio. Evidencia nueva:
[evidencia de la guarda](evidence/b1-reg08-guard-vitest.json). Se reutilizan fixtures
unitarios existentes; sin pedidos ni operaciones externas, build ni suite completa.
REG-08 no se considera validada operativamente hasta ejecutar y observar la
recurrencia en staging con el candidato publicado y desplegado bajo autorización.

### Excepción REG-06 abierta al 30/11/2026 — antecedente del cierre financiero

Pedido #10033; HTTP 422 unprocessable_content pendiente, causa no demostrada.
Se conservan todas las evidencias aprobadas. Responsable: titular técnico del
proyecto. Primera revisión acordada: 01/12/2026 10:00 ART (13:00 UTC); si la
instalación ocurre después, revisar inmediatamente. Seguimiento diario hasta
resolución y escalamiento inmediato ante rechazo, discrepancia o incertidumbre.

Conservar referencias y claves existentes. Cotejar mediante GET identidad,
moneda, importes y devoluciones con el pedido, intento e inventario; registrar
hora UTC, resultado, responsable y siguiente revisión en el registro privado de
incidentes. REQUIRES_REVIEW o la antigüedad no demuestran ni resuelven la devolución.
No reenviar POST, generar claves ni forzar confirmaciones. Cerrar la excepción
sólo con evidencia externa suficiente o resolución expresamente autorizada.
El conciliador GET no resuelve por sí mismo un envío que continúa rechazado.
