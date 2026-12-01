import type { Metadata } from "next";
import { getPublicStoreSettings } from "@/modules/store-settings/infrastructure/store-settings-composition";

export const metadata: Metadata = { title: "Política de privacidad" };

export default async function PrivacyPage() {
  const settings = await getPublicStoreSettings();
  return <article className="legal-page section"><p className="eyebrow">Información legal</p><h1>Política de privacidad</h1>
    <section><h2>Responsable y contacto</h2><p>El vendedor de Lauril es responsable del tratamiento. Para consultas sobre tus datos, contactá a Atención al cliente — Lauril en <a href={`mailto:${settings.publicEmail}`}>{settings.publicEmail}</a>.</p>{settings.sellerName && settings.sellerFiscalAddress ? <p>{settings.sellerName}. Domicilio: {settings.sellerFiscalAddress}.</p> : null}</section>
    <section><h2>Datos y finalidades</h2><p>Al registrarte y comprar tratamos datos de cuenta, autenticación, contacto, pedidos y domicilios de entrega para gestionar la compra, el pago, la entrega, la facturación y las comunicaciones transaccionales. También tratamos consultas y reclamos. Las solicitudes de arrepentimiento guardan nombre, email de contacto, fecha y código; el número de pedido se guarda si lo proporcionás. No solicitamos datos de tarjetas en el sitio.</p></section>
    <section><h2>Pagos y proveedores</h2><p>Mercado Pago procesa el pago; la tienda conserva identificadores, estados y datos necesarios para pedidos y reembolsos. Alojamos la tienda en un servidor VPS, usamos MongoDB Atlas para guardar los datos de la aplicación y Resend para el correo transaccional. Conservamos copias de respaldo cifradas en Google Drive. No enviamos mensajes promocionales por defecto.</p></section>
    <section><h2>Cookies y medición</h2><p>Usamos cookies necesarias para sesiones, carrito y acceso a pedidos históricos de invitados. El código actual de la tienda no incorpora herramientas de medición o publicidad de terceros. Si se incorporan en el futuro, esta política deberá actualizarse antes de usarlas.</p></section>
    <section><h2>Seguridad y conservación</h2><p>Aplicamos controles de acceso y mantenemos registros operativos y de seguridad para diagnosticar errores, atender incidentes y dar seguimiento a pagos y solicitudes. Conservamos los datos durante el tiempo necesario para gestionar las compras, atender reclamos y cumplir las obligaciones legales aplicables. Las solicitudes de arrepentimiento se gestionan manualmente.</p></section>
    <section><h2>Tus derechos</h2><p>Podés solicitar acceso, rectificación, actualización o supresión de tus datos de acuerdo con la Ley 25.326. Escribí a <a href={`mailto:${settings.publicEmail}`}>{settings.publicEmail}</a>. Podemos verificar razonablemente tu identidad. El plazo para responder una solicitud de acceso es de 10 días corridos desde su recepción fehaciente. Para rectificación, actualización o supresión, el plazo es de 5 días hábiles desde la recepción de la solicitud. Podés acudir a la Agencia de Acceso a la Información Pública si la solicitud no se atiende en plazo o la respuesta es insuficiente.</p></section>
  </article>;
}
