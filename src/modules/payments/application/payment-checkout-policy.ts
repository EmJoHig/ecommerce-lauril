import type { PaymentAttempt } from "../domain/payment";

export function canContinuePayment(attempt: PaymentAttempt): boolean {
  if (!["CREATED", "PENDING"].includes(attempt.status)) return false;
  if (!attempt.providerResourceId) return !attempt.checkoutUrl && !attempt.providerStatus;
  if (!attempt.checkoutUrl) return false;
  return (attempt.providerStatus === "created" && attempt.providerStatusDetail === "created")
    || (attempt.providerStatus === "action_required"
      && ["waiting_payment", "waiting_retry", "pending_challenge"].includes(attempt.providerStatusDetail ?? ""));
}

export function canStartPayment(attempt: PaymentAttempt | null): boolean {
  return !attempt || ["REJECTED", "CANCELLED"].includes(attempt.status) || canContinuePayment(attempt);
}
