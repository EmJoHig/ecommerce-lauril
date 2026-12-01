import { ConflictError, ValidationError } from "@/shared/domain/errors";
import { convertReservationToSale } from "@/modules/inventory/domain/inventory";
import { assertOrderTransition } from "@/modules/orders/domain/order";
import type { PaymentAttempt } from "../domain/payment";
import { createPaymentRefund, type PaymentRefund } from "../domain/payment-refund";
import type { ExternalPaymentState, PaymentGateway } from "./payment-gateway";
import type { PaymentConfirmationOrder, PaymentConfirmationTransaction, PaymentConfirmationUnitOfWork } from "./payment-confirmation-unit-of-work";
import { mercadoPagoExternalReference } from "./mercado-pago-reference";

export type PaymentWebhookOutcome = Readonly<{
  kind: "approved" | "pending" | "rejected" | "cancelled" | "partially_refunded" | "refunded" | "requires_review" | "ignored" | "duplicate";
  reasonCode?: string;
  orderNumber?: bigint;
}>;

export class FinalizeMercadoPagoPayment {
  constructor(
    private readonly gateway: PaymentGateway,
    private readonly unitOfWork: PaymentConfirmationUnitOfWork,
  ) {}

  async execute(attemptId: string, external: ExternalPaymentState, now: Date,
    eventId: string | null = null, expectedUpdatedAt?: Date,
    reconciliation?: Readonly<{ refundFollowup: boolean }>): Promise<PaymentWebhookOutcome> {
    const result = await this.unitOfWork.run((transaction) =>
      finalizeAuthoritativeState(transaction, eventId, attemptId, external, now, expectedUpdatedAt, reconciliation));
    if (!("lateRefund" in result)) return result;
    if (reconciliation) return { kind: "requires_review", reasonCode: "late_payment_refund_submission_required", orderNumber: result.orderNumber };
    return this.submitLateRefund(eventId, attemptId, result.lateRefund, result.orderNumber, now);
  }

  private async submitLateRefund(
    eventId: string | null,
    attemptId: string,
    refund: PaymentRefund,
    orderNumber: bigint,
    now: Date,
  ): Promise<PaymentWebhookOutcome> {
    if (refund.status === "SUBMITTED" || refund.status === "REQUIRES_REVIEW") {
      await this.unitOfWork.run(async (transaction) => {
        await finishEvent(transaction, eventId, attemptId, now);
      });
      return { kind: "requires_review", reasonCode: refund.status === "SUBMITTED"
        ? "late_payment_refund_submitted" : "late_payment_refund_requires_review", orderNumber };
    }
    try {
      const external = await this.gateway.refundOrder({
        providerResourceId: refund.providerResourceId,
        idempotencyKey: refund.idempotencyKey,
        kind: "FULL",
        amountInCents: refund.amountInCents,
        paymentTransactionId: null,
      });
      await this.unitOfWork.run(async (transaction) => {
        await transaction.updateRefund({
          id: refund.id,
          status: "SUBMITTED",
          providerRefundId: external.providerRefundId,
          providerStatus: external.providerStatus,
          failureCode: null,
          submittedAt: now,
        });
        if (!(await finishEvent(transaction, eventId, attemptId, now))) {
          throw new ConflictError("El evento cambió durante el auto-reembolso.");
        }
      });
      return { kind: "requires_review", reasonCode: "late_payment_refund_submitted", orderNumber };
    } catch (error) {
      if (isTransientLateRefundError(error)) throw error;
      const failureCode = sanitizedFailureCode(error);
      await this.unitOfWork.run(async (transaction) => {
        await transaction.updateRefund({ id: refund.id, status: "REQUIRES_REVIEW", failureCode });
        const current = await transaction.findAttempt(attemptId);
        if (current && current.status !== "REFUNDED") await transaction.updateAttempt({
          id: current.id,
          status: "REQUIRES_REVIEW",
          providerStatus: current.providerStatus ?? "processed",
          providerStatusDetail: current.providerStatusDetail,
          approvedAt: current.approvedAt,
          rejectedAt: current.rejectedAt,
          refundedAmountInCents: current.refundedAmountInCents,
        });
        if (!(await finishEvent(transaction, eventId, attemptId, now))) {
          throw new ConflictError("El evento cambió durante el auto-reembolso.");
        }
      });
      console.warn(JSON.stringify({ event: "payment.refund_requires_review", paymentAttemptId: attemptId, failureCode }));
      return { kind: "requires_review", reasonCode: "late_payment_refund_requires_review", orderNumber };
    }
  }
}

// Reconciliation has no notification to persist or deduplicate.
async function finishEvent(transaction: PaymentConfirmationTransaction, eventId: string | null,
  attemptId: string, now: Date): Promise<boolean> {
  return eventId === null || transaction.finishEvent(eventId, attemptId, now);
}

async function finalizeAuthoritativeState(
  transaction: PaymentConfirmationTransaction,
  eventId: string | null,
  attemptId: string,
  external: ExternalPaymentState,
  now: Date,
  expectedUpdatedAt?: Date,
  reconciliation?: Readonly<{ refundFollowup: boolean }>,
): Promise<PaymentWebhookOutcome | Readonly<{ lateRefund: PaymentRefund; orderNumber: bigint }>> {
  if (eventId !== null) {
    const event = await transaction.findEvent(eventId);
    if (!event) throw new ConflictError("No se encontró el evento de pago persistido.");
    if (["PROCESSED", "IGNORED"].includes(event.processingStatus)) return { kind: "duplicate" };
  }

  const attempt = await transaction.findAttempt(attemptId);
  if (!attempt) throw new ConflictError("No se encontró el intento de pago asociado.");
  // Recheck eligibility inside every transaction retry, after the provider GET.
  // A webhook or another reconciliation may have committed a newer state.
  const followupRefund = reconciliation?.refundFollowup ? await transaction.findActiveRefund(attempt.id) : null;
  if (expectedUpdatedAt && ((reconciliation?.refundFollowup ? !followupRefund : !["CREATED", "PENDING"].includes(attempt.status))
    || attempt.updatedAt.getTime() !== expectedUpdatedAt.getTime())) {
    return { kind: "ignored", reasonCode: "candidate_changed" };
  }
  const order = await transaction.findOrder(attempt.orderId);
  if (!order) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "order_not_found" };
  }

  const integrityReason = paymentIntegrityFailure(attempt, order, external);
  const state = classifyProviderState(external);
  const approved = state === "approved";
  if (integrityReason || (approved && external.totalPaidAmountInCents !== order.totalInCents)) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: integrityReason ?? "paid_amount_mismatch", orderNumber: order.number };
  }

  // A GET started before another confirmation can finish afterwards. Never
  // decrease an already confirmed cumulative refund or create another late refund.
  if (attempt.refundedAmountInCents > 0n && external.refundedAmountInCents !== null
    && external.refundedAmountInCents < attempt.refundedAmountInCents) {
    if (!(await finishEvent(transaction, eventId, attempt.id, now))) throw new ConflictError("El evento cambió.");
    return { kind: "ignored", reasonCode: "stale_refund_snapshot", orderNumber: order.number };
  }

  if ((state === "partially_refunded" || state === "refunded") && external.refundedAmountInCents === null) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "refund_amount_unavailable", orderNumber: order.number };
  }
  if (external.refundedAmountInCents !== null && external.refundedAmountInCents > attempt.amountInCents) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "refund_amount_exceeds_payment", orderNumber: order.number };
  }
  if (external.refundedAmountInCents !== null && external.refundedAmountInCents < 0n) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "negative_refund_amount", orderNumber: order.number };
  }
  if (state === "refunded" && external.refundedAmountInCents !== attempt.amountInCents) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "incomplete_total_refund_amount", orderNumber: order.number };
  }
  if ((external.refundedAmountInCents ?? 0n) > 0n && state !== "partially_refunded" && state !== "refunded") {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "inconsistent_refund_state", orderNumber: order.number };
  }

  if (state === "partially_refunded" || state === "refunded") {
    return confirmRefund(transaction, eventId, attempt, order, external, state, now);
  }

  if (reconciliation?.refundFollowup) {
    const overdue = followupRefund && now.getTime() - followupRefund.createdAt.getTime() >= 24 * 60 * 60_000;
    if (overdue && followupRefund && followupRefund.status !== "REQUIRES_REVIEW") {
      await transaction.updateRefund({ id: followupRefund.id, status: "REQUIRES_REVIEW", failureCode: "refund_confirmation_overdue" });
    }
    return { kind: "requires_review", reasonCode: overdue ? "refund_confirmation_overdue" : "refund_confirmation_pending", orderNumber: order.number };
  }

  // Refunds are monotonic even when an old response omits the cumulative amount.
  if (attempt.refundedAmountInCents > 0n) {
    await finishEvent(transaction, eventId, attempt.id, now);
    return { kind: "ignored", reasonCode: "stale_refund_snapshot", orderNumber: order.number };
  }

  if (order.status === "PAID" || attempt.status === "APPROVED") {
    if (order.status === "PAID" && attempt.status === "APPROVED" && approved) {
      await transaction.updateAttempt({
        id: attempt.id,
        status: "APPROVED",
        providerStatus: external.providerStatus,
        providerStatusDetail: external.providerStatusDetail,
        approvedAt: attempt.approvedAt ?? now,
        rejectedAt: null,
        refundedAmountInCents: external.refundedAmountInCents ?? attempt.refundedAmountInCents,
      });
      if (!(await finishEvent(transaction, eventId, attempt.id, now))) {
        throw new ConflictError("El evento cambió durante el procesamiento.");
      }
      return { kind: "duplicate", orderNumber: order.number };
    }
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "local_payment_state_mismatch", orderNumber: order.number };
  }

  if (!approved) {
    const mappedStatus = state === "pending" ? "PENDING"
      : state === "rejected" ? "REJECTED"
      : state === "cancelled" ? "CANCELLED"
      : "REQUIRES_REVIEW";
    await transaction.updateAttempt({
      id: attempt.id,
      status: mappedStatus,
      providerStatus: external.providerStatus,
      providerStatusDetail: external.providerStatusDetail,
      approvedAt: attempt.approvedAt,
      rejectedAt: state === "rejected" ? now : attempt.rejectedAt,
      refundedAmountInCents: external.refundedAmountInCents ?? attempt.refundedAmountInCents,
    });
    if (!(await finishEvent(transaction, eventId, attempt.id, now))) {
      throw new ConflictError("El evento cambió durante el procesamiento.");
    }
    return {
      kind: state === "pending" ? "pending"
        : state === "rejected" ? "rejected"
        : state === "cancelled" ? "cancelled"
        : "requires_review",
      ...(state === "unknown" ? { reasonCode: "provider_state_requires_review" } : {}),
      orderNumber: order.number,
    };
  }

  if (attempt.status === "REQUIRES_REVIEW") {
    const unresolved = await transaction.findActiveRefund(attempt.id);
    if (unresolved) return { lateRefund: unresolved, orderNumber: order.number };
  }

  // Reconciliation may observe money, but must never create a financial request/key.
  // Persist review before leaving the automatic selector; administration and the
  // daily incident procedure retain responsibility even without a refund row.
  if (reconciliation && (order.status !== "PENDING_PAYMENT" || order.reservationReleasedAt || !reservationSales(order))) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "late_payment_requires_review", orderNumber: order.number };
  }

  if (order.status !== "PENDING_PAYMENT" || order.reservationReleasedAt) {
    const refund = await acquireLateRefund(transaction, attempt, now);
    await transaction.updateAttempt({
      id: attempt.id,
      status: "REQUIRES_REVIEW",
      providerStatus: external.providerStatus,
      providerStatusDetail: external.providerStatusDetail,
      approvedAt: attempt.approvedAt,
      rejectedAt: null,
      refundedAmountInCents: attempt.refundedAmountInCents,
    });
    return { lateRefund: refund, orderNumber: order.number };
  }

  const sales = reservationSales(order);
  if (!sales) {
    const refund = await acquireLateRefund(transaction, attempt, now);
    await transaction.updateAttempt({
      id: attempt.id,
      status: "REQUIRES_REVIEW",
      providerStatus: external.providerStatus,
      providerStatusDetail: external.providerStatusDetail,
      approvedAt: attempt.approvedAt,
      rejectedAt: null,
      refundedAmountInCents: attempt.refundedAmountInCents,
    });
    return { lateRefund: refund, orderNumber: order.number };
  }

  assertOrderTransition({ from: "PENDING_PAYMENT", to: "PAID", source: "PAYMENT" });
  for (const sale of sales) {
    if (!(await transaction.convertInventory({
      id: sale.inventoryId,
      expectedVersion: sale.version,
      stockOnHand: sale.stockAfter,
      stockReserved: sale.stockReservedAfter,
    }))) {
      throw new ConflictError("El inventario cambió durante la confirmación del pago.");
    }
    await transaction.createSaleMovement({
      inventoryId: sale.inventoryId,
      quantity: -sale.quantity,
      stockBefore: sale.stockBefore,
      stockAfter: sale.stockAfter,
      orderId: order.id,
      createdAt: now,
    });
  }
  if (!(await transaction.markOrderPaid(order.id, now))) {
    throw new ConflictError("El pedido cambió durante la confirmación del pago.");
  }
  await transaction.createPaidHistory(order.id, now);
  await transaction.updateAttempt({
    id: attempt.id,
    status: "APPROVED",
    providerStatus: external.providerStatus,
    providerStatusDetail: external.providerStatusDetail,
    approvedAt: now,
    rejectedAt: null,
    refundedAmountInCents: external.refundedAmountInCents ?? 0n,
  });
  if (!(await finishEvent(transaction, eventId, attempt.id, now))) {
    throw new ConflictError("El evento cambió durante el procesamiento.");
  }
  return { kind: "approved", orderNumber: order.number };
}

async function confirmRefund(
  transaction: PaymentConfirmationTransaction,
  eventId: string | null,
  attempt: PaymentAttempt,
  order: PaymentConfirmationOrder,
  external: ExternalPaymentState,
  state: "partially_refunded" | "refunded",
  now: Date,
): Promise<PaymentWebhookOutcome> {
  const refunded = state === "refunded" ? attempt.amountInCents : external.refundedAmountInCents!;
  if (state === "partially_refunded" && (refunded <= 0n || refunded >= attempt.amountInCents)) {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "invalid_partial_refund_amount", orderNumber: order.number };
  }
  const lateSale = order.status === "CANCELLED";
  const unfulfilledRefund = order.status === "PENDING_PAYMENT" && attempt.status === "REQUIRES_REVIEW";
  if (!lateSale && !unfulfilledRefund) {
    const expected = order.status === "PAID"
      || order.status === "PARTIALLY_REFUNDED"
      || (state === "refunded" && order.status === "REFUNDED");
    if (!expected) {
      await finishReview(transaction, eventId, attempt, external, now);
      return { kind: "requires_review", reasonCode: "local_refund_state_mismatch", orderNumber: order.number };
    }
    const target = state === "partially_refunded" ? "PARTIALLY_REFUNDED" : "REFUNDED";
    if (order.status !== target && order.status !== "REFUNDED") {
      assertOrderTransition({ from: order.status, to: target, source: "PAYMENT" });
      if (!(await transaction.transitionOrderRefund({
        orderId: order.id,
        fromStatus: order.status as "PAID" | "PARTIALLY_REFUNDED",
        toStatus: target,
        changedAt: now,
        reason: state === "partially_refunded"
          ? "Pago reembolsado parcialmente por Mercado Pago."
          : "Pago reembolsado totalmente por Mercado Pago.",
      }))) throw new ConflictError("El pedido cambió durante la confirmación del reembolso.");
    }
  } else if (state !== "refunded") {
    await finishReview(transaction, eventId, attempt, external, now);
    return { kind: "requires_review", reasonCode: "late_payment_partial_refund", orderNumber: order.number };
  }
  await transaction.updateAttempt({
    id: attempt.id,
    status: unfulfilledRefund ? "REQUIRES_REVIEW" : state === "partially_refunded" ? "PARTIALLY_REFUNDED" : "REFUNDED",
    providerStatus: external.providerStatus,
    providerStatusDetail: external.providerStatusDetail,
    approvedAt: attempt.approvedAt,
    rejectedAt: attempt.rejectedAt,
    refundedAmountInCents: refunded,
  });
  const activeRefund = await transaction.findActiveRefund(attempt.id)
    ?? (lateSale && state === "refunded"
      ? await transaction.findLateRefundInReview({
        paymentAttemptId: attempt.id,
        providerResourceId: external.providerResourceId,
        amountInCents: attempt.amountInCents,
      })
      : null);
  const authoritativeDelta = refunded - attempt.refundedAmountInCents;
  const providerMatches = activeRefund?.providerRefundId ? external.refunds?.filter((refund) =>
    refund.providerRefundId === activeRefund.providerRefundId && refund.amountInCents === activeRefund.amountInCents
      && refund.status === "processed") ?? [] : [];
  const correlated = activeRefund !== null && providerMatches.length === 1
    && activeRefund.providerResourceId === external.providerResourceId
    && activeRefund.provider === external.provider
    && (authoritativeDelta === activeRefund.amountInCents || authoritativeDelta === 0n);
  const correlationMismatch = activeRefund !== null && !correlated;
  if (activeRefund && correlated) {
    await transaction.updateRefund({
      id: activeRefund.id,
      status: "CONFIRMED",
      providerStatus: external.providerStatusDetail,
      failureCode: null,
      confirmedAt: now,
    });
  }
  if (activeRefund && correlationMismatch) {
    await transaction.updateRefund({ id: activeRefund.id, status: "REQUIRES_REVIEW", failureCode: "refund_correlation_unproven" });
  }
  if (!(await finishEvent(transaction, eventId, attempt.id, now))) {
    throw new ConflictError("El evento cambió durante la confirmación del reembolso.");
  }
  return { kind: correlationMismatch || unfulfilledRefund ? "requires_review" : state,
    ...(correlationMismatch ? { reasonCode: "refund_correlation_unproven" }
      : unfulfilledRefund ? { reasonCode: "late_refund_reservation_requires_review" } : {}), orderNumber: order.number };
}

async function acquireLateRefund(
  transaction: PaymentConfirmationTransaction,
  attempt: PaymentAttempt,
  now: Date,
): Promise<PaymentRefund> {
  const active = await transaction.findActiveRefund(attempt.id);
  if (active) return active;
  if (!attempt.providerResourceId) throw new ConflictError("El intento no posee recurso externo.");
  const review = await transaction.findLateRefundInReview({ paymentAttemptId: attempt.id,
    providerResourceId: attempt.providerResourceId, amountInCents: attempt.amountInCents });
  if (review) return review;
  const refund = createPaymentRefund({
    paymentAttemptId: attempt.id,
    provider: attempt.provider,
    providerResourceId: attempt.providerResourceId,
    kind: "FULL",
    amountInCents: attempt.amountInCents,
    paymentTransactionId: null,
  }, now);
  await transaction.createRefund(refund);
  return refund;
}

function paymentIntegrityFailure(
  attempt: PaymentAttempt,
  order: PaymentConfirmationOrder,
  external: ExternalPaymentState,
): string | null {
  if (attempt.provider !== "MERCADO_PAGO" || external.provider !== "MERCADO_PAGO") return "provider_mismatch";
  if (external.providerResourceId !== attempt.providerResourceId) return "provider_resource_mismatch";
  if (external.externalReference !== mercadoPagoExternalReference(order.number, attempt.attemptNumber)) {
    return "external_reference_mismatch";
  }
  if (external.currency !== "ARS" || external.currency !== attempt.currency || external.currency !== order.currency) {
    return "currency_mismatch";
  }
  if (external.totalAmountInCents !== attempt.amountInCents || external.totalAmountInCents !== order.totalInCents) {
    return "total_amount_mismatch";
  }
  return null;
}

function reservationSales(order: PaymentConfirmationOrder): ReadonlyArray<Readonly<{
  inventoryId: string;
  quantity: number;
  version: number;
  stockBefore: number;
  stockAfter: number;
  stockReservedAfter: number;
}>> | null {
  const grouped = new Map<string, { quantity: number; inventory: NonNullable<PaymentConfirmationOrder["items"][number]["inventory"]> }>();
  for (const item of order.items) {
    if (!item.inventory || !Number.isSafeInteger(item.quantity) || item.quantity < 1) return null;
    const current = grouped.get(item.inventory.id);
    if (current) {
      const quantity = current.quantity + item.quantity;
      if (!Number.isSafeInteger(quantity) || current.inventory.version !== item.inventory.version) return null;
      current.quantity = quantity;
    } else {
      grouped.set(item.inventory.id, { quantity: item.quantity, inventory: item.inventory });
    }
  }
  if (grouped.size === 0) return null;

  try {
    return [...grouped.values()].map(({ quantity, inventory }) => {
      const transition = convertReservationToSale(inventory.stockOnHand, inventory.stockReserved, quantity);
      return {
        inventoryId: inventory.id,
        quantity,
        version: inventory.version,
        stockBefore: transition.stockBefore,
        stockAfter: transition.stockAfter,
        stockReservedAfter: transition.stockReservedAfter,
      };
    });
  } catch (error) {
    if (error instanceof ValidationError) return null;
    throw error;
  }
}

async function finishReview(
  transaction: PaymentConfirmationTransaction,
  eventId: string | null,
  attempt: PaymentAttempt,
  external: ExternalPaymentState,
  now: Date,
): Promise<void> {
  await transaction.updateAttempt({
    id: attempt.id,
    status: ["APPROVED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(attempt.status) ? attempt.status : "REQUIRES_REVIEW",
    providerStatus: external.providerStatus,
    providerStatusDetail: external.providerStatusDetail,
    approvedAt: attempt.approvedAt,
    rejectedAt: attempt.rejectedAt,
    refundedAmountInCents: attempt.refundedAmountInCents,
  });
  if (!(await finishEvent(transaction, eventId, attempt.id, now))) {
    throw new ConflictError("El evento cambió durante el procesamiento.");
  }
}

function classifyProviderState(external: ExternalPaymentState):
  "pending" | "approved" | "rejected" | "cancelled" | "partially_refunded" | "refunded" | "unknown" {
  const status = external.providerStatus;
  const detail = external.providerStatusDetail;
  if (status === "processed" && detail === "accredited") return "approved";
  if (status === "processed" && detail === "partially_refunded") return "partially_refunded";
  if ((status === "processed" || status === "refunded") && detail === "refunded") return "refunded";
  if (status === "failed") return "rejected";
  if ((status === "canceled" || status === "cancelled")
    && ["canceled", "cancelled", "expired", "cancelled_by_user", "cancelled_by_provider"].includes(detail ?? status)) return "cancelled";
  if ((status === "created" && (detail === "created"
      || (detail === null && external.paymentTransactionCount === 0
        && (external.totalPaidAmountInCents === null || external.totalPaidAmountInCents === 0n)
        && external.refundedAmountInCents === 0n)))
    || (status === "processing" && ["in_process", "pending_review_manual", "in_review"].includes(detail ?? ""))
    || (status === "in_review" && detail === "in_review")
    || (status === "action_required" && ["waiting_payment", "waiting_capture", "waiting_transfer", "pending_challenge", "waiting_retry"].includes(detail ?? ""))) return "pending";
  return "unknown";
}

function gatewayErrorCode(error: unknown): string | null {
  if (!(error instanceof Error) || !("code" in error)) return null;
  const code = String(error.code);
  return /^[A-Z0-9_-]{1,100}$/.test(code) ? code : null;
}

function isTransientLateRefundError(error: unknown): boolean {
  const code = gatewayErrorCode(error);
  // Orders can temporarily reject an immediate late-payment refund with this code.
  return ["TIMEOUT", "NETWORK", "RESOURCE_LOCKED", "RATE_LIMITED", "UNAVAILABLE"].includes(code ?? "")
    || (code === "INVALID_REQUEST" && error instanceof Error
      && "providerCode" in error && error.providerCode === "unprocessable_content");
}

function sanitizedFailureCode(error: unknown): string {
  const providerCode = error instanceof Error && "providerCode" in error
    ? String(error.providerCode ?? "")
    : "";
  if (/^[a-z0-9_-]{1,100}$/i.test(providerCode)) return providerCode;
  return gatewayErrorCode(error) ?? "PROVIDER_ERROR";
}
