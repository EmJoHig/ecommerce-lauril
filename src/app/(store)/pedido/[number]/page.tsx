import { formatArgentinaDateTime } from "@/shared/domain/date-time";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PrintPageButton } from "../../legal-information";
import { getCurrentCustomer } from "@/modules/customers/presentation/customer-session";
import { getOrderQueryService } from "@/modules/orders/infrastructure/order-composition";
import { getGuestOrderTokenHash } from "@/modules/orders/presentation/guest-order-cookie";
import { NotFoundError } from "@/shared/domain/errors";
import { formatMoney } from "@/shared/domain/money";
import { orderStatusClass, orderStatusLabel } from "@/modules/orders/presentation/order-presenter";
import { getPaymentAttemptRepository, getPaymentRefundStatus, isMercadoPagoCheckoutAvailable } from "@/modules/payments/infrastructure/payment-composition";
import { canStartPayment } from "@/modules/payments/application/payment-checkout-policy";
import { paymentStatusLabel, paymentStatusMessage, paymentRefundStatusMessage } from "@/modules/payments/presentation/payment-presenter";
import { startPaymentCheckoutAction } from "@/modules/payments/presentation/payment-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pedido", robots: { index: false, follow: false } };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<{ payment_return?: string | string[]; payment_error?: string | string[] }>;
}) {
  const { number } = await params;
  const query = await searchParams;
  const customer = await getCurrentCustomer();
  let order;
  try {
    order = await getOrderQueryService().findPublic(number, {
      customerId: customer?.id ?? null,
      guestTokenHash: customer ? null : await getGuestOrderTokenHash(number),
    });
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const attempts = await getPaymentAttemptRepository().listByOrderId(order.id);
  const latestPayment = attempts.at(-1) ?? null;
  const refundMessage = paymentRefundStatusMessage(latestPayment ? await getPaymentRefundStatus(latestPayment.id) : null);
  const paymentError = query.payment_error === "unavailable";
  const reservationActive = order.status === "PENDING_PAYMENT"
    && order.reservationReleasedAt === null
    && order.paymentExpiresAt > new Date();
  const paymentAvailable = Boolean(customer && order.customerId === customer.id)
    && reservationActive && canStartPayment(latestPayment) && isMercadoPagoCheckoutAvailable();
  const paymentAction = startPaymentCheckoutAction.bind(null, order.number.toString());
  return <section className="order-page section">
      <div className="order-hero"><p className="eyebrow">Detalle del pedido</p><h1>Pedido #{order.number.toString()}</h1><span className={`status-badge status-badge--${orderStatusClass(order.status)}`}>{orderStatusLabel(order.status)}</span><p>{reservationActive ? `Reservamos temporalmente tus productos hasta ${formatArgentinaDateTime(order.paymentExpiresAt)}.` : "La reserva de este pedido ya no está activa."}</p><h2>Estado del pago: {paymentStatusLabel(latestPayment)}</h2><p role="status">{refundMessage ?? (!reservationActive && ["PENDING_PAYMENT", "CANCELLED"].includes(order.status) && !latestPayment?.approvedAt && (!latestPayment || ["CREATED", "PENDING", "REJECTED", "CANCELLED"].includes(latestPayment.status)) ? "El pedido venció o fue cancelado. Si realizaste un pago, contactanos para verificarlo antes de volver a pagar." : paymentStatusMessage(latestPayment))}</p>{paymentError && paymentAvailable ? <p role="alert">No pudimos iniciar el pago. Volvé a intentarlo más tarde.</p> : null}</div>
      <div className="order-layout">
        <section className="checkout-card"><h2>Productos</h2>{order.items.map((item) => <div className="order-line" key={item.id ?? item.sku}><span><strong>{item.productName}</strong><small>{item.variantName} · SKU {item.sku} · {item.quantity} unidad(es)</small></span><strong>{formatMoney(item.subtotalInCents)}</strong></div>)}</section>
        <aside className="cart-summary"><div><span>Subtotal</span><strong>{formatMoney(order.itemsSubtotalInCents)}</strong></div><div><span>{order.shippingMethodName}</span><strong>{formatMoney(order.shippingAmountInCents)}</strong></div><div className="cart-summary__total"><span>Total</span><strong>{formatMoney(order.totalInCents)}</strong></div>{paymentAvailable ? <form action={paymentAction}><button className="button button--primary" type="submit">{latestPayment && ["CREATED", "PENDING"].includes(latestPayment.status) ? "Continuar pago en Mercado Pago" : "Pagar con Mercado Pago"}</button></form> : null}</aside>
      </div>
      <section aria-label="Constancia y condiciones de compra" className="order-legal">
        <p>Pedido recibido el {formatArgentinaDateTime(order.createdAt)}.</p>
        {order.shippingRequiresAddress ? <p>Entrega: {[
          [order.shippingStreet, order.shippingStreetNumber, order.shippingFloorApartment].filter(Boolean).join(" "),
          order.shippingCity, order.shippingProvince, order.shippingPostalCode,
        ].filter(Boolean).join(" · ")}.</p> : null}
        <p><strong>Podés revocar una compra a distancia dentro de los 10 días corridos desde la celebración del contrato o la entrega del producto, lo que ocurra último.</strong> Si el último día es inhábil, el plazo se extiende hasta el primer día hábil siguiente.</p>
        <p><Link className="text-link" href="/arrepentimiento">BOTÓN DE ARREPENTIMIENTO</Link> · <Link className="text-link" href="/terminos-y-condiciones">Términos y condiciones</Link></p>
        <PrintPageButton />
      </section>
      <div className="order-navigation">{customer ? <Link className="button button--secondary" href="/mi-cuenta/pedidos">Volver a mis pedidos</Link> : null}<Link className="button button--secondary" href="/productos">Seguir comprando</Link></div>
    </section>;
}
