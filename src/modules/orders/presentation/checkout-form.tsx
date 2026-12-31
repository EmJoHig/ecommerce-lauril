"use client";

import Link from "next/link";
import { cloneElement, useActionState, useEffect, useId, useMemo, useRef, useState, type AriaAttributes, type ReactElement } from "react";
import { DeliveryOptions } from "@/modules/shipping/presentation/delivery-options";
import { purchaseTermsVersion } from "../domain/purchase-terms";
import { DiscountBadge } from "@/modules/promotions/presentation/discount-badge";
import { PendingButton } from "@/modules/catalog/presentation/pending-button";
import { confirmCheckoutAction } from "./checkout-actions";
import { initialCheckoutActionState } from "./checkout-action-state";

type Quote = {
  methodId: string;
  name: string;
  description: string | null;
  type: string;
  amount: string;
  total: string;
  requiresAddress: boolean;
  reviewKey: string;
  pricePending: boolean;
  zeroTotal: boolean;
};

type Address = {
  id: string;
  label: string;
  summary: string;
  isDefault: boolean;
  postalCode: string;
};

export function CheckoutForm({
  checkoutKey,
  authenticatedBuyer,
  addresses,
  quotes,
  items,
  itemsSubtotal,
  savings,
  postalCode,
  mercadoPagoAvailable,
}: Readonly<{
  checkoutKey: string;
  authenticatedBuyer: { firstName: string; lastName: string; email: string; phone: string };
  addresses: Address[];
  quotes: Quote[];
  items: Array<{ key?: string; sku: string; productName: string; variantName: string; quantity: number; unitPrice: string; subtotal: string; measurePrice?: string | null; originalPrice: string | null; discountPercent: number | null }>;
  itemsSubtotal: string;
  savings: string | null;
  postalCode: string;
  mercadoPagoAvailable: boolean;
}>) {
  const [state, action, confirming] = useActionState(confirmCheckoutAction, initialCheckoutActionState);
  const [stableCheckoutKey] = useState(checkoutKey);
  const [promotionalEmailConsent, setPromotionalEmailConsent] = useState(false);
  const [methodId, setMethodId] = useState(quotes[0]?.methodId ?? "");
  const [addressMode, setAddressMode] = useState(addresses.length > 0 ? "saved" : "new");
  const quote = useMemo(() => quotes.find((item) => !item.pricePending && item.methodId === methodId)
    ?? quotes.find((item) => !item.pricePending), [methodId, quotes]);
  const total = quote?.total ?? "—";
  const [addressId, setAddressId] = useState(addresses.find((address) => address.postalCode === postalCode)?.id ?? addresses[0]?.id ?? "");
  const savedAddress = addresses.find((address) => address.id === addressId);
  const addressMatches = !quote?.requiresAddress || (postalCode && (addressMode === "new" || savedAddress?.postalCode === postalCode));
  const formRef = useRef<HTMLFormElement>(null);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setInvalid(formRef.current?.matches(":invalid") ?? false);
  }, [quote?.requiresAddress, addressMode, state.values]);
  const mayConfirm = !!quote && !quote.zeroTotal && !!addressMatches && !invalid && !confirming;
  const errorRef = useRef<HTMLDivElement>(null);
  const deliveryHeadingId = useId();
  const shippingErrorId = useId();
  const shippingError = state.fieldErrors?.shippingMethodId;
  const noDeliveryMethods = quotes.length === 0;

  useEffect(() => {
    if (state.status === "error") errorRef.current?.focus();
  }, [state]);

  return (
    // Remount with the returned values so React's action reset uses the submitted
    // selection and address as defaults, matching the quote kept in state.
    <form action={action} className="checkout-layout" key={JSON.stringify(state.values)} ref={formRef}
      onInput={(event) => setInvalid(event.currentTarget.matches(":invalid"))}>
      <input name="checkoutKey" type="hidden" value={stableCheckoutKey} />
      <input name="deliveryPostalCode" type="hidden" value={postalCode} />
      <input name="reviewKey" type="hidden" value={quote?.reviewKey ?? ""} />
      {state.status === "error" ? <div className="form-error checkout-error" ref={errorRef} role="alert" tabIndex={-1}>{state.message}</div> : null}
      <div className="checkout-sections">
        <section className="checkout-card">
          <p className="eyebrow">1 · Comprador</p>
          <h2>Datos de contacto</h2>
            <div className="form-grid form-grid--two">
              <Field label="Nombre"><input autoComplete="given-name" readOnly value={authenticatedBuyer.firstName} /></Field>
              <Field label="Apellido"><input autoComplete="family-name" readOnly value={authenticatedBuyer.lastName} /></Field>
              <Field label="Email"><input autoComplete="email" readOnly type="email" value={authenticatedBuyer.email} /></Field>
              <Field label="Teléfono"><input autoComplete="tel" readOnly value={authenticatedBuyer.phone} /></Field>
            </div>
            <p><Link className="text-link" href="/mi-cuenta/datos">Editar datos de contacto de mi cuenta</Link></p>
        </section>

        <section className="checkout-card">
          <p className="eyebrow">2 · Entrega</p>
          <h2 id={deliveryHeadingId}>Elegí cómo recibirlo</h2>
          <DeliveryOptions cartRevision={itemsSubtotal} checkout initialPostalCode={postalCode} />
          {noDeliveryMethods ? <div className="form-error" role="status">No hay métodos de entrega disponibles para este carrito.</div> : <>
            <div aria-describedby={shippingError ? shippingErrorId : undefined} aria-labelledby={deliveryHeadingId} className="checkout-options" role="radiogroup">
              {quotes.map((item) => <label className="checkout-option" key={item.methodId}>
                <input checked={quote?.methodId === item.methodId} disabled={item.pricePending} name="shippingMethodId" onChange={() => setMethodId(item.methodId)} type="radio" value={item.methodId} />
                <span><strong>{item.name}</strong>{item.description ? <small>{item.description}</small> : null}{item.pricePending ? <small>Coordiná el importe con la tienda antes de confirmar.</small> : null}</span>
                <strong>{item.amount}</strong>
              </label>)}
            </div>
            {shippingError ? <p className="field-error" id={shippingErrorId}>{shippingError}</p> : null}
          </>}
          <p className="checkout-delivery-note">La preparación lleva habitualmente hasta dos días hábiles desde la acreditación del pago y, excepcionalmente, hasta cinco días hábiles. La entrega o disponibilidad para retiro puede llevar hasta un día hábil adicional. Consultá <Link className="text-link" href="/envios-y-entregas" target="_blank" rel="noopener">envíos y entregas</Link>.</p>
        </section>

        {quotes.some((item) => item.requiresAddress) ? <section className="checkout-card" hidden={!quote?.requiresAddress}>
          <p className="eyebrow">3 · Dirección</p><h2>Datos de entrega</h2>
          {addresses.length > 0 ? <div className="address-mode">
            <label><input checked={addressMode === "saved"} name="addressMode" onChange={() => setAddressMode("saved")} type="radio" value="saved" /> Usar dirección guardada</label>
            <label><input checked={addressMode === "new"} name="addressMode" onChange={() => setAddressMode("new")} type="radio" value="new" /> Cargar otra dirección</label>
          </div> : <input name="addressMode" type="hidden" value="new" />}
          {addressMode === "saved" && addresses.length > 0 ? <Field error={state.fieldErrors?.savedAddressId} label="Dirección">
            <select value={addressId} onChange={(event) => setAddressId(event.target.value)} name="savedAddressId">
              {addresses.map((address) => <option key={address.id} value={address.id}>{address.label} · {address.summary}</option>)}
            </select>
          </Field> : <AddressFields errors={state.fieldErrors} values={state.values} required={!!quote?.requiresAddress} postalCode={postalCode} />}
          {quote?.requiresAddress && !addressMatches ? <p role="status">Consultá el código postal de tu dirección en las opciones de entrega.</p> : null}
        </section> : null}
      </div>

      <aside className="cart-summary checkout-summary">
        <p className="eyebrow">{quote?.requiresAddress ? "4" : "3"} · Resumen</p>
        {items.map((item) => <div className="checkout-summary__item" key={item.key ?? item.sku}>
          <span><strong>{item.productName}</strong><small>{item.variantName} · {item.quantity} × {item.originalPrice ? <del className="money-amount">{item.originalPrice}</del> : null} <span className="money-amount">{item.unitPrice}</span> <DiscountBadge percent={item.discountPercent} /></small>{item.measurePrice ? <small className="measure-price">{item.measurePrice}</small> : null}</span><strong>{item.subtotal}</strong>
        </div>)}
        <div><span>Subtotal</span><strong>{itemsSubtotal}</strong></div>
        {savings ? <div><span>Ahorro en productos</span><strong>{savings}</strong></div> : null}
        <div><span>Entrega</span><strong>{quote?.amount ?? "—"}</strong></div>
        <div className="cart-summary__total"><span>Total</span><strong>{total}</strong></div>
        <section aria-label="Condiciones de compra" className="checkout-legal" key={quote?.reviewKey}>
          <label><input checked={promotionalEmailConsent} name="promotionalEmailConsent" onChange={(event) => setPromotionalEmailConsent(event.target.checked)} type="checkbox" value="yes" /> Quiero recibir ofertas y novedades por e-mail</label>
          <p>Al confirmar tu pedido, aceptás los <Link href="/terminos-y-condiciones" target="_blank" rel="noopener">términos y condiciones</Link> de compra. Consultá nuestra <Link href="/politica-de-privacidad" target="_blank" rel="noopener">política de privacidad</Link>.</p>
          <p><strong>Podés arrepentirte de tu compra dentro de los 10 días corridos desde la contratación o la entrega, lo que ocurra último. Si el plazo vence en un día inhábil, se extiende al siguiente día hábil.</strong> <Link href="/arrepentimiento" target="_blank" rel="noopener">Más información y botón de arrepentimiento</Link>.</p>
        </section>
        {quote?.zeroTotal ? <p className="checkout-payment-note" role="status">Los pedidos sin importe final requieren atención de la tienda.</p> : null}
        <PendingButton className="button button--primary button--wide" disabled={!mayConfirm} name="confirmTermsVersion" value={purchaseTermsVersion}>Confirmar pedido</PendingButton>
        {mercadoPagoAvailable && quote && !quote.zeroTotal ? <p className="checkout-payment-note">Pago seguro con Mercado Pago</p> : null}
      </aside>
    </form>
  );
}

function AddressFields({ errors, values, required, postalCode }: { errors: Readonly<Record<string, string>> | undefined; values: typeof initialCheckoutActionState.values; required: boolean; postalCode: string }) {
  return <div className="form-grid form-grid--two">
    <Field error={errors?.recipientFirstName} label="Nombre del receptor"><input autoComplete="given-name" defaultValue={values?.recipientFirstName} name="recipientFirstName" required={required} /></Field>
    <Field error={errors?.recipientLastName} label="Apellido del receptor"><input autoComplete="family-name" defaultValue={values?.recipientLastName} name="recipientLastName" required={required} /></Field>
    <Field error={errors?.shippingPhone} label="Teléfono"><input autoComplete="tel" defaultValue={values?.shippingPhone} name="shippingPhone" required={required} /></Field>
    <Field error={errors?.street} label="Calle"><input autoComplete="address-line1" defaultValue={values?.street} name="street" required={required} /></Field>
    <Field error={errors?.streetNumber} label="Número"><input defaultValue={values?.streetNumber} name="streetNumber" required={required} /></Field>
    <Field error={errors?.floorApartment} label="Piso / departamento"><input autoComplete="address-line2" defaultValue={values?.floorApartment} name="floorApartment" /></Field>
    <Field error={errors?.city} label="Localidad"><input autoComplete="address-level2" defaultValue={values?.city} name="city" required={required} /></Field>
    <Field error={errors?.province} label="Provincia"><input autoComplete="address-level1" defaultValue={values?.province} name="province" required={required} /></Field>
    <Field error={errors?.postalCode} label="Código postal"><input autoComplete="postal-code" readOnly value={postalCode} name="postalCode" /></Field>
    <Field error={errors?.references} label="Referencias"><textarea defaultValue={values?.references} maxLength={500} name="references" rows={3} /></Field>
  </div>;
}

function Field({ label, error, children }: { label: string; error?: string | undefined; children: ReactElement<AriaAttributes> }) {
  const errorId = useId();
  return <div className="checkout-field">
    <label className="form-field">{label}{error ? cloneElement(children, { "aria-describedby": errorId, "aria-invalid": true }) : children}</label>
    {error ? <small className="field-error" id={errorId}>{error}</small> : null}
  </div>;
}
