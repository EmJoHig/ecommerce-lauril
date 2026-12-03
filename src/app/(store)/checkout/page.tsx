import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { isMercadoPagoCheckoutAvailable } from "@/modules/payments/infrastructure/payment-composition";
import { normalizePostalCode } from "@/modules/shipping/domain/shipping";
import { redirect } from "next/navigation";
import { getCurrentCustomer } from "@/modules/customers/presentation/customer-session";
import { createCheckoutKey } from "@/modules/orders/domain/checkout-key";
import { getCheckoutService } from "@/modules/orders/infrastructure/order-composition";
import { CheckoutForm } from "@/modules/orders/presentation/checkout-form";
import { DomainError } from "@/shared/domain/errors";
import { formatMeasurePrice } from "@/modules/catalog/presentation/measure-price";
import { formatMoney } from "@/shared/domain/money";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Finalizar compra", robots: { index: false, follow: false } };

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ carrito?: string | string[] }> }) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login?returnTo=/checkout");
  let preparation;
  let errorMessage: string | null = null;
  try {
    const postalCode = normalizePostalCode((await cookies()).get("lauril_cp")?.value ?? "");
    preparation = await getCheckoutService().prepare({ kind: "customer", customerId: customer.id }, new Date(), postalCode ?? undefined);
  } catch (error) {
    errorMessage = error instanceof DomainError ? error.message : "No se pudo preparar el checkout.";
  }
  if (!preparation) return unavailable(errorMessage ?? "No se pudo preparar el checkout.");
  const { carrito } = await searchParams;
  return <section className="checkout-page section">
      {carrito === "fusionado" ? <div className="form-success">Tu carrito invitado se fusionó con tu cuenta.</div> : null}
      {typeof carrito === "string" && carrito.startsWith("ajustado-") ? <div className="cart-warning">Fusionamos el carrito y ajustamos artículos según disponibilidad actual.</div> : null}
      <div className="cart-heading"><p className="eyebrow">Compra segura</p><h1>Finalizar compra</h1><p>Confirmá tus datos y el método de entrega.</p></div>
      <CheckoutForm
        addresses={preparation.addresses.map((address) => ({ id: address.id, label: address.label, summary: [
          [address.street, address.streetNumber, address.floorApartment].filter(Boolean).join(" "),
          address.city, address.province, address.postalCode, address.references,
          `${address.recipientFirstName} ${address.recipientLastName}`, address.phone,
        ].filter(Boolean).join(" · "), isDefault: address.isDefault, postalCode: normalizePostalCode(address.postalCode) ?? "" }))}
        authenticatedBuyer={preparation.buyer}
        checkoutKey={createCheckoutKey()}
        postalCode={preparation.postalCode ?? ""}
        mercadoPagoAvailable={isMercadoPagoCheckoutAvailable()}
        savings={formatSavings(preparation.items)}
        items={preparation.items.map((item) => ({
          key: item.selectionKey ?? item.sku, sku: item.sku, productName: item.productName, variantName: item.variantName, quantity: item.quantity,
          unitPrice: formatMoney(item.unitPriceInCents), subtotal: formatMoney(item.subtotalInCents),
          measurePrice: formatMeasurePrice(item.measurePrice),
          originalPrice: item.originalUnitPriceInCents != null ? formatMoney(item.originalUnitPriceInCents) : null,
          discountPercent: item.discountBasisPoints != null ? item.discountBasisPoints / 100 : null,
        }))}
        itemsSubtotal={formatMoney(preparation.itemsSubtotalInCents)}
        quotes={preparation.shippingQuotes.map((quote) => ({
          methodId: quote.methodId, name: quote.name, description: quote.description,
          type: quote.type, requiresAddress: quote.requiresAddress,
          amount: quote.pricePending ? "A coordinar" : formatMoney(quote.amountInCents),
          pricePending: !!quote.pricePending, zeroTotal: quote.totalInCents === 0n,
          total: formatMoney(quote.totalInCents), reviewKey: quote.reviewKey,
        }))}
      />
    </section>;
}

function formatSavings(items: readonly { originalUnitPriceInCents?: bigint | null; unitPriceInCents: bigint; quantity: number }[]) {
  const savings = items.reduce((sum, item) => sum + ((item.originalUnitPriceInCents ?? item.unitPriceInCents) - item.unitPriceInCents) * BigInt(item.quantity), 0n);
  return savings > 0n ? formatMoney(savings) : null;
}

function unavailable(message: string) {
  return <section className="cart-page section"><div className="cart-heading"><p className="eyebrow">Finalizar compra</p><h1>No se puede continuar</h1><p>{message}</p><Link className="button button--dark" href="/carrito">Volver al carrito</Link></div></section>;
}
