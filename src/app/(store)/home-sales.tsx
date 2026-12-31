import Image from "next/image";
import Link from "next/link";
import type { CatalogProduct } from "@/modules/catalog/domain/product";
import { DiscountBadge } from "@/modules/promotions/presentation/discount-badge";
import { quoteShippingMethod } from "@/modules/shipping/domain/shipping";
import { getPublicShippingMethods } from "@/modules/shipping/infrastructure/shipping-composition";
import { storeWhatsAppHref } from "@/modules/store-settings/presentation/whatsapp-link";
import { formatMoney } from "@/shared/domain/money";
import { ProductImage } from "@/shared/presentation/product-image";
import { WhatsAppIcon } from "@/shared/presentation/whatsapp-icon";
import styles from "./home-sales.module.css";

export async function ComboPromotion({ product, pickupAddress }: Readonly<{
  product: CatalogProduct;
  pickupAddress: string | null;
}>) {
  const variant = product.variants.find(({ isDefault, availableStock }) => isDefault && availableStock > 0);
  if (!variant) return null;

  const price = variant.currentPriceInCents;
  const currentPriceLabel = formatMoney(price).replace(/,00$/, "");
  const regularPriceLabel = formatMoney(variant.priceInCents).replace(/,00$/, "");
  const hasDiscount = price < variant.priceInCents;
  const discountPercent = hasDiscount
    ? variant.discountPercent ?? (Number((variant.priceInCents - price) * 10_000n / variant.priceInCents) / 100 || null)
    : null;
  const methods = await getPublicShippingMethods();
  const quotes = methods.flatMap((method) => {
    const quote = quoteShippingMethod(method, price, method.postalCodes?.split(/[,\s]+/)[0]);
    return quote ? [quote] : [];
  });
  const deliveryQuotes = quotes.filter(({ requiresAddress }) => requiresAddress);
  const freeDelivery = deliveryQuotes.find(({ amountInCents, pricePending }) => amountInCents === 0n && !pricePending);
  const pickup = quotes.find(({ type }) => type === "PICKUP");

  return (
    <section aria-labelledby="combo-promotion-title" className={styles.promotion} id="promo-combo">
      <div className={styles.promotionCard}>
        <div className={styles.promotionCopy}>
          <h2 id="combo-promotion-title">Promo especial <span>Lauril</span></h2>
          <div className={styles.price}>
            {hasDiscount ? <del aria-label={"Precio anterior " + regularPriceLabel}>{regularPriceLabel}</del> : null}
            <strong>{currentPriceLabel}</strong>
            <DiscountBadge percent={discountPercent} />
          </div>
          <p className={styles.comboContents}>1 difusor + 1 perfumina</p>
          <h3>Personalizá tu combo</h3>
          <p className={styles.comboDescription}>Elegí las fragancias que más te gustan.</p>
          <div className={styles.delivery}>
            {deliveryQuotes.length ? <div>
              <span aria-hidden="true">🚚</span>
              <p><strong>{freeDelivery ? "Envío gratis" : "Envío a domicilio"}</strong>
                <small>{freeDelivery ? freeDelivery.name + " · Sujeto a cobertura" : "Consultá cobertura y costo con tu código postal."}</small>
              </p>
            </div> : null}
            {pickup ? <div><span aria-hidden="true">📍</span><p><strong>{pickup.name}</strong>{pickupAddress ? <small>{pickupAddress}</small> : null}</p></div> : null}
            <Link href="/envios-y-entregas">Consultar condiciones de envío y retiro</Link>
          </div>
          <Link className={styles.offerButton} href={"/producto/" + product.slug}>Aprovechá la oferta <span aria-hidden="true">→</span></Link>
        </div>
        <div className={styles.promotionVisual}>
          <ul className={styles.promotionBenefits}>
            <li><span aria-hidden="true">✓</span> Calidad Lauril</li>
            <li><span aria-hidden="true">🎁</span> Ideal para regalar</li>
          </ul>
          <div className={styles.productStage}>
            {product.imageUrl ? <div className={styles.comboPhoto}><ProductImage alt={product.imageAlt || ""} sizes="(max-width: 720px) 85vw, 480px" src={product.imageUrl} /></div> :
              <div className={styles.productPhotos}>
                <div><Image alt="Difusores Lauril" fill sizes="(max-width: 720px) 38vw, 220px" src="/home/lauril-category-difusores.png" /></div>
                <div><Image alt="Perfuminas Lauril" fill sizes="(max-width: 720px) 38vw, 220px" src="/home/lauril-category-perfuminas.png" /></div>
              </div>}
          </div>
        </div>
      </div>
    </section>
  );
}

export function WholesaleSection({ whatsapp }: Readonly<{ whatsapp: string | null }>) {
  const whatsappHref = storeWhatsAppHref(whatsapp, "¡Hola! Me gustaría recibir información sobre los precios mayoristas de Lauril.");

  return (
    <section aria-labelledby="wholesale-title" className={styles.wholesale} id="ventas-mayoristas">
      <div className={styles.wholesaleInner}>
        <div className={styles.wholesaleCopy}>
          <p className={styles.wholesaleLabel}><span aria-hidden="true">✨</span> Beneficios para revendedores</p>
          <h2 id="wholesale-title">¡Comprá más,<br /> pagá menos!</h2>
          <p>En <strong>Lauril</strong> tenemos <strong>precios mayoristas especiales</strong> para que puedas comprar nuestras fragancias a valores más accesibles.</p>
          <p>Además, obtené un <strong>5% de descuento en compras mayoristas pagando en efectivo</strong>.</p>
          <ul className={styles.benefits}>
            <li><span aria-hidden="true">💰</span> Precios mayoristas</li>
            <li><span aria-hidden="true">💵</span> 5% en efectivo</li>
            <li><span aria-hidden="true">📦</span> Ideal para reventa</li>
          </ul>
          {whatsappHref ? <>
            <a className={styles.whatsappButton} href={whatsappHref} rel="noopener noreferrer" target="_blank">
              <WhatsAppIcon /> Consultanos por WhatsApp <span aria-hidden="true">→</span>
            </a>
            <p className={styles.wholesaleNote}>Escribinos y solicitá nuestra lista de precios mayoristas.</p>
          </> : null}
        </div>
        <div aria-hidden="true" className={styles.wholesaleVisual}>
          <div className={styles.wholesaleCard}>
            <span>🎁</span><strong>Ventas<br /> mayoristas</strong><p>Más oportunidades para tu negocio</p><b>Lauril ✨</b>
          </div>
        </div>
      </div>
    </section>
  );
}
