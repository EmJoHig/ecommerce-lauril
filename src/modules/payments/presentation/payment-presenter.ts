import { canContinuePayment } from "../application/payment-checkout-policy";
import type { PaymentAttempt, PaymentAttemptStatus } from "../domain/payment";
import type { PaymentRefundStatus } from "../domain/payment-refund";

export function paymentRefundStatusMessage(status: PaymentRefundStatus | null): string | null {
  if (status === "CREATED" || status === "SUBMITTED") return "Reembolso solicitado. Esperamos la confirmación de Mercado Pago.";
  if (status === "REQUIRES_REVIEW") return "Estamos revisando el reembolso. Contactanos si necesitás ayuda.";
  return null;
}

const labels: Record<PaymentAttemptStatus, string> = {
  CREATED: "Pago iniciado", PENDING: "Pago pendiente", APPROVED: "Pago aprobado",
  REJECTED: "Pago rechazado", CANCELLED: "Pago cancelado", REQUIRES_REVIEW: "Pago en revisión",
  PARTIALLY_REFUNDED: "Pago reembolsado parcialmente", REFUNDED: "Pago reembolsado",
};

export function paymentStatusLabel(attempt: PaymentAttempt | null): string {
  if (!attempt) return "Pago no iniciado";
  if (attempt.status === "PENDING") {
    if (attempt.providerStatus === "action_required" && attempt.providerStatusDetail === "waiting_retry") return "Reintento pendiente";
    if (["pending_review_manual", "in_review"].includes(attempt.providerStatusDetail ?? "")) return "Pago en revisión";
  }
  return labels[attempt.status];
}

export function paymentStatusMessage(attempt: PaymentAttempt | null): string {
  if (attempt?.status === "PENDING" && attempt.providerStatus === "action_required"
    && attempt.providerStatusDetail === "waiting_retry") {
    return "El último cobro no pudo completarse. Mercado Pago mantiene el pago pendiente de reintento. Si continuás, usarás el mismo pago.";
  }
  if (attempt?.status === "PENDING" && canContinuePayment(attempt)) {
    return "Podés continuar pagando en Mercado Pago. Usarás el mismo pago.";
  }
  if (attempt?.status === "PENDING") return "El pago aún no está acreditado. Esperamos la confirmación de Mercado Pago.";
  if (attempt?.status === "REQUIRES_REVIEW") return "Estamos revisando el pago. No inicies otro pago; contactanos si necesitás ayuda.";
  if (attempt?.status === "REJECTED") return "Mercado Pago rechazó el pago. Podés volver a intentarlo si la reserva sigue vigente.";
  if (attempt?.status === "APPROVED") return "Mercado Pago confirmó la acreditación del pago.";
  if (attempt?.status === "REFUNDED") return "Mercado Pago confirmó el reembolso total. El plazo de acreditación depende del medio de pago.";
  if (attempt?.status === "PARTIALLY_REFUNDED") return "Mercado Pago confirmó un reembolso parcial. El resto del importe permanece cobrado.";
  return paymentStatusLabel(attempt);
}
