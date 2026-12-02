"use client";

import Link from "next/link";
import { cloneElement, useActionState, useEffect, useId, useMemo, useRef, useState, type AriaAttributes, type ReactElement } from "react";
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
};

type Address = {
  id: string;
  label: string;
  summary: string;
  isDefault: boolean;
};

export function CheckoutForm({
  checkoutKey,
  authenticatedBuyer,
  addresses,
  quotes,
  items,
  itemsSubtotal,
}: Readonly<{
  checkoutKey: string;
  authenticatedBuyer: { firstName: string; lastName: string; email: string; phone: string };
  addresses: Address[];
  quotes: Quote[];
  items: Array<{ sku: string; productName: string; variantName: string; quantity: number; unitPrice: string; subtotal: string; measurePrice?: string | null }>;
  itemsSubtotal: string;
}>) {
  const [state, action] = useActionState(confirmCheckoutAction, initialCheckoutActionState);
  const [methodId, setMethodId] = useState(quotes[0]?.methodId ?? "");
  const [addressMode, setAddressMode] = useState(addresses.length > 0 ? "saved" : "new");
  const quote = useMemo(() => quotes.find((item) => item.methodId === methodId) ?? quotes[0], [methodId, quotes]);
  const total = quote?.total ?? itemsSubtotal;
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
    <form action={action} className="checkout-layout" key={JSON.stringify(state.values)}>
      <input name="checkoutKey" type="hidden" value={checkoutKey} />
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
          {noDeliveryMethods ? <div className="form-error" role="status">No hay métodos de entrega disponibles para este carrito.</div> : <>
            <div aria-describedby={shippingError ? shippingErrorId : undefined} aria-labelledby={deliveryHeadingId} className="checkout-options" role="radiogroup">
              {quotes.map((item) => <label className="checkout-option" key={item.methodId}>
                <input checked={quote?.methodId === item.methodId} name="shippingMethodId" onChange={() => setMethodId(item.methodId)} type="radio" value={item.methodId} />
                <span><strong>{item.name}</strong><small>{item.description ?? item.type.replaceAll("_", " ")}</small></span>
                <strong>{item.amount}</strong>
              </label>)}
            </div>
            {shippingError ? <p className="field-error" id={shippingErrorId}>{shippingError}</p> : null}
            <div aria-atomic="true" className="checkout-delivery-total" role="status"><span>Total con esta entrega</span><strong>{total}</strong></div>
          </>}
        </section>

        {quotes.some((item) => item.requiresAddress) ? <section className="checkout-card" hidden={!quote?.requiresAddress}>
          <p className="eyebrow">3 · Dirección</p><h2>Datos de entrega</h2>
          {addresses.length > 0 ? <div className="address-mode">
            <label><input checked={addressMode === "saved"} name="addressMode" onChange={() => setAddressMode("saved")} type="radio" value="saved" /> Usar dirección guardada</label>
            <label><input checked={addressMode === "new"} name="addressMode" onChange={() => setAddressMode("new")} type="radio" value="new" /> Cargar otra dirección</label>
          </div> : <input name="addressMode" type="hidden" value="new" />}
          {addressMode === "saved" && addresses.length > 0 ? <Field error={state.fieldErrors?.savedAddressId} label="Dirección">
            <select defaultValue={state.values?.savedAddressId || addresses.find((address) => address.isDefault)?.id || addresses[0]?.id} name="savedAddressId">
              {addresses.map((address) => <option key={address.id} value={address.id}>{address.label} · {address.summary}</option>)}
            </select>
          </Field> : <AddressFields errors={state.fieldErrors} values={state.values} />}
        </section> : null}
      </div>

      <aside className="cart-summary checkout-summary">
        <p className="eyebrow">{quote?.requiresAddress ? "4" : "3"} · Resumen</p>
        {items.map((item) => <div className="checkout-summary__item" key={item.sku}>
          <span><strong>{item.productName}</strong><small>{item.variantName} · {item.quantity} × <span className="money-amount">{item.unitPrice}</span></small>{item.measurePrice ? <small className="measure-price">{item.measurePrice}</small> : null}</span><strong>{item.subtotal}</strong>
        </div>)}
        <div><span>Subtotal</span><strong>{itemsSubtotal}</strong></div>
        <div><span>Entrega</span><strong>{quote?.amount ?? "—"}</strong></div>
        <div className="cart-summary__total"><span>Total</span><strong>{total}</strong></div>
        <section aria-label="Condiciones de compra" className="checkout-legal" key={quote?.reviewKey}>
          <p>Revisá tus datos y la entrega. Para cambiar productos o cantidades, <Link href="/carrito">volvé al carrito</Link>.</p>
          <p>Con Mercado Pago, la preparación puede llevar hasta dos días hábiles desde la acreditación y la entrega o disponibilidad para retiro, hasta un día hábil adicional. Consultá <Link href="/envios-y-entregas" target="_blank">envíos y entregas</Link>.</p>
          <p>Leé los <Link href="/terminos-y-condiciones" target="_blank">términos y condiciones</Link> y la <Link href="/politica-de-privacidad" target="_blank">política de privacidad</Link> (abren en otra pestaña).</p>
          <p><strong>Podés revocar tu compra dentro de los 10 días corridos desde la entrega o la celebración del contrato, lo que ocurra último. Si el último día es inhábil, el plazo pasa al primer día hábil siguiente.</strong> Usá el <Link href="/arrepentimiento" target="_blank">BOTÓN DE ARREPENTIMIENTO</Link> sin iniciar sesión.</p>
          <label><input name="acceptTerms" required type="checkbox" value="yes" /> Acepto los términos y condiciones de la compra.</label>
        </section>
        <PendingButton className="button button--primary button--wide">Confirmar pedido</PendingButton>
      </aside>
    </form>
  );
}

function AddressFields({ errors, values }: { errors: Readonly<Record<string, string>> | undefined; values: typeof initialCheckoutActionState.values }) {
  return <div className="form-grid form-grid--two">
    <Field error={errors?.recipientFirstName} label="Nombre del receptor"><input autoComplete="given-name" defaultValue={values?.recipientFirstName} name="recipientFirstName" /></Field>
    <Field error={errors?.recipientLastName} label="Apellido del receptor"><input autoComplete="family-name" defaultValue={values?.recipientLastName} name="recipientLastName" /></Field>
    <Field error={errors?.shippingPhone} label="Teléfono"><input autoComplete="tel" defaultValue={values?.shippingPhone} name="shippingPhone" /></Field>
    <Field error={errors?.street} label="Calle"><input autoComplete="address-line1" defaultValue={values?.street} name="street" /></Field>
    <Field error={errors?.streetNumber} label="Número"><input defaultValue={values?.streetNumber} name="streetNumber" /></Field>
    <Field error={errors?.floorApartment} label="Piso / departamento"><input autoComplete="address-line2" defaultValue={values?.floorApartment} name="floorApartment" /></Field>
    <Field error={errors?.city} label="Localidad"><input autoComplete="address-level2" defaultValue={values?.city} name="city" /></Field>
    <Field error={errors?.province} label="Provincia"><input autoComplete="address-level1" defaultValue={values?.province} name="province" /></Field>
    <Field error={errors?.postalCode} label="Código postal"><input autoComplete="postal-code" defaultValue={values?.postalCode} name="postalCode" /></Field>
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
