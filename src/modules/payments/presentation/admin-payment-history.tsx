import type { PaymentAttempt } from "../domain/payment";
import type { PaymentRefund } from "../domain/payment-refund";
import { mercadoPagoExternalReference } from "../application/mercado-pago-reference";
import { paymentStatusLabel } from "./payment-presenter";
import { formatMoney } from "@/shared/domain/money";

export function AdminPaymentHistory({ history, orderNumber }: {
  history: ReadonlyArray<{ attempt: PaymentAttempt; refunds: ReadonlyArray<PaymentRefund> }>;
  orderNumber: bigint;
}) {
  const latest = history.at(-1)?.attempt ?? null;
  return <section className="admin-panel form-section">
    <h2>Información de pagos</h2>
    <p>Estado del último intento: <strong>{paymentStatusLabel(latest)}</strong></p>
    {history.length === 0 ? <p>No hay intentos de pago.</p> : <>
      <h3>Historial de intentos</h3>
      {history.map(({ attempt, refunds }) => <article key={attempt.id}>
        <h4>Intento #{attempt.attemptNumber} · {paymentStatusLabel(attempt)}</h4>
        <dl className="order-data-list">
          <div><dt>Proveedor</dt><dd>Mercado Pago</dd></div>
          <div><dt>Estado interno</dt><dd>{attempt.status}</dd></div>
          <div><dt>Importe y moneda</dt><dd>{formatMoney(attempt.amountInCents)} {attempt.currency}</dd></div>
          <div><dt>Estado Mercado Pago</dt><dd>{attempt.providerStatus ?? "Sin informar"}</dd></div>
          <div><dt>Detalle Mercado Pago</dt><dd>{attempt.providerStatusDetail ?? "Sin informar"}</dd></div>
          <div><dt>Orden externa</dt><dd>{attempt.providerResourceId ?? "Sin asociar"}</dd></div>
          <div><dt>Referencia externa</dt><dd>{attempt.providerResourceId ? mercadoPagoExternalReference(orderNumber, attempt.attemptNumber) : "Sin asociar"}</dd></div>
          <div><dt>Creado</dt><dd>{attempt.createdAt.toLocaleString("es-AR")}</dd></div>
          <div><dt>Actualizado</dt><dd>{attempt.updatedAt.toLocaleString("es-AR")}</dd></div>
          <div><dt>Aprobado</dt><dd>{attempt.approvedAt?.toLocaleString("es-AR") ?? "Sin registrar"}</dd></div>
          <div><dt>Rechazado</dt><dd>{attempt.rejectedAt?.toLocaleString("es-AR") ?? "Sin registrar"}</dd></div>
          <div><dt>Reembolsado confirmado</dt><dd>{formatMoney(attempt.refundedAmountInCents)} {attempt.currency}</dd></div>
        </dl>
        {refunds.map((refund) => <p key={refund.id}>Reembolso {refund.kind === "FULL" ? "total" : "parcial"}: {formatMoney(refund.amountInCents)} {attempt.currency} · {refund.status} · Mercado Pago: {refund.providerStatus ?? "Sin informar"} · Referencia: {refund.providerRefundId ?? "Sin informar"} · Solicitado: {refund.createdAt.toLocaleString("es-AR")} · Enviado: {refund.submittedAt?.toLocaleString("es-AR") ?? "Pendiente"} · Confirmado: {refund.confirmedAt?.toLocaleString("es-AR") ?? "Pendiente"}</p>)}
      </article>)}
    </>}
  </section>;
}
