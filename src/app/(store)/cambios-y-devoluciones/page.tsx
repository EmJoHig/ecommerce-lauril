import type { Metadata } from "next";
import Link from "next/link";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Cambios y devoluciones" };

export default function ReturnsPage() {
  return (
    <article className="legal-page section">
      <h1>Cambios y devoluciones</h1>
      <PrintPageButton />
      <section>
        <h2>Arrepentimiento en compras a distancia</h2>
        <p>Podés revocar tu compra dentro de los 10 días corridos desde que se celebra el contrato o recibís el producto, lo que suceda último. Si el vencimiento cae en un día inhábil, pasa al primer día hábil siguiente. El plazo no extingue el derecho si no se informó debidamente.</p>
        <p>Usá el <Link href="/arrepentimiento">BOTÓN DE ARREPENTIMIENTO</Link>. Podés enviar la solicitud sin iniciar sesión, sin explicar el motivo y sin conocer el número de pedido. El sitio te entrega el código en el momento. También podés comunicar tu decisión por escrito u otro medio permitido por la ley.</p>
        <p>La revocación es gratuita. Poné el producto a disposición para que coordinemos la devolución a cargo del vendedor y la restitución de lo pagado, conforme a la normativa aplicable. Las excepciones se rigen por la normativa vigente.</p>
      </section>
      <section>
        <h2>Productos defectuosos, dañados o distintos de lo ofrecido</h2>
        <p>Contactá a <Link href="/informacion-comercial#atencion">Atención al Cliente</Link> para que podamos identificar la compra y gestionar tu reclamo. Si se incumple lo ofrecido, podés ejercer las opciones previstas por la Ley 24.240, entre ellas exigir el cumplimiento, aceptar un producto equivalente o resolver el contrato con devolución de lo pagado, según corresponda.</p>
        <p>Para bienes muebles no consumibles, la garantía legal es de seis meses desde la entrega para productos nuevos y tres meses para productos usados. Cubre defectos que afecten el funcionamiento o la correspondencia entre lo ofrecido y lo entregado. Cuando se necesite un traslado para hacer efectiva la garantía, sus gastos corresponden al responsable de la garantía.</p>
      </section>
      <section>
        <h2>Cambios y restitución del pago</h2>
        <p>Podés solicitar un cambio voluntario de fragancia dentro de los 15 días corridos desde la recepción, si el producto está sin usar y en sus condiciones originales. Coordiná con Atención al Cliente. Si hay una diferencia de precio o pedís un traslado para el cambio voluntario, se acuerda previamente. La gestión presencial del cambio no tiene cargo. Estas condiciones se aplican al cambio voluntario y dejan vigentes las garantías legales y el derecho de arrepentimiento.</p>
        <p>Si corresponde devolver un pago, el equipo verifica la operación, coordina la devolución y gestiona la restitución por el circuito del medio de pago. El código de arrepentimiento acredita la recepción de la solicitud.</p>
      </section>
    </article>
  );
}
