import type { Metadata } from "next";
import Link from "next/link";
import { getPublicShippingMethods } from "@/modules/shipping/infrastructure/shipping-composition";
import { getPublicStoreSettings } from "@/modules/store-settings/infrastructure/store-settings-composition";
import { formatMoney } from "@/shared/domain/money";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Envíos y entregas" };

export default async function ShippingInformationPage() {
  const [settings, methods] = await Promise.all([getPublicStoreSettings(), getPublicShippingMethods()]);
  const pickupAvailable = methods.some((method) => method.type === "PICKUP");
  return (
    <article className="legal-page section">
      <h1>Envíos y entregas</h1>
      <PrintPageButton />
      <section>
        <h2>Modalidades, cobertura y costos</h2>
        <p>La entrega a domicilio está limitada a La Plata y Berisso, provincia de Buenos Aires, según la cobertura de las modalidades habilitadas. El checkout muestra las opciones disponibles para tu carrito, su costo y el total antes de confirmar. Si elegís envío a domicilio, revisá que la localidad y la dirección correspondan a la opción seleccionada.</p>
        {methods.length ? <ul>{methods.map((method) => (
          <li key={method.id}>
            <strong>{method.name}</strong> · {method.type === "TO_COORDINATE" && method.costInCents === 0n ? "Importe a coordinar" : `Tarifa base ${formatMoney(method.costInCents)}`}
            {method.minimumSubtotalInCents !== null ? <> · Compra mínima {formatMoney(method.minimumSubtotalInCents)}</> : null}
            {method.freeShippingFromInCents !== null ? <> · Sin cargo desde {formatMoney(method.freeShippingFromInCents)}</> : null}
            {method.description ? <p>{method.description}</p> : null}
          </li>
        ))}</ul> : <p>Por el momento no hay modalidades de entrega habilitadas.</p>}
      </section>
      <section>
        <h2>Preparación y coordinación</h2>
        <p>Con Mercado Pago, la preparación lleva habitualmente hasta dos días hábiles desde la acreditación y, excepcionalmente, hasta cinco días hábiles. Una vez listo el pedido, la entrega a domicilio o la disponibilidad para el retiro puede llevar hasta un día hábil adicional. Para coordinar una entrega o avisar de una demora, contactá a <Link href="/informacion-comercial#atencion">Atención al Cliente</Link>.</p>
        {pickupAvailable && settings.businessAddress ? <p>Punto de retiro: {settings.businessAddress}. Coordiná el retiro antes de acercarte.</p> : null}
      </section>
    </article>
  );
}
