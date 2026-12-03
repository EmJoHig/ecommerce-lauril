import type { Metadata } from "next";
import Link from "next/link";
import { formatMeasurePrice } from "@/modules/catalog/presentation/measure-price";
import { formatMoney } from "@/shared/domain/money";
import { DiscountBadge } from "@/modules/promotions/presentation/discount-badge";
import { DeliveryOptions } from "@/modules/shipping/presentation/delivery-options";
import { ProductImage } from "@/shared/presentation/product-image";
import { getRequestCart } from "@/modules/cart/presentation/cart-query";
import {
  CartQuantityControl,
  ClearCartButton,
  RemoveCartItemButton,
} from "@/modules/cart/presentation/cart-controls";
import { getPublicStoreSettings } from "@/modules/store-settings/infrastructure/store-settings-composition";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicStoreSettings();
  return { title: "Carrito", description: `Revisá los productos guardados en tu carrito ${settings.storeName}.`, robots: { index: false, follow: false } };
}

export default async function CartPage() {
  const cart = await getRequestCart();
  if (cart.items.length === 0) {
    return (
      <section className="cart-page section">
        <div className="cart-heading">
          <p className="eyebrow">Tu selección</p>
          <span aria-hidden="true" className="empty-cart-icon"><EmptyCartIcon /></span>
          <h1>Tu carrito está vacío</h1>
          <p>Explorá el catálogo y guardá los productos que quieras comprar.</p>
          <Link className="button button--dark" href="/productos">Ver productos</Link>
        </div>
      </section>
    );
  }

  const savings = cart.items.reduce((sum, item) => sum + ((item.originalUnitPriceInCents ?? item.unitPriceInCents) - item.unitPriceInCents) * BigInt(item.quantity), 0n);
  return (
    <section className="cart-page section">
      <div className="cart-heading">
        <p className="eyebrow">Tu selección</p>
        <h1>Carrito</h1>
        <p>{cart.itemCount} unidades guardadas en tu carrito.</p>
      </div>
      {cart.hasIssues ? <div className="cart-warning" role="alert"><strong>Revisá el carrito.</strong><span>Algún producto cambió de disponibilidad o stock.</span></div> : null}
      <div className="cart-layout">
        <div className="cart-lines">
          {cart.items.map((item) => (
            <article className={item.availability === "AVAILABLE" ? "cart-line" : "cart-line cart-line--issue"} key={item.id}>
              <Link className="cart-line__image" href={`/producto/${item.productSlug}`}>
                <ProductImage alt={item.imageAlt} sizes="120px" src={item.imageUrl} />
              </Link>
              <div className="cart-line__info">
                <p className="eyebrow">SKU {item.sku}</p>
                <h2><Link href={`/producto/${item.productSlug}`}>{item.productName}</Link></h2>
                <p>{item.variantName}</p>
                {item.originalUnitPriceInCents != null ? <del>{formatMoney(item.originalUnitPriceInCents)}</del> : null}
                <strong>{formatMoney(item.unitPriceInCents)}</strong> <DiscountBadge percent={item.discountPercent} />
                {item.measurePrice ? <small className="measure-price">{formatMeasurePrice(item.measurePrice)}</small> : null}
                {item.priceChanged ? <p className="cart-notice">El precio cambió y fue recalculado.</p> : null}
                {item.availabilityMessage ? <p className="cart-notice cart-notice--error" role="alert">{item.availabilityMessage}</p> : null}
              </div>
              <div className="cart-line__actions">
                <CartQuantityControl currentQuantity={item.quantity} key={`${item.variantId}-${item.quantity}-${cart.version}`} maximum={item.availableStock} variantId={item.variantId} />
                <RemoveCartItemButton variantId={item.variantId} />
              </div>
              <strong className="cart-line__subtotal">{formatMoney(item.lineSubtotalInCents)}</strong>
            </article>
          ))}
        </div>
        <aside className="cart-summary">
          <p className="eyebrow">Resumen</p>
          <div><span>Unidades</span><strong>{cart.itemCount}</strong></div>
          <div><span>Subtotal</span><strong className="money-amount">{formatMoney(cart.subtotalInCents)}</strong></div>
          {savings > 0n ? <div><span>Ahorro en productos</span><strong>{formatMoney(savings)}</strong></div> : null}
          <DeliveryOptions cartRevision={`${cart.version}:${cart.subtotalInCents}`} />
          <div><span>Envío</span><strong>A definir en checkout</strong></div>
          <div className="cart-summary__total"><span>Total parcial</span><strong className="money-amount">{formatMoney(cart.subtotalInCents)}</strong></div>
          <p>Los precios y el stock se validan nuevamente en el servidor. El carrito no reserva unidades.</p>
          <Link className="button button--primary button--wide" href="/checkout">Iniciar compra</Link>
          <ClearCartButton />
        </aside>
      </div>
    </section>
  );
}

function EmptyCartIcon() {
  return <svg fill="none" height="34" viewBox="0 0 24 24" width="34"><path d="M5 8h14l-1 12H6L5 8Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.6"/><path d="M9 9V6a3 3 0 0 1 6 0v3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6"/></svg>;
}
