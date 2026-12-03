"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

type Method = { methodId: string; name: string; description: string | null; amount: string; type: string };
type Result = { postalCode: string; methods: Method[] };
type Context = { slug: string; variantId: string; quantity: number } | { cartRevision: string; checkout?: boolean; initialPostalCode?: string };

function readStoredPostalCode() {
  return document.cookie.match(/(?:^|; )lauril_cp=([A-Z0-9]+)/)?.[1] ?? "";
}

function emptyPostalCode() {
  return "";
}

function subscribeToPostalCode(callback: () => void) {
  window.cookieStore?.addEventListener("change", callback);
  return () => window.cookieStore?.removeEventListener("change", callback);
}

export function DeliveryOptions(context: Context) {
  const product = "slug" in context;
  const checkout = !product && context.checkout;
  const id = useId();
  const router = useRouter();
  const storedPostalCode = useSyncExternalStore(subscribeToPostalCode, checkout ? emptyPostalCode : readStoredPostalCode, emptyPostalCode);
  const [editedPostalCode, setEditedPostalCode] = useState<string | null>(null);
  const [requested, setRequested] = useState<{ postalCode: string; refresh: boolean } | null>(null);
  const [result, setResult] = useState<{ key: string; value?: Result; error?: string } | null>(null);
  const initialPostalCode = product ? "" : context.initialPostalCode ?? "";
  const draft = editedPostalCode ?? (storedPostalCode || initialPostalCode);
  const quotePostalCode = requested?.postalCode ?? storedPostalCode;
  const params = new URLSearchParams();
  if (quotePostalCode) params.set("cp", quotePostalCode);
  if (product) {
    params.set("producto", context.slug);
    params.set("variante", context.variantId);
    params.set("cantidad", String(context.quantity));
  }
  const query = params.toString();
  const key = product ? query : `${query}:${context.cartRevision}`;

  useEffect(() => {
    if (!quotePostalCode) return;
    const controller = new AbortController();
    async function fetchQuote() {
      try {
        const response = await fetch(`/api/envios/cotizar?${query}`, { signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setResult({ key, error: data.message ?? "No se pudo consultar el envío." });
          return;
        }
        setResult({ key, value: data });
        if (checkout && requested?.refresh) router.refresh();
      } catch {
        if (!controller.signal.aborted) setResult({ key, error: "No se pudo consultar el envío. Volvé a intentar." });
      }
    }
    void fetchQuote();
    return () => controller.abort();
  }, [query, key, quotePostalCode, requested, checkout, router]);

  function consult() {
    if (!draft.trim()) return;
    setResult(null);
    setRequested({ postalCode: draft, refresh: Boolean(checkout) });
  }

  const current = result?.key === key ? result : null;
  const pending = !!quotePostalCode && !current;
  const methods = current?.value?.methods;
  const shipping = methods?.filter(({ type }) => type !== "PICKUP") ?? [];
  const pickup = methods?.filter(({ type }) => type === "PICKUP") ?? [];
  return <section className="shipping-estimator">
    <label htmlFor={id}>Código postal</label>
    <div className="shipping-estimator__form">
      <input autoComplete="postal-code" id={id} maxLength={12} onChange={(event) => setEditedPostalCode(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); consult(); } }} value={draft} />
      <button className="button button--secondary" disabled={pending || !draft.trim()} type="button" onClick={consult}>Consultar entrega</button>
    </div>
    <div aria-live="polite">
      {pending ? <p>Consultando opciones…</p> : null}
      {current?.error ? <p role="alert">{current.error}</p> : null}
      {methods && !checkout ? <>
        {!shipping.length ? <p>No hay envíos disponibles para el código postal {current?.value?.postalCode} y esta compra.</p> : null}
        <MethodList title="Envíos" methods={shipping} />
        <MethodList title="Retiros" methods={pickup} />
        {product ? <p>El importe está sujeto a la composición final del pedido.</p> : null}
      </> : null}
    </div>
  </section>;
}

function MethodList({ title, methods }: { title: string; methods: Method[] }) {
  if (!methods.length) return null;
  return <div className="shipping-estimator__methods"><strong>{title}</strong>
    <ul>{methods.map((method) => <li key={method.methodId}><strong>{method.name} · {method.amount}</strong>
      {method.description ? <p>{method.description}</p> : null}</li>)}</ul>
  </div>;
}
