import type { PaymentAttempt } from "../domain/payment";
import type { PaymentRefund } from "../domain/payment-refund";
import { mercadoPagoExternalReference } from "../application/mercado-pago-reference";
import { paymentStatusLabel } from "./payment-presenter";
import { formatMoney } from "@/shared/domain/money";
import { formatArgentinaDateTime } from "@/shared/domain/date-time";

const refundLabels = {
  CREATED: "Reembolso solicitado", SUBMITTED: "Esperando confirmación", CONFIRMED: "Reembolso confirmado",
  FAILED: "Solicitud fallida", REQUIRES_REVIEW: "Reembolso en revisión",
} as const;

export function AdminPaymentHistory({ history, orderNumber }: {
  history: ReadonlyArray<{ attempt: PaymentAttempt; refunds: ReadonlyArray<PaymentRefund> }>;
  orderNumber: bigint;
}) {
  const latest = history.at(-1)?.attempt ?? null;
  return <section className="admin-panel form-section">
    <h2>Información de pagos</h2>
    <p>Estado del último intento: <strong>{paymentStatusLabel(latest)}</strong></p>
    {history.some(({ attempt, refunds }) => attempt.status === "REQUIRES_REVIEW"
      || refunds.some((refund) => refund.status === "REQUIRES_REVIEW"))
      ? <p role="alert">Este pago requiere revisión. Verificá el estado en Mercado Pago antes de despachar o solicitar otro reembolso.</p> : null}
    {history.length === 0 ? <p>No hay intentos de pago.</p> : <>
      <h3>Historial de intentos</h3>
      {history.map(({ attempt, refunds }) => <article key={attempt.id}>
        <h4>Intento #{attempt.attemptNumber} · {paymentStatusLabel(attempt)}</h4>
        <dl className="order-data-list">
          <div><dt>Proveedor</dt><dd>Mercado Pago</dd></div>
          <div><dt>Estado interno</dt><dd>{attempt.status}</dd></div>
          <div><dt>Importe original</dt><dd>{formatMoney(attempt.amountInCents)} {attempt.currency}</dd></div>
          <div><dt>Estado Mercado Pago</dt><dd>{attempt.providerStatus ?? "Sin informar"}</dd></div>
          <div><dt>Detalle Mercado Pago</dt><dd>{attempt.providerStatusDetail ?? "Sin informar"}</dd></div>
          <div><dt>Orden externa</dt><dd>{attempt.providerResourceId ?? "Sin asociar"}</dd></div>
          <div><dt>Referencia externa</dt><dd>{attempt.providerResourceId ? mercadoPagoExternalReference(orderNumber, attempt.attemptNumber) : "Sin asociar"}</dd></div>
          <div><dt>Creado</dt><dd>{formatArgentinaDateTime(attempt.createdAt)}</dd></div>
          <div><dt>Actualizado</dt><dd>{formatArgentinaDateTime(attempt.updatedAt)}</dd></div>
          <div><dt>Aprobado</dt><dd>{(attempt.approvedAt ? formatArgentinaDateTime(attempt.approvedAt) : null) ?? "Sin registrar"}</dd></div>
          <div><dt>Rechazado</dt><dd>{(attempt.rejectedAt ? formatArgentinaDateTime(attempt.rejectedAt) : null) ?? "Sin registrar"}</dd></div>
          <div><dt>Reembolsado confirmado</dt><dd>{formatMoney(attempt.refundedAmountInCents)} {attempt.currency}</dd></div>
          <div><dt>Saldo tras reembolsos confirmados</dt><dd>{formatMoney(attempt.amountInCents - attempt.refundedAmountInCents)} {attempt.currency}</dd></div>
        </dl>
        {refunds.map((refund) => <p key={refund.id}>Reembolso {refund.kind === "FULL" ? "total" : "parcial"}: {formatMoney(refund.amountInCents)} {attempt.currency} · {refundLabels[refund.status]} · Mercado Pago: {refund.providerStatus ?? "Sin informar"} · Referencia: {refund.providerRefundId ?? "Sin informar"} · Solicitado: {formatArgentinaDateTime(refund.createdAt)} · Enviado: {(refund.submittedAt ? formatArgentinaDateTime(refund.submittedAt) : null) ?? "Pendiente"} · Confirmado: {(refund.confirmedAt ? formatArgentinaDateTime(refund.confirmedAt) : null) ?? "Pendiente"}</p>)}
      </article>)}
    </>}
  </section>;
}
