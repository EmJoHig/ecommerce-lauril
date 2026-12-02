import type { Metadata } from "next";
import Link from "next/link";
import { getCommercialIdentity } from "@/modules/store-settings/infrastructure/commercial-identity";
import { getPublicStoreSettings } from "@/modules/store-settings/infrastructure/store-settings-composition";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Política de privacidad" };

export default async function PrivacyPage() {
  const settings = await getPublicStoreSettings();
  const identity = getCommercialIdentity(settings);
  return (
    <article className="legal-page section">
      <h1>Política de privacidad</h1>
      <PrintPageButton />
      <section>
        <h2>Responsable y contacto</h2>
        <p>{identity.owner ?? `El titular del comercio ${identity.distributor}`} es responsable del tratamiento de los datos de la tienda {settings.storeName}. Podés contactarlo a través de <Link href="/informacion-comercial#atencion">Atención al Cliente</Link>.</p>
        {identity.legalAddress || identity.commercialAddress ? <p>Domicilio: {identity.legalAddress ?? identity.commercialAddress}.</p> : null}
      </section>
      <section>
        <h2>Datos que usamos y para qué</h2>
        <ul>
          <li>Datos de cuenta, autenticación y contacto para identificarte, proteger el acceso y gestionar tu cuenta.</li>
          <li>Datos de entrega, compra y pago para procesar el pedido, coordinar su entrega, gestionar reclamos, preparar comprobantes y cumplir las obligaciones aplicables.</li>
          <li>Datos de las consultas y los reclamos para responderlos. Para el arrepentimiento pedimos nombre, email de contacto y, si lo conocés, número de pedido. Conservamos también el código, la fecha y el seguimiento.</li>
          <li>Datos técnicos, como la dirección IP y registros de seguridad, para proteger la tienda, limitar abusos y atender incidentes.</li>
        </ul>
        <p>Los campos obligatorios permiten gestionar la operación o responder el trámite. Los campos identificados como opcionales podés dejarlos en blanco. Te pedimos que evites incluir contraseñas, datos de tarjetas o información sensible en los formularios de atención.</p>
      </section>
      <section>
        <h2>Proveedores y destinatarios</h2>
        <p>La tienda se aloja en un servidor VPS y utiliza MongoDB Atlas para almacenar datos, Resend para enviar correos y Google Drive para conservar copias de respaldo cifradas. Si elegís pagar en línea, Mercado Pago procesa el pago en su plataforma y nos informa sus identificadores y estados. El ingreso de los datos de tarjeta se realiza en la plataforma de pago. Podemos comunicar los datos necesarios a autoridades cuando exista una obligación legal.</p>
      </section>
      <section>
        <h2>Cookies</h2>
        <p>Usamos cookies para mantener la sesión y el carrito, y para autorizar el acceso a pedidos históricos de invitados. Desde el navegador podés eliminar o bloquear cookies. Algunas funciones, como iniciar sesión o conservar el carrito, dependen de ellas.</p>
      </section>
      <section>
        <h2>Conservación y seguridad</h2>
        <p>Conservamos la información durante el tiempo necesario para prestar el servicio, mantener la trazabilidad de pedidos, atender reclamos y cumplir obligaciones legales. Aplicamos controles de acceso y mantenemos respaldos. Cuando los datos dejan de ser necesarios para esas finalidades, corresponde suprimirlos o disociarlos según la normativa aplicable.</p>
      </section>
      <section>
        <h2>Acceso, rectificación, actualización y supresión</h2>
        <p>Podés ejercer estos derechos mediante <Link href="/informacion-comercial#atencion">Atención al Cliente</Link>. Podemos verificar razonablemente tu identidad. La Ley 25.326 establece 10 días corridos para responder un pedido de acceso recibido fehacientemente y 5 días hábiles para rectificación, actualización o supresión. El acceso es gratuito al menos cada seis meses, o antes si acreditás interés legítimo. La supresión está sujeta a las obligaciones legales de conservación y a los derechos de terceros.</p>
        <p>La Agencia de Acceso a la Información Pública es el organismo de control y recibe denuncias y reclamos sobre protección de datos personales. <a href="https://www.argentina.gob.ar/aaip/datospersonales/derechos">Derechos sobre tus datos personales</a>.</p>
      </section>
    </article>
  );
}
