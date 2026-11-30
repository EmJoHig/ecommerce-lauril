# B1 — FIX-06, FIX-04 y FIX-05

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
