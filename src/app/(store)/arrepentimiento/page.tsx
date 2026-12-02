import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { WithdrawalForm } from "./form";

export const metadata: Metadata = { title: "Botón de arrepentimiento", robots: { index: true, follow: true } };

export default async function WithdrawalPage() {
  return <article className="legal-page section">
    <h1 className="withdrawal-heading">BOTÓN DE ARREPENTIMIENTO</h1>
    <p>Podés revocar una compra a distancia sin iniciar sesión ni explicar el motivo. El plazo es de 10 días corridos desde la celebración del contrato o la entrega, lo que ocurra último. Si vence en un día inhábil, se extiende al primer día hábil siguiente.</p>
    <p>Ingresá un email donde podamos contactarte. Si no conocés el número de pedido, podés dejarlo en blanco. Cuando registremos tu solicitud, verás el código en esta misma página. Atención al Cliente te contactará para verificar la compra y coordinar la devolución cuando corresponda.</p>
    <p>Consultá <Link href="/cambios-y-devoluciones">cambios y devoluciones</Link> y la <Link href="/politica-de-privacidad">política de privacidad</Link>.</p>
    <WithdrawalForm requestKey={randomUUID()} />
  </article>;
}
