import type { Metadata } from "next";
import Link from "next/link";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Cambios y devoluciones" };

export default function ReturnsPage() {
  return <article className="legal-page section">
    <h1>Cambios y devoluciones de Lauril</h1><PrintPageButton />
    <section><h2>Política de devoluciones</h2><p>Podés cancelar una compra realizada en nuestra tienda online dentro de los 10 días corridos desde la compra o la recepción del pedido, lo que ocurra después, mediante nuestro <Link href="/arrepentimiento">Botón de Arrepentimiento</Link>.</p><p>Lauril asumirá los gastos de devolución y realizará el reintegro correspondiente.</p></section>
    <section><h2>Gestión de cambios</h2><p>Podés solicitar un cambio voluntario de fragancia dentro de los 30 días corridos posteriores a la recepción del producto.</p><p>Para realizar este tipo de cambio, el producto deberá estar cerrado y conservarse en sus condiciones originales.</p><p>Lauril se hará cargo de los gastos de traslado.</p><p>Si recibiste un producto defectuoso, dañado, con pérdidas o diferente al solicitado, comunicate con nosotros para gestionar una solución sin costo adicional.</p><p>Estas condiciones no limitan los derechos que reconoce la legislación de defensa del consumidor.</p></section>
    <section><h2>Reembolsos</h2><p>Los reembolsos se realizarán preferentemente mediante el mismo medio de pago utilizado para la compra, respetando los derechos del consumidor.</p></section>
    <section><h2>Centro de atención al cliente Lauril</h2><ul><li>Correo electrónico: <a href="mailto:lauril.quimica66@gmail.com">lauril.quimica66@gmail.com</a>.</li><li>WhatsApp: 221 690-1425.</li><li>Horario: lunes a sábado, de 9 a 19 h.</li></ul></section>
  </article>;
}
