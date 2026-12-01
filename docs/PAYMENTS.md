# Pagos

F14 está completada y validada con integración real de prueba en staging aislado.
La implementación utiliza Mercado Pago Checkout Pro mediante Orders API, no
Preferences. Mercado Pago está habilitado en producción con
`MERCADO_PAGO_ENABLED=true`. F15 completó la habilitación comercial el 2026-09-22
al verificar que la configuración ya estaba activa en producción.
El valor por defecto y la configuración de ejemplo pueden seguir en `false`
hasta que cada entorno sea habilitado explícitamente; cerrar F14 no activa pagos.

## Contrato y persistencia

`PaymentGateway` usa DTOs propios, sin dependencia del dominio en Prisma o un SDK:

```ts
interface PaymentGateway {
  createCheckout(input: CreateExternalCheckoutInput): Promise<ExternalCheckout>;
  getPaymentState(providerResourceId: string): Promise<ExternalPaymentState>;
  refundOrder(input: RefundOrderInput): Promise<ExternalRefundResult>;
}
```

`MercadoPagoOrdersGateway` implementa el contrato con `fetch` nativo, timeout y
errores normalizados. Tokens y secretos permanecen en el servidor, fuera de HTML,
respuestas públicas y logs. La firma del webhook se verifica por separado.

- `PaymentAttempt`: historial 1:N por pedido, número de intento, importe y moneda,
  recurso externo, estado y clave de idempotencia persistida.
- `PaymentEvent`: inbox deduplicable con metadata mínima y estados `RECEIVED`,
  `PROCESSED`, `IGNORED` o `FAILED`; no guarda body crudo ni firmas.
- `PaymentRefund`: operación FULL/PARTIAL con importe, clave propia, metadata
  externa mínima y estados `CREATED`, `SUBMITTED`, `CONFIRMED`, `FAILED` o
  `REQUIRES_REVIEW`.

Los importes se representan en centavos enteros (`bigint`); la conversión a
decimales del provider no usa floats.

## Creación de checkout

1. El checkout local valida carrito, identidad, envío y stock; crea el pedido
   `PENDING_PAYMENT` y reserva `stockReserved` sin movimientos físicos.
2. La Server Action exige sesión customer válida y aplica rate limit.
   `StartPaymentCheckout` revalida customer/usuario activos y ownership del pedido,
   además de pedido pendiente, no vencido y reserva no liberada. Tokens guest
   históricos permiten lectura, nunca iniciar un nuevo pago.
3. Adquiere o reutiliza un `PaymentAttempt` y llama fuera de la transacción a
   `POST /v1/orders` con su `X-Idempotency-Key` persistida.
4. Guarda recurso externo, estado y URL HTTPS del checkout. Si ya dispone de esa
   URL, la reutiliza sin repetir el POST.
5. El retorno del navegador sólo informa al comprador: nunca confirma el pago.

## Webhook y aprobación autoritativa

`POST /api/payments/mercado-pago/webhook` verifica HMAC-SHA256 con
`timingSafeEqual`. Normaliza espacios y construye el manifest con `data.id` del
query, `x-request-id` y el timestamp firmado; `data.id` en minúsculas es siempre primario.
Sólo si falla esa firma y el ID cumple `^ORDTST[A-Z0-9]+$`, admite compatibilidad
sandbox con `data.id` en casing exacto, usando el mismo secreto, request ID y timestamp.
La consulta y el procesamiento conservan el ID original. Orders productivas
exigen minúsculas en el manifest. El log de compatibilidad no incluye firmas ni secretos.

Una firma inválida devuelve 401. Tras autenticar se limita y valida el body, cuyo
`data.id` debe coincidir con el query. El inbox usa `body.id` como `providerEventId`
cuando existe; Checkout Pro Orders puede omitirlo, por lo que se usa entonces
`request:<x-request-id>` autenticado, con límite de 255 caracteres. `data.id` es
`providerResourceId`, no un ID de notificación.

El evento se persiste antes de consultar `GET /v1/orders/{id}`, única fuente de
verdad del pago. Sólo `processed/accredited`, con recurso, referencia, moneda ARS,
total y total pagado coherentes, habilita aprobación automática.

Una transacción MongoDB relee evento, intento, pedido y reserva; convierte la
reserva en venta consumiendo `stockOnHand` y `stockReserved`, registra `SALE`,
transiciona `PENDING_PAYMENT -> PAID`, crea historial y confirma intento/evento.
Los controles de versión, escrituras condicionales e índice único de SALE por
inventario/pedido impiden repetir efectos físicos o la transición PAID.

## Idempotencia y estados

- Las claves únicas del checkout local evitan duplicar pedidos.
- Cada intento nuevo recibe número y clave nuevos; el retry técnico conserva la
  clave. El índice parcial `CREATED/PENDING` permite como máximo un intento activo.
- `PaymentEvent(provider, providerEventId)` deduplica notificaciones. Un request ID
  distinto no evita las defensas transaccionales de estado e inventario.
- Cada refund nuevo tiene su propia UUID; un timeout o retry no genera otra clave.
  El índice parcial `CREATED/SUBMITTED` permite como máximo un refund activo por intento.

Los estados externos pendientes/processing mantienen el intento `PENDING` y no
modifican pedido ni inventario. `failed` termina el intento como `REJECTED` y
`canceled` como `CANCELLED`; ambos conservan el pedido `PENDING_PAYMENT` mientras
su reserva siga vigente. El cliente puede crear otro intento sobre el mismo pedido,
sin cambiar su checkout key. `Order.PAYMENT_REJECTED` no representa el rechazo de
un intento individual.

`CREATED`, `PENDING`, `APPROVED`, `PARTIALLY_REFUNDED` y `REQUIRES_REVIEW` no
habilitan un nuevo intento. Un intento totalmente `REFUNDED` sólo puede permitirlo
si nunca hubo venta local y el pedido pendiente conserva una reserva válida.
Combinaciones desconocidas o incoherencias quedan `REQUIRES_REVIEW`, sin asumir
aprobación ni alterar inventario; requieren revisión operativa.

## Reembolsos parciales y totales

Administración exige `orders.write`, feature flag habilitada y un pedido
`PAID/PARTIALLY_REFUNDED` con intento coherente. Valida importe positivo que no
supere el restante reembolsable. Solicitar exactamente el restante se trata como FULL.

El FULL usa `POST /v1/orders/{id}/refund` sin body de monto. El PARTIAL envía
`transactions: [{ id, amount }]`, con ID de pago inequívoco y monto decimal exacto.
Si hay múltiples pagos y no puede elegirse uno inequívocamente, no se adivina.
La aceptación de la solicitud deja el refund `SUBMITTED`: la UI informa que espera
confirmación, no muestra de inmediato el pedido como reembolsado.

El GET autoritativo calcula el acumulado desde `transactions.refunds[].amount`
sumando centavos exactamente. Datos insuficientes para calcularlo requieren revisión.
La confirmación actualiza intento y refund local cuando puede correlacionarlo,
limpia su error y registra fecha de confirmación. Las transiciones son
`PAID -> PARTIALLY_REFUNDED/REFUNDED` o `PARTIALLY_REFUNDED -> REFUNDED`;
el historial sólo se agrega si cambia realmente el estado, con actor nulo para el provider.

Refund no equivale a devolución física: nunca repone stock, crea RETURN/CANCELLATION
ni reconstruye reservas. Una devolución física requiere otra operación administrativa
explícita. La solicitud administrativa deja auditoría mínima, sin datos sensibles.

## Pago tardío y recuperación

La expiración local libera reserva y cancela el pedido sin llamadas HTTP al provider.
Si luego se acredita un checkout viejo, la validación autoritativa detecta la
cancelación/liberación o falta de reserva: no vende ni vuelve a reservar; crea o
reutiliza un refund FULL persistido con su propia idempotencia.

Los fallos transitorios usan el retry existente del webhook: evento `FAILED` y
respuesta 5xx, conservando refund y clave. Exclusivamente en este auto-refund,
`INVALID_REQUEST` con `providerCode=unprocessable_content` también es transitorio;
no cambia la clasificación global de 422 ni los refunds administrativos.
Los errores permanentes dejan intento/refund `REQUIRES_REVIEW`, evento procesado
y log seguro, sin un ciclo automático de 5xx.

La confirmación autoritativa total para un pedido CANCELLED deja
`PaymentAttempt=REFUNDED` y reconcilia el FULL correspondiente a `CONFIRMED`,
incluso si quedó `REQUIRES_REVIEW`, cuando la correspondencia por intento, recurso
e importe es inequívoca. Limpia `failureCode`, establece `confirmedAt` y actualiza
el estado del provider, sin crear otro refund.
El pedido permanece `CANCELLED`: no hubo venta local, no hay SALE ni cambios de
`stockOnHand`, y `stockReserved` permanece en cero tras la expiración.

Existe una corrida operativa de reconciliación; el timer productivo se confirmó
activo el 17/11/2026 y nuevamente el 23/11/2026. Los casos ambiguos requieren
intervención operativa.

## Reconciliación periódica de Mercado Pago

`npm run db:reconcile-payments` concilia la confirmación de pagos pendientes
(pending payment settlement), recuperando notificaciones perdidas mediante un GET
actual de `/v1/orders/{providerResourceId}` usando el gateway existente (timeout
de 10 segundos, sin nuevos retries HTTP). El webhook sigue siendo primario.
`ProcessMercadoPagoWebhook` y `ReconcileMercadoPagoPayments` invocan
`FinalizeMercadoPagoPayment`: una sola implementación de integridad, clasificación
de estados, confirmación transaccional, refunds y pago tardío. La reconciliación
no crea `PaymentEvent` ni inventa IDs de notificación.

- Selecciona proveedor `MERCADO_PAGO`, estados `CREATED/PENDING` o intentos con
  refund local `CREATED/SUBMITTED/REQUIRES_REVIEW`,
  `updatedAt < cycleCutoff`, fijado al inicio de cada ciclo como `now - 5 minutos`. Orden ascendente `(updatedAt, id)`, páginas
  de 25, máximo 100 candidatos por corrida y procesamiento secuencial.
- Conserva los índices y checkpoint existentes. La selección relacional de refunds
  requiere validar su plan/costo real en staging; no agrega schema ni índices.
- Los estados terminales/revisión sólo se incluyen si hay solicitud local abierta,
  en modo de seguimiento sin nuevas ventas ni solicitudes externas. No barre todos
  los pagos históricos ni resuelve automáticamente correlaciones ambiguas.
- Sin `providerResourceId`: `skipped/missing_provider_resource`, sin mutación ni
  búsqueda externa. No hay identificador alternativo seguro implementado.
- Antes de finalizar, dentro de la transacción y de cada retry, relee el intento
  y exige el mismo `updatedAt`; en confirmación de pago debe continuar
  `CREATED/PENDING`, y en seguimiento debe existir todavía un refund abierto.
  Si cambió, devuelve `ignored/candidate_changed` sin escribir. Una respuesta
  PENDING tardía no degrada un APPROVED confirmado por webhook u otra corrida.
- `updatedAt` es una guarda de frescura, no un contador de versión: se compara
  mediante `Date.getTime()` (milisegundos). Dos actualizaciones pueden coincidir.
  Los cambios de snapshot y de finalización actualizan este campo; incluso una
  modificación de metadata puede provocar un skip inocuo. Si dos cambios dejan
  el mismo estado/timestamp, esta guarda puede no distinguirlos. La seguridad
  monetaria depende además de releer/validar datos vigentes, del estado permitido,
  de la transacción, del CAS de pedido/inventario y del índice SALE; no del reloj.
- Para candidatos vigentes conserva todas las comprobaciones existentes de
  proveedor/recurso, referencia externa, moneda, importe esperado y pagado,
  pedido y refunds. Inconsistencias pasan a revisión, nunca autorizan una venta.
- Mantiene transacción, CAS del pedido/inventario, unicidad SALE y protección
  `updateSnapshot` de checkout. No depende de un lock del scheduler para integridad.
- Un pedido PAID con intento PENDING sigue la regla existente de revisión por
  inconsistencia. Refund remoto parcial/total sigue las reglas comunes, sin restock.

La expiración no consulta Mercado Pago. Si cancela/libera reserva antes de la
confirmación, el reconciliador persiste el intento en REQUIRES_REVIEW y emite
late_payment_requires_review; no crea solicitudes de devolución ni claves de
idempotencia, ni hace POST, reserva nueva o SALE. La misma guarda cubre reservas
que no pueden convertirse en venta. El estado persistido activa la alerta
administrativa existente y debe incluirse en la revisión diaria, aunque ya no
sea candidato automático por carecer de una devolución abierta. El envío inicial exige webhook auténtico
o intervención autorizada con la operación/clave persistidas. Un refund enviado o
incierto sigue recibiendo GET; sólo se confirma con identidad externa suficiente.
Las solicitudes abiertas de más de 24 horas se escalan a revisión cuando pueden
evaluarse. Un resultado con revisión o fallo produce resumen partial y salida 1.

Un refund con solicitud local abierta sí se recupera después de APPROVED o
PARTIALLY_REFUNDED sin webhook. Uno iniciado directamente en Mercado Pago sin
registro local **puede no detectarse**: requiere control manual de movimientos.

### Continuidad autónoma entre corridas

`PaymentReconciliationCheckpoint` conserva cutoff fijo, cursor lexicográfico
`(updatedAt, id)` y versión. Cada registro visitado avanza el checkpoint mediante
CAS, incluso ante skip o error individual. Al agotar el conjunto elegible se
cierra el ciclo; la próxima ejecución abre otro, con nuevo cutoff y cursor nulo.
Los candidatos nuevos o actualizados fuera del cutoff esperan el próximo ciclo.
No se modifica artificialmente updatedAt de PaymentAttempt para mover la cola.

Dos procesos pueden consultar el mismo candidato, pero los pagos conservan las
mismas guardas y sólo un CAS puede avanzar desde una versión dada. El perdedor
relee y termina. Un crash entre pago y checkpoint permite repetir sin duplicar
SALE. Fallos globales detienen la corrida sin adelantar el registro interrumpido;
los avances previos permanecen. La primera creación se protege con el ID único.

La prueba de 150 candidatos verifica: corrida 1 visita los primeros 100 con 404;
corrida 2, sin parámetros y con una nueva instancia, aprueba los otros 50 y cierra
el ciclo; corrida 3 abre otro ciclo y vuelve a intentar los 404. El bloqueo por
starvation anterior queda corregido, sin cursor manual ni almacenamiento local.

REFUND RECONCILIATION: **implementada para solicitudes locales abiertas**.
Devoluciones sin solicitud local y correlaciones insuficientes: **control manual**.

GOAL-B1-02 incorpora `npm run validate:b1:reg03` como ensayo exclusivamente local:
persistencia MongoDB nueva/efímera y proveedor HTTP simulado con el gateway real.
Reproduce un refund conocido SUBMITTED sin confirmación local y lo recupera por
GET, con bloqueo de POST en seguimiento y evidencia estructurada. No cambia este
flujo operativo, no utiliza credenciales ni pedidos reales y no aprueba REG-03.
Un refund directo sin solicitud local, un POST incierto sin ID y uno conocido
pendiente siguen siendo escenarios distintos.
[Contrato y límites](B1-PAYMENT-STATUS.md#goal-b1-02--recuperación-financiera-reg-03),
[ejecución local](OPERATIONS.md#ensayo-local-aislado-de-reg-03).

### Revisión manual de pagos y reembolsos

Mientras el volumen sea bajo, el operador revisa diariamente en Mercado Pago los
pagos y refunds posteriores al último control, incluso los de intentos locales
`APPROVED` sin solicitud local abierta. También revisa en
MongoDB Atlas, con acceso de solo lectura, los `payment_attempts` en
`REQUIRES_REVIEW`, los `payment_refunds` en `CREATED`, `SUBMITTED` o
`REQUIRES_REVIEW`, y los logs `payment.requires_review`,
`payment.refund_requires_review` y resúmenes de reconciliación `partial/error`.
Registrar hora UTC del control y los IDs de pedido, intento y recurso externo
en un registro privado de incidentes; no copiar credenciales ni datos personales.

Para cada caso, comparar el recurso y la referencia externa de Mercado Pago con
el intento y pedido locales, moneda, total, importe efectivamente cobrado y suma
de refunds. Comprobar también estado del pedido, reserva y movimientos `SALE`:
un pedido cancelado por pago tardío debe conservar cero ventas; uno `PAID` debe
tener una sola venta por inventario/pedido. Verificar en Mercado Pago si una
solicitud de refund `CREATED/SUBMITTED/REQUIRES_REVIEW` ya fue aceptada o
ejecutada antes de cualquier reintento. Una respuesta de envío ambigua no prueba
que el provider no haya procesado el refund.

Si los importes o estados no coinciden, suspender el despacho y nuevos reembolsos
de ese pedido, documentar la evidencia y escalar una corrección puntual tras
confirmar el estado autoritativo en Mercado Pago. No ejecutar otro refund a ciegas
ni editar `Order`, `PaymentAttempt`, `PaymentRefund` o inventario manualmente.
El panel administrativo permite solicitar refunds solamente para pagos locales
coherentes `PAID/PARTIALLY_REFUNDED`; no muestra ni resuelve por sí solo todos
los casos `REQUIRES_REVIEW`. Si no hay identidad externa suficiente o solicitud
local, el desajuste requiere resolución puntual auditada; el job no adivina vínculos.

El endurecimiento B1 exige coincidencia del acumulado remoto/local antes de una
nueva solicitud y un saldo esperado vigente en el formulario. La confirmación
correlaciona el delta acumulado con el importe de la operación, incluso si el
último PARTIAL completa el total. Snapshots atrasados y respuestas POST demoradas
no reducen refunds confirmados. Las operaciones en revisión bloquean nuevos
reembolsos administrativos. Diagnóstico OBS-07 a OBS-15, propuesta de incidencias,
límites y regresión de staging: [B1-PAYMENT-STATUS.md](B1-PAYMENT-STATUS.md#endurecimiento-técnico-obs-07-a-obs-15--30112026).

Resumen, errores, paginación operativa y configuración del timer: ver
[OPERATIONS.md](OPERATIONS.md#reconciliación-de-pagos).

## Validación de F14E

En staging aislado se validaron pagos automáticos aprobados y pendientes,
cancelación de intento y nuevo intento aprobado, una única SALE/transición PAID,
webhooks duplicados sin repetir efectos, refunds parciales/totales sin restock y
pago tardío con retry idempotente y reconciliación final. Son pruebas de integración
de F14; no equivalen a habilitación comercial ni activan producción. F15 quedó
completada el 2026-09-22 con E2E, validación real controlada de pago/webhook en
producción y verificación final de la habilitación comercial ya activa, según
el registro de [ROADMAP.md](ROADMAP.md) y [OPERATIONS.md](OPERATIONS.md).
