"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { addCartItemAction } from "@/modules/cart/presentation/cart-actions";
import { initialCartActionState } from "@/modules/cart/presentation/cart-action-state";
import { cartOpenEvent, cartUpdatedEvent } from "@/modules/cart/presentation/cart-events";
import { DiscountBadge } from "@/modules/promotions/presentation/discount-badge";
import { DeliveryOptions } from "@/modules/shipping/presentation/delivery-options";
import { ProductImage } from "@/shared/presentation/product-image";

type VariantView = {
  id: string; sku: string; name: string; price: string; regularPrice: string | null;
  discountPercent?: number | null;
  measurePrice?: string | null; netContent?: string | null; availableStock: number; isDefault: boolean;
};

export function ProductDetail({ name, description, images, variants, slug }: Readonly<{
  name: string;
  description?: string | null;
  images: ReadonlyArray<{ id: string; url: string; altText: string }>;
  variants: ReadonlyArray<VariantView>;
  slug: string;
}>) {
  const [variantId, setVariantId] = useState(variants.find((variant) => variant.isDefault && variant.availableStock > 0)?.id
    ?? variants.find((variant) => variant.availableStock > 0)?.id ?? variants[0]?.id);
  const [imageId, setImageId] = useState(images[0]?.id);
  const [quantity, setQuantity] = useState(1);
  const router = useRouter();
  const [state, action, pending] = useActionState(
    addCartItemAction,
    initialCartActionState,
  );
  useEffect(() => {
    if (state.status !== "success") return;
    window.dispatchEvent(new Event(cartUpdatedEvent));
    window.dispatchEvent(new Event(cartOpenEvent));
    router.refresh();
  }, [router, state]);
  const variant = variants.find((item) => item.id === variantId) ?? variants[0];
  const image = images.find((item) => item.id === imageId) ?? images[0];
  if (!variant) return description ? <div className="product-detail__intro"><p>{description}</p></div> : null;
  return <div className="product-purchase-view">
    <div className="product-detail__intro">
      <div aria-atomic="true" className="product-detail__price" role="status">
        {variant.regularPrice ? <del>{variant.regularPrice}</del> : null}
        <strong>{variant.price}</strong>
        <DiscountBadge percent={variant.discountPercent} />
        {variant.measurePrice ? <small className="measure-price">{variant.measurePrice}</small> : null}
        <span className={variant.availableStock > 0 ? "stock stock--ok" : "stock stock--out"}>{variant.availableStock > 0 ? "Disponible" : "Sin stock"}</span>
      </div>
      {variant.netContent ? <p>Contenido neto: {variant.netContent}</p> : null}
      {description ? <p>{description}</p> : null}
    </div>
    <div className="product-detail__gallery"><div className="product-detail__image"><ProductImage alt={image?.altText ?? name} priority sizes="(max-width: 800px) 100vw, 56vw" src={image?.url ?? null} /></div>{images.length > 1 ? <div className="product-thumbnails">{images.map((item) => <button aria-label={`Ver ${item.altText}`} aria-pressed={item.id === image?.id} className={item.id === image?.id ? "is-active" : ""} key={item.id} onClick={() => setImageId(item.id)} type="button"><ProductImage alt="" sizes="72px" src={item.url} /></button>)}</div> : null}</div>
    <div className="variant-picker">
      {variants.length > 1 ? <fieldset><legend>Elegí una variante</legend>{variants.map((item) => <button aria-pressed={item.id === variant.id} className={item.id === variant.id ? "variant-option is-active" : "variant-option"} key={item.id} onClick={() => { setVariantId(item.id); setQuantity(1); }} type="button"><span>{item.name}{item.netContent ? ` · ${item.netContent}` : ""}</span>{item.regularPrice ? <del>{item.regularPrice}</del> : null}<strong>{item.price}</strong><DiscountBadge percent={item.discountPercent} />{item.measurePrice ? <small className="measure-price">{item.measurePrice}</small> : null}<small>SKU {item.sku} · {item.availableStock > 0 ? `${item.availableStock} disponibles` : "Sin stock"}</small></button>)}</fieldset> : null}
      <form action={action} className="add-cart-form">
        <input name="variantId" type="hidden" value={variant.id} />
        <div className="product-quantity"><span>Cantidad</span><div><button aria-label="Disminuir cantidad" disabled={pending || quantity <= 1} onClick={() => setQuantity((current) => Math.max(1, current - 1))} type="button">−</button><input aria-label="Cantidad" disabled={pending || variant.availableStock < 1} max={Math.max(variant.availableStock, 1)} min={1} name="quantity" onChange={(event) => setQuantity(Number(event.target.value))} type="number" value={quantity} /><button aria-label="Aumentar cantidad" disabled={pending || quantity >= variant.availableStock} onClick={() => setQuantity((current) => Math.min(variant.availableStock, current + 1))} type="button">+</button></div></div>
        <button className="button button--primary button--wide" disabled={pending || variant.availableStock < 1} type="submit">
          {pending ? "Agregando…" : variant.availableStock > 0 ? "Agregar al carrito" : "Sin stock"}
        </button>
        {state.status === "error" ? <p className="cart-feedback action-error" role="alert">{state.message}</p> : null}
      </form>
      {state.status === "success" ? <p className="cart-feedback action-success" role="status">{state.message}</p> : null}
      {variant.availableStock > 0 ? <DeliveryOptions variantId={variant.id} slug={slug} quantity={quantity} /> : null}
    </div>
  </div>;
}
