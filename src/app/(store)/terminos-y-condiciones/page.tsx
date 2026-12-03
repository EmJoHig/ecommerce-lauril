import type { Metadata } from "next";
import Link from "next/link";
import { getPublicStoreSettings } from "@/modules/store-settings/infrastructure/store-settings-composition";
import { purchaseTermsVersion } from "@/modules/orders/domain/purchase-terms";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Términos y condiciones" };

export default async function TermsPage() {
  const settings = await getPublicStoreSettings();
  return (
    <article className="legal-page section">
      <h1>Términos y condiciones</h1>
      <PrintPageButton />
      <p>Versión {purchaseTermsVersion}</p>
      <section>
        <h2>Comercio y productos</h2>
        <p>Estas condiciones se aplican a las compras de productos {settings.storeName} en esta tienda. Podés consultar la identificación del vendedor y sus canales en <Link href="/informacion-comercial">información comercial</Link>.</p>
        <p>En el catálogo podés consultar las características, presentaciones, variantes y disponibilidad de cada producto. Elegí la variante y cantidad antes de agregarla al carrito. El servidor comprueba la disponibilidad al confirmar el pedido. Usá los productos conforme a las indicaciones y precauciones de su etiqueta.</p>
      </section>
      <section>
        <h2>Precios y pago</h2>
        <p>Los precios se muestran en pesos argentinos. Antes de confirmar podés ver el precio unitario de cada artículo, el subtotal, el costo de la modalidad de entrega y el total del pedido.</p>
        <p>Cuando el pago en línea está habilitado para el pedido, se realiza en Mercado Pago Checkout Pro. Allí podés ver los medios y condiciones disponibles antes de pagar. El estado del pedido distingue la recepción del pedido de la acreditación del pago.</p>
      </section>
      <section>
        <h2>Confirmación y entrega</h2>
        <p>Antes de confirmar, podés revisar el carrito, los datos de tu cuenta y el método de entrega, y corregir los datos que correspondan. Al confirmar, el sitio muestra una constancia electrónica con el número de pedido, los productos, la modalidad de entrega, los importes y el estado. Podés volver a consultarla en Mis pedidos y guardar una copia.</p>
        <p>Si el pedido queda pendiente de pago, la constancia indica hasta cuándo se mantiene la reserva. Consultá las modalidades y condiciones en <Link href="/envios-y-entregas">envíos y entregas</Link>.</p>
      </section>
      <section>
        <h2>Arrepentimiento, garantías y reclamos</h2>
        <p><strong>Podés revocar una compra a distancia dentro de los 10 días corridos desde la celebración del contrato o la entrega del producto, lo que ocurra último.</strong> Si el vencimiento cae en un día inhábil, el plazo se extiende hasta el primer día hábil siguiente. Usá el <Link href="/arrepentimiento">BOTÓN DE ARREPENTIMIENTO</Link>. El ejercicio de este derecho es gratuito.</p>
        <p>Consultá <Link href="/cambios-y-devoluciones">cambios y devoluciones</Link> para conocer las garantías legales y cómo gestionar un problema con tu compra. Podés contactar a <Link href="/informacion-comercial#atencion">Atención al Cliente</Link> o acudir a la autoridad de defensa del consumidor competente. Se aplican los derechos reconocidos por la Ley 24.240 y el Código Civil y Comercial de la Nación.</p>
      </section>
      <section>
        <h2>Datos personales</h2>
        <p>La <Link href="/politica-de-privacidad">política de privacidad</Link> explica cómo usamos tus datos para gestionar la compra y cómo ejercer tus derechos.</p>
      </section>
    </article>
  );
}
