# B1 — Revisión comercial y legal previa a publicación

Los textos públicos de B1 requieren aprobación final del titular de Lauril y
su asesor legal. No publicar hasta completar la identificación fiscal real,
el Formulario 960/D, la configuración de entrega y las decisiones de privacidad
indicadas abajo. Tecnoclean es solamente el punto de retiro.

## Estado de validación de staging

El propietario validó manualmente el commit `6ec5d5d` en staging: registro y
login sin Resend, cuenta, carrito y checkout, tres modalidades de entrega,
retiro gratuito, tarifas y totales, rechazo de localidad incompatible,
visualización móvil y ausencia de efectivo al retirar.

B1-FIX-02 restaura el formulario con los valores devueltos tras un error de
checkout y conserva la dirección al alternar retiro y envío. B1-FIX-03 muestra
en producto y carrito lateral los métodos activos admitidos por B1, mediante
la consulta existente, sin calculadora postal ni tarifas duplicadas. Ambas
correcciones quedan pendientes de actualización y comprobación manual en
staging por el propietario. Mercado Pago permanece fuera de estas correcciones.

Validación local de las correcciones: nueve pruebas dirigidas aprobadas
(seis unitarias y tres de navegador aislado), typecheck y build correctos.
Sin acceso al VPS ni a Atlas; sin envíos de correo ni pagos reales.

## Decisiones confirmadas y configuración

Definiciones ratificadas por el titular el 01/12/2026 para el lanzamiento.

- Marca Lauril. Tecnoclean funciona exclusivamente como punto de retiro.
- Contacto: `lauril.quimica66@gmail.com` y WhatsApp Business
  `+5492216901425`. Atención lunes a sábado, 9:00–19:00; primera respuesta
  comercial hasta el siguiente día hábil de atención.
- Retiro gratuito: Tecnoclean — Punto de retiro Lauril, Calle 68 N.º 1261,
  entre 20 y 21, La Plata. Retirar solo después del aviso de pedido listo.
- Entrega a domicilio exclusivamente en La Plata (ARS 2.500) y Berisso
  (ARS 3.500). Para Mercado Pago, preparar hasta 2 días hábiles desde la
  acreditación del pago. Desde que el pedido está listo, entregar a domicilio
  hasta 1 día hábil adicional o disponer el retiro hasta 1 día hábil adicional.
  Atención comercial lunes a sábado, 9:00–19:00, con guardia de arrepentimientos aparte.
  Revisar el cómputo exacto de días y feriados con asesor legal.
- Pago en checkout: Mercado Pago Checkout Pro. Efectivo al retirar sigue
  pendiente como desarrollo separado.
- Facturación manual mediante ARCA a cargo de Persona B. El tipo de
  comprobante y las condiciones de emisión dependen del encuadre que
  confirme el contador.
- Cambio voluntario de fragancia: 15 días corridos desde la recepción del producto, sin usar y en
  condiciones originales; diferencia de precio acordada, gestión presencial
  sin cargo adicional y traslados voluntarios acordados previamente. La redacción
  pública sigue pendiente de aprobación legal. No limita garantías ni
  arrepentimiento.

### Responsables aprobados

- **Persona A:** fabricación, control de calidad, inventario y preparación de
  pedidos.
- **Persona B:** atención al cliente, administración, facturación,
  coordinación de entregas, seguimiento de pagos, cambios, devoluciones y
  arrepentimientos.
- **Responsable técnico:** titular desarrollador del proyecto.
- **Guardia de arrepentimientos:** Persona B revisa todos los días a las
  10:00 y 18:00, incluidos domingos y feriados. Queda pendiente designar
  suplente y confirmar su cobertura y cuenta individual.

### Pendientes de aprobación o confirmación

- El contador debe confirmar el encuadre fiscal del vendedor y el tipo de
  comprobante. Los textos públicos del candidato usan una redacción fiscal
  neutral hasta la confirmación profesional.
- Faltan el nombre y apellido, CUIT y domicilio fiscal reales del vendedor,
  así como la URL oficial del Formulario 960/D y la de su logo.
- Los textos públicos existentes están pendientes de revisión del titular y
  de aprobación legal y fiscal según corresponda. La ratificación comercial
  no constituye aprobación de esos textos. Sigue pendiente resolver las
  decisiones de privacidad y el cómputo de los plazos que requieren revisión
  profesional.

### Carga en administración

En `/admin/configuracion`, quien tenga `settings.write` debe cargar el email,
WhatsApp y dirección del punto de retiro confirmados en `StoreSettings`. El
campo `businessAddress` representa el punto de retiro, no el domicilio fiscal.
El seed ahora crea instalaciones nuevas con contacto, punto de retiro y tres
tarifas aprobadas. Sus `upsert` usan `update: {}`: no corrige registros ya
existentes. Revisar y actualizar manualmente el email anterior
`hola@lauril.com.ar`, el domicilio genérico `Buenos Aires, Argentina`, la
descripción comercial antigua y los métodos heredados si están presentes.

El titular debe proporcionar por canal privado nombre y apellido, CUIT,
domicilio fiscal, datos complementarios que correspondan y los enlaces
oficiales del Formulario 960/D y su logo generados por ARCA. Hay campos
separados para guardarlos: no cargar datos de Tecnoclean ni claves fiscales.
El nombre, CUIT y domicilio del vendedor deben identificarse públicamente;
el logo 960/D con el enlace oficial debe ser visible en la página principal.
Confirmar con el asesor legal/contable la presentación exacta antes de publicar.

En `/admin/envios` deben estar activos exclusivamente `RETIRO_LOCAL`
(`PICKUP`, ARS 0), `ENVIO_LA_PLATA` (`LOCAL_DELIVERY`, ARS 2.500) y
`ENVIO_BERISSO` (`LOCAL_DELIVERY`, ARS 3.500), sin mínimos ni umbrales de
gratuidad. Crear los dos métodos locales si faltan y desactivar `ENVIO_FIJO`,
`ENTREGA_LOCAL`, `A_COORDINAR` y otros métodos antiguos. El checkout B1
oculta y rechaza métodos incompatibles; valida ciudad y provincia antes de
reservar stock. Configurar los métodos antes de publicar: de otro modo solo
estará disponible el retiro.

### Checklist de métodos de entrega

El seed actualizado crea los tres métodos aprobados en instalaciones nuevas.
Las bases existentes pueden conservar los métodos antiguos y carecer de los
dos métodos locales. Verificar su existencia real antes de crearlos; no
ejecutar el seed en producción para actualizar tarifas, porque no modifica
registros existentes.

| Código | Acción en `/admin/envios` | Tipo | Costo | Dirección | Mínimo / envío gratis |
| --- | --- | --- | --- | --- | --- |
| `RETIRO_LOCAL` | Verificar que exista y esté activo | `PICKUP` | ARS 0 | No | Ninguno |
| `ENVIO_LA_PLATA` | Crear si no existe; activar tras el despliegue | `LOCAL_DELIVERY` | ARS 2.500 | Sí | Ninguno |
| `ENVIO_BERISSO` | Crear si no existe; activar tras el despliegue | `LOCAL_DELIVERY` | ARS 3.500 | Sí | Ninguno |

Comprobar totales con una dirección de cada localidad y el rechazo de una
dirección externa. Desactivar `ENVIO_FIJO`, `ENTREGA_LOCAL` y `A_COORDINAR` al
habilitar los métodos nuevos. Los pedidos históricos conservan nombre, tipo,
dirección y costo de entrega registrados; la restricción nueva solo interviene
en la creación de pedidos.

### Sincronización y orden de publicación

El esquema B1 agrega `withdrawal_requests` (claves `request_key` y `code`
únicas, índice por `created_at`) y cinco campos opcionales a `StoreSettings`:
`seller_name`, `seller_cuit`, `seller_fiscal_address`, `fiscal_data_url` y
`fiscal_data_logo_url`. No se cambian pedidos, pagos, reservas ni inventario.
`npm run db:push` ejecuta `prisma db push` y después el script idempotente de
índices parciales; no hay Prisma Migrate ni migraciones SQL.

La prueba aislada de B1 se completó sobre un replicaset MongoDB temporal en
`127.0.0.1`: `db:push` creó la colección y los índices esperados; una segunda
ejecución quedó sincronizada. Prisma leyó un registro `StoreSettings` anterior
sin campos fiscales y persistió los cinco campos nuevos sin alterar su email
preexistente. No se observaron operaciones destructivas. La instancia de
prueba se detuvo y eliminó; esta comprobación no sustituye la revisión del
plan de sincronización en el entorno de publicación.

1. Completar y aprobar identificación fiscal, Data Fiscal y decisiones legales
   y de privacidad. Verificar respaldo restaurable y URI de la base correcta.
2. En una base de prueba independiente, aplicar `npm run db:push`, comprobar
   colección e índices y guardar una solicitud de arrepentimiento. Configurar
   los tres métodos y validar checkout e historial de pedidos antiguos. No
   usar credenciales productivas.
3. En una ventana controlada de producción, verificar respaldo reciente y
   destino de la URI; aplicar `npm run db:push` con autorización de publicación.
   Detenerse ante cualquier aviso de pérdida de datos o cambio de índices no
   previsto.
4. Preparar los dos métodos locales inactivos si no existen. Desplegar B1 con
   el acceso público controlado: hasta activarlos, el checkout nuevo solo
   ofrece el retiro correctamente configurado.
5. Cargar en `StoreSettings` contacto e identidad fiscal reales y los enlaces
   960/D. Activar los métodos locales y desactivar los antiguos. Verificar
   páginas públicas, botón de arrepentimiento, totales y rechazo de destinos
   externos antes de abrir el acceso general.

Si falla el despliegue, mantener el acceso público controlado, desactivar los
métodos nuevos y volver al artefacto anterior solo tras comprobar sus métodos
activos. No reactivar entregas nacionales contrarias a la política aprobada.
Los cambios de esquema son aditivos: conservar colección, índices y campos
nuevos durante la reversión de aplicación, sin borrado manual de datos.

## Facturación operativa

Persona B está a cargo de la facturación manual mediante ARCA. Con el encuadre
confirmado, comprobará el pedido y el pago, obtendrá los datos fiscales
necesarios, emitirá el comprobante aplicable y enviará el PDF por email.
Registrará en un control privado el número de pedido, tipo y número de
comprobante y fechas de emisión y entrega. La nota de crédito se emite
cuando corresponda. El contador debe validar el tipo de comprobante, el
momento de emisión, la identificación del comprador y la documentación de
devoluciones. La redacción pública conserva la facturación manual por ARCA.
El email del pedido y
la constancia de Mercado Pago no son comprobantes fiscales.

## Solicitudes de arrepentimiento

La página `/arrepentimiento` no exige sesión. Guarda cada solicitud en
`withdrawal_requests` con clave de envío única, código `ARR-...`, nombre,
email y fecha UTC; el número de pedido es opcional. La constancia aparece de
inmediato en la misma página.
Un reenvío de la misma clave devuelve el código original. No cancela el pedido,
libera stock ni solicita refunds. La verificación posterior de identidad debe
ser razonable y limitarse a seguridad. No se envía constancia automática por
Resend: el email ingresado es público y no está verificado, por lo que podría
usarse para enviar correos a terceros.

Persona B es responsable de la guardia aprobada. Antes de publicar, designar
suplente y confirmar quién cubre cada revisión en su ausencia.
Ambos usarán cuentas administrativas individuales y el rol
`WITHDRAWAL_OPERATOR`, sin acceso directo a Atlas. Un administrador autorizado
ejecutará `npm run db:sync:withdrawal-permissions` después de sincronizar el
esquema y asignará el rol en `/admin/administradores`. No ejecutar el seed
completo para actualizar una instalación existente. El rol concede solamente
`admin.access`, `withdrawals.read` y `withdrawals.write`; no concede lectura
de pedidos ni capacidad de reembolso.

La sección `/admin/arrepentimientos` muestra contadores, filtros, búsqueda
exacta por código ARR completo o número de pedido y prioridad para no resueltas,
de más antiguas a más recientes. El detalle muestra contacto e historial.
No hay avisos automáticos. Procedimiento mínimo:

1. Revisar pendientes y en gestión a las 10:00 y 18:00 todos los días,
   incluidos domingos y feriados. El contador del panel se actualiza al abrir
   o refrescar la página. La antigüedad se mide en tiempo calendario.
2. Abrir la solicitud y registrar una actuación al comenzar la gestión. Verificar
   identidad y compra por email o WhatsApp. Aceptar un email alternativo
   si el cliente perdió acceso al original. Pedir el número sólo si hace falta
   para localizar la compra. La solicitud se recibe también sin ese número.
3. Contactar al consumidor, coordinar devolución y conservar constancia de
   fechas, comunicaciones y decisión. Para pagos Mercado Pago, comprobar si
   ya hubo reembolso y seguir el procedimiento seguro existente.
4. Registrar la resolución obligatoria y referencia de la devolución ya
   efectuada o nota de crédito cuando corresponda. No incluir documentos de
   identidad, datos bancarios, credenciales ni secretos. Las actuaciones
   conservan operador y fecha y no se editan ni borran desde la interfaz.
   Resolver no modifica pedidos, stock, pagos ni reembolsos.

Transiciones: PENDING permite actuaciones sin cambio, IN_PROGRESS o RESOLVED;
IN_PROGRESS permite actuaciones o RESOLVED. RESOLVED es final. La versión
impide sobrescrituras: ante conflicto, recargar y revisar el historial.
Solicitudes antiguas sin estado o versión se interpretan como PENDING y 0.
Cambios, actuaciones y AuditLog se guardan atómicamente; AuditLog contiene
solo identificadores, estados y versión, sin copiar el contenido personal.

Validación local de la gestión: diez tests dirigidos aprobados, typecheck,
build y Prisma validate. En MongoDB temporal independiente se comprobaron
db:push, compatibilidad de registros antiguos, búsqueda/filtros/contadores,
concurrencia y rollback de estado/actuación ante fallo provocado en AuditLog.
La sincronización repetida conservó exactamente los tres permisos del rol.
En navegador se verificaron acceso anónimo denegado, cuenta operativa limitada,
actuaciones, cierre y revisión de escritorio/celular. No se usó Atlas ni VPS.
La prueba no sustituye la asignación real de cuentas y confirmación de guardia.

Sincronizar el esquema con `npm run db:push` solo en el entorno autorizado y
comprobar una solicitud de prueba sin afectar pagos.

## Privacidad: decisiones pendientes

La política pública describe cuentas, autenticación, contacto, domicilios,
pedidos, pagos, facturación, comunicaciones transaccionales, consultas y
arrepentimiento. El canal de derechos será `lauril.quimica66@gmail.com`.
Solo se observaron cookies necesarias en el código; no se incorporaron
herramientas de medición ni marketing. No hay eliminación automática de
solicitudes de arrepentimiento.

El titular y el asesor legal deben confirmar identidad y domicilio del
responsable, proveedores y ubicaciones reales de tratamiento, posibles
transferencias internacionales, conservación por categoría, eliminación y
procedimiento de acceso, rectificación, actualización y supresión. Verificar
si hay herramientas ajenas al repositorio. No iniciar marketing por defecto.

### Revisión técnica de privacidad — propuesta

El texto público identifica los usos comprobables. La conformidad legal, los
destinos y las condiciones efectivas de tratamiento se confirman antes de abrir.

| Flujo | Evidencia disponible | Dato pendiente |
| --- | --- | --- |
| Alojamiento y logs | VPS con Nginx, PM2 y journal de systemd. Los logs de aplicación omiten secretos y payloads personales completos. | Región efectiva del VPS, tratamiento de accesos/IP, quién consulta los logs y rotación/retención por origen. |
| Persistencia | MongoDB Atlas conserva los datos operativos de la aplicación. | Proveedor de nube, región del clúster, procesamiento de soporte y transferencias. |
| Correo y pagos | Resend para correo transaccional. Mercado Pago Checkout Pro procesa pagos. | Destinos, subencargados y tratamiento efectivo de cada cuenta. |
| Respaldos | MongoDB e imágenes se guardan cifrados en Google Drive mediante Rclone Crypt. La recuperación A1 se verificó en Windows local. | Región aplicable a la cuenta de Drive, acceso, conservación y descarte de las copias. |
| Cookies y medición | Cookies de sesión, carrito y pedidos históricos. La búsqueda dirigida no detectó integraciones habituales de medición en el código del candidato. | Confirmar inyecciones o herramientas externas al repositorio, si existen. |

Atención al cliente — Lauril recibe las solicitudes de derechos en el correo
público. Persona B registra la fecha de recepción y conserva la constancia,
verifica identidad de forma proporcionada y gestiona el pedido con el
responsable. Plazos desde recepción: acceso, 10 días corridos desde la
solicitud fehaciente. Rectificación, actualización o supresión, 5 días
hábiles. Registrar respuesta o escalar impedimentos antes del vencimiento.

El titular y su asesor deben confirmar el inventario de proveedores desde
sus consolas o contratos, incluidos destinos y garantías de transferencia.
Definir conservación y eliminación por categoría, incluidas solicitudes,
logs, pedidos y respaldos, y verificar la inscripción del responsable y
las bases que correspondan ante el Registro Nacional de Bases de Datos
Personales. La evidencia local acredita usos, sin acreditar jurisdicciones,
cláusulas, períodos concretos ni inscripción.

Fuentes oficiales: [Ley 25.326](https://www.argentina.gob.ar/normativa/nacional/ley-25326-64790/actualizacion),
[derechos](https://www.argentina.gob.ar/aaip/datospersonales/derechos),
[registro](https://www.argentina.gob.ar/aaip/datospersonales/tramites) y
[transferencias internacionales](https://www.argentina.gob.ar/transferencias-internacionales).

## Desarrollo independiente pendiente: efectivo al retirar

No implementarlo ni anunciarlo como disponible en B1. En ese futuro flujo,
los 2 días hábiles de preparación comenzarán desde la confirmación del pedido.
Se limitará a retiro presencial: pedido sin pago online, reserva segura, aviso
de pedido listo, tres días hábiles desde ese aviso, prórroga administrativa
registrada, cancelación manual supervisada, liberación de reserva, registro
manual del cobro y avisos por email/WhatsApp. Definir el cómputo de días y
feriados y la devolución por transferencia o efectivo sin pagos duplicados.

## Referencias para la revisión

- [Ley 24.240, artículo 34](https://www.argentina.gob.ar/normativa/nacional/ley-24240-638/actualizacion): revocación en compras a distancia y devolución a cargo del vendedor.
- [Ley 25.326](https://www.argentina.gob.ar/normativa/nacional/64790/actualizacion): tratamiento de datos y derechos del titular.
- [Disposición 954/2025](https://www.argentina.gob.ar/normativa/nacional/norma-417152/texto): enlace visible, solicitud sin registro y código dentro de 24 horas.
- [Disposición 3/2026](https://www.argentina.gob.ar/normativa/nacional/disposici%C3%B3n-3-2026-423007/texto): verificación de identidad razonable y limitada a seguridad.
- [ARCA, Formulario 960/D](https://arca.gob.ar/960/formulario-960/obligados.asp): logo y enlace oficial visibles en la página principal.

La tienda comercializa productos; este hito no incorpora baja de servicios.
