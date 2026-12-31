import type { Metadata } from "next";
import Link from "next/link";
import { consumerComplaintUrl } from "@/modules/store-settings/infrastructure/commercial-identity";
import { purchaseTermsVersion } from "@/modules/orders/domain/purchase-terms";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Términos y condiciones" };

export default function TermsPage() {
  return <article className="legal-page section">
    <h1>Términos y condiciones</h1><PrintPageButton /><p>Versión {purchaseTermsVersion}</p>
    <section><h2>Condiciones de uso</h2>
      <h3>Aceptación de las condiciones</h3>
      <p>El presente sitio web, tecnoclean.shop, corresponde a la tienda online de Lauril, cuyo titular es Emanuel Higuera, CUIT 20-39099409-6, con domicilio comercial en calle 66 N.º 2681, Los Hornos, La Plata, Buenos Aires, Argentina.</p>
      <p>El uso del sitio y las compras realizadas a través de él se rigen por las presentes condiciones y la legislación argentina vigente.</p>
      <h3>Propiedad intelectual</h3><p>Las marcas, imágenes, fotografías, diseños y contenidos del sitio se encuentran protegidos por la normativa de propiedad intelectual aplicable. Su utilización comercial requiere la autorización de sus respectivos titulares.</p>
      <h3>Uso del sitio web</h3><p>Los usuarios deberán utilizar el sitio de manera responsable y proporcionar información verdadera, completa y actualizada al realizar sus compras.</p>
      <p>Los datos personales serán tratados conforme a nuestra <Link href="/politica-de-privacidad">Política de privacidad</Link>.</p>
    </section>
    <section><h2>Condiciones de compra</h2>
      <h3>Pedidos</h3><p>Los productos ofrecidos están sujetos a disponibilidad de stock.</p><p>Antes de confirmar el pedido, el cliente podrá revisar los productos seleccionados, sus cantidades, precios, medios de pago y modalidad de entrega.</p><p>Una vez realizada la compra, se informará al cliente la confirmación de su pedido.</p>
      <h3>Precios y medios de pago</h3><p>Los precios se expresan en pesos argentinos e incluyen los impuestos correspondientes.</p><p>Los medios de pago habilitados y los gastos de envío se informarán durante el proceso de compra, antes de su confirmación.</p><p>Las modificaciones de precios y promociones no afectarán las compras previamente confirmadas.</p>
      <h3>Envíos y entregas</h3><p>Realizamos envíos a domicilio en las zonas habilitadas de La Plata y Berisso.</p><p>Los costos y las condiciones de entrega se informarán al finalizar la compra.</p><p>Los pedidos se preparan habitualmente en hasta dos días hábiles y, excepcionalmente, en hasta cinco días hábiles desde su confirmación y acreditación del pago, cuando corresponda.</p>
      <h3>Retiro de pedidos</h3><p>Los pedidos podrán retirarse sin costo adicional en:</p><ul><li>Lauril: calle 66 N.º 2681, Los Hornos.</li><li>Tecnoclean: calle 68 N.º 1261, La Plata.</li></ul>
      <h3>Verificación de los productos</h3><p>Recomendamos revisar el estado de los productos al recibir el pedido. Si detectás daños, faltantes o diferencias respecto de tu compra, comunicate con nuestro centro de atención al cliente.</p>
      <h3>Cambios y devoluciones</h3><p>Los cambios y devoluciones se gestionarán de acuerdo con nuestra política de <Link href="/cambios-y-devoluciones">Cambios y devoluciones</Link>, respetando los derechos reconocidos por la legislación vigente.</p>
      <h3>Atención al cliente y defensa del consumidor</h3><ul><li>Correo electrónico: <a href="mailto:lauril.quimica66@gmail.com">lauril.quimica66@gmail.com</a>.</li><li>WhatsApp: 221 690-1425.</li><li>Horario: lunes a sábado, de 9 a 19 h.</li></ul><p>También podrás consultar tus derechos o realizar un reclamo a través de <a href={consumerComplaintUrl}>Defensa del Consumidor</a>.</p>
      <h3>Legislación aplicable</h3><p>Las presentes condiciones se rigen por la legislación de la República Argentina, sin limitar los derechos reconocidos a los consumidores.</p>
    </section>
  </article>;
}
