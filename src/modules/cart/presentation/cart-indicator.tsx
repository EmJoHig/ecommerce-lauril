import { formatMeasurePrice } from "@/modules/catalog/presentation/measure-price";
import { formatMoney } from "@/shared/domain/money";
import { DeliveryOptions } from "@/modules/shipping/presentation/delivery-options";
import { CartDrawer } from "./cart-drawer";
import { getRequestCart } from "./cart-query";

export async function CartIndicator() {
  const cart = await getRequestCart();
  return <CartDrawer deliveryOptions={<DeliveryOptions cartRevision={`${cart.version}:${cart.subtotalInCents}`} />} cart={{
    itemCount: cart.itemCount,
    subtotal: formatMoney(cart.subtotalInCents),
    savings: cart.items.some((item) => item.originalUnitPriceInCents != null) ? formatMoney(cart.items.reduce((sum, item) =>
      sum + ((item.originalUnitPriceInCents ?? item.unitPriceInCents) - item.unitPriceInCents) * BigInt(item.quantity), 0n)) : null,
    hasIssues: cart.hasIssues,
    items: cart.items.map((item) => ({
      id: item.id,
      variantId: item.variantId,
      productSlug: item.productSlug,
      productName: item.productName,
      variantName: item.variantName,
      imageUrl: item.imageUrl,
      imageAlt: item.imageAlt,
      quantity: item.quantity,
      availableStock: item.availableStock,
      unitPrice: formatMoney(item.unitPriceInCents),
      originalPrice: item.originalUnitPriceInCents != null ? formatMoney(item.originalUnitPriceInCents) : null,
      discountPercent: item.discountPercent ?? null,
      measurePrice: formatMeasurePrice(item.measurePrice),
      lineSubtotal: formatMoney(item.lineSubtotalInCents),
      availability: item.availability,
      availabilityMessage: item.availabilityMessage,
    })),
  }} />;
}
