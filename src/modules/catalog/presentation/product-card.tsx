import Link from "next/link";
import type { CatalogProduct } from "../domain/product";
import { getLowestProductOffer } from "../domain/product";
import { pricePerMeasure, readNetContent } from "../domain/net-content";
import { formatMeasurePrice, formatNetContent } from "./measure-price";
import { formatMoney } from "@/shared/domain/money";
import { ProductImage } from "@/shared/presentation/product-image";
import { DiscountBadge } from "@/modules/promotions/presentation/discount-badge";
import { AddToCartButton } from "./add-to-cart-button";

export function ProductCard({ product, storeName, compact = false, catalogQuery = "" }: { product: CatalogProduct; storeName: string; compact?: boolean; catalogQuery?: string }) {
  const hasStock = product.variants.some((variant) => variant.availableStock > 0);
  const purchaseVariant = product.variants.find((variant) => variant.isDefault && variant.availableStock > 0)
    ?? product.variants.find((variant) => variant.availableStock > 0);
  const hasOffer = product.variants.some((variant) => variant.promotionalPriceInCents !== null);
  const offer = getLowestProductOffer(product);
  const content = readNetContent(offer.variant.attributes);
  const measurePrice = formatMeasurePrice(pricePerMeasure(offer.priceInCents, content));
  const measureLabel = [formatNetContent(content), measurePrice].filter(Boolean).join(" · ");
  const productHref = `/producto/${product.slug}${catalogQuery}`;

  return (
    <article className="product-card">
      <Link className="product-card__image" href={productHref}>
        <ProductImage alt={product.imageAlt ?? product.name} sizes="(max-width: 430px) 50vw, (max-width: 960px) 50vw, (max-width: 1280px) 33vw, 25vw" src={product.imageUrl} />
        {!compact && (hasOffer ? <span className="pill">Oferta</span> : product.featured ? <span className="pill">Destacado</span> : null)}
      </Link>
      <div className="product-card__body">
        {!compact ? <p className="eyebrow">
          {product.categories[0]?.name ?? `Colección ${storeName}`}
        </p> : null}
        <h3>
          <Link href={productHref}>{product.name}</Link>
        </h3>
        {!compact && product.variants.length > 1 ? <p className="product-card__variants">{product.variants.length} variantes · elegí la tuya</p> : null}
        {!compact && product.shortDescription ? <p className="product-card__description">
          {product.shortDescription}
        </p> : null}
        <div className="product-card__footer">
          <div>
            {product.variants.length > 1 ? <small>Desde</small> : !compact ? <small>Precio</small> : null}
            {offer.priceInCents < offer.variant.priceInCents ? <del>{formatMoney(offer.variant.priceInCents)}</del> : null}
            <strong>{formatMoney(offer.priceInCents)}</strong>
            <DiscountBadge percent={offer.variant.discountPercent} />
            {measureLabel ? <small className="measure-price">{measureLabel}</small> : null}
          </div>
          {!compact ? <span className={hasStock ? "stock stock--ok" : "stock stock--out"}>
            {hasStock ? "Disponible" : "Sin stock"}
          </span> : null}
        </div>
        {!compact ? product.isCombo || product.variants.length > 1
          ? <Link className="product-card__add product-card__choose" href={productHref}>{product.isCombo ? "Elegir fragancias" : "Ver variantes"}</Link>
          : purchaseVariant ? <AddToCartButton variantId={purchaseVariant.id} /> : <button className="product-card__add" disabled type="button">Sin stock</button> : null}
        {/* <Link className="product-card__cta" href={`/producto/${product.slug}`}>Ver detalle <span aria-hidden="true">→</span></Link> */}
      </div>
    </article>
  );
}
