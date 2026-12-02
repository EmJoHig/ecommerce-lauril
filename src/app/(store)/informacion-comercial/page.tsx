import type { Metadata } from "next";
import Link from "next/link";
import { getCommercialIdentity } from "@/modules/store-settings/infrastructure/commercial-identity";
import { getPublicStoreSettings } from "@/modules/store-settings/infrastructure/store-settings-composition";
import { ContactModal } from "../contact-modal";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Información comercial y atención al cliente" };

export default async function CommercialInformationPage() {
  const settings = await getPublicStoreSettings();
  const identity = getCommercialIdentity(settings);
  return (
    <article className="legal-page section">
      <h1>Información comercial</h1>
      <PrintPageButton />
      <section>
        <h2>Quiénes somos</h2>
        <p>{settings.storeName} es la marca de la tienda. El comercio y la distribución están a cargo de {identity.distributor}.</p>
        {identity.owner ? <p>Titular: {identity.owner}.</p> : null}
        {identity.cuit ? <p>CUIT: {identity.cuit}.</p> : null}
        {identity.commercialAddress ? <p>Domicilio comercial: {identity.commercialAddress}.</p> : null}
        {identity.legalAddress ? <p>Domicilio fiscal: {identity.legalAddress}.</p> : null}
      </section>
      <section id="atencion">
        <h2>Atención al cliente</h2>
        <p>El área de Atención al Cliente de {identity.distributor} recibe consultas, reclamos y solicitudes de garantía o devolución. Si tenés el número de pedido, incluilo para ayudarnos a encontrar tu compra.</p>
        <ul>
          {settings.publicEmail ? <li>Correo: <a href={`mailto:${settings.publicEmail}`}>{settings.publicEmail}</a></li> : null}
          {settings.phone ? <li>Teléfono: <a href={`tel:${settings.phone}`}>{settings.phone}</a></li> : null}
          {settings.whatsapp ? <li><a href={`https://wa.me/${settings.whatsapp.replace(/\D/g, "")}`}>WhatsApp</a></li> : null}
          <li className="legal-contact-form"><ContactModal /></li>
        </ul>
        <p>Horario de atención: {identity.supportHours}.</p>
        <p>Para revocar una compra a distancia, podés usar el <Link href="/arrepentimiento">BOTÓN DE ARREPENTIMIENTO</Link>.</p>
      </section>
    </article>
  );
}
