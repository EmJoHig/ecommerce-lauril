import type { Metadata } from "next";
import Link from "next/link";
import { PrintPageButton } from "../legal-information";

export const metadata: Metadata = { title: "Política de privacidad" };

export default function PrivacyPage() {
  return <article className="legal-page section">
    <h1>Política de privacidad de Lauril</h1><PrintPageButton />
    <section><h2>Datos personales suministrados por el usuario</h2>
      <p>Para gestionar las compras y brindar nuestros servicios, Lauril podrá solicitar determinados datos personales, como nombre y apellido, correo electrónico, teléfono y domicilio de entrega.</p>
      <p>Los campos obligatorios son necesarios para procesar los pedidos o solicitudes. La información proporcionada deberá ser verdadera y exacta.</p>
      <p>Los datos serán utilizados para gestionar compras, pagos, entregas, consultas y obligaciones legales, y podrán ser tratados por los proveedores tecnológicos necesarios para brindar estos servicios, incluyendo infraestructura ubicada en Brasil.</p>
      <p>Lauril adoptará medidas destinadas a proteger la información personal, conforme a lo dispuesto por la Ley 25.326 de Protección de Datos Personales.</p>
      <p>Los usuarios podrán solicitar el acceso, rectificación, actualización o supresión de sus datos personales, respetando las obligaciones legales de conservación de información.</p>
      <p>La información podrá ser comunicada a las autoridades competentes cuando exista una obligación legal.</p>
      <p>El envío de ofertas, novedades y promociones por correo electrónico estará sujeto a la autorización voluntaria del usuario, quien podrá solicitar su baja en cualquier momento.</p>
      <p>El responsable del tratamiento es el titular de Lauril, identificado en nuestros <Link href="/terminos-y-condiciones">Términos y condiciones</Link>.</p>
      <p>Para ejercer tus derechos, podés escribirnos a <a href="mailto:lauril.quimica66@gmail.com">lauril.quimica66@gmail.com</a>. El acceso a los datos es gratuito cada seis meses, salvo que exista un interés legítimo para solicitarlo antes.</p>
      <p>La Agencia de Acceso a la Información Pública (AAIP) es la autoridad competente para atender denuncias relacionadas con la protección de datos personales.</p>
    </section>
    <section><h2>Información técnica y cookies</h2><p>El sitio web utiliza cookies necesarias para su funcionamiento, la gestión del carrito de compras y la seguridad de las operaciones.</p></section>
  </article>;
}
