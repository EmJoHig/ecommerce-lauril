import { formatMoney } from "@/shared/domain/money";
import { getPublicShippingMethods } from "../infrastructure/shipping-composition";

export async function DeliveryOptions() {
  const methods = await getPublicShippingMethods();
  return <details className="shipping-estimator" open>
    <summary>Modalidades de entrega <span aria-hidden="true">+</span></summary>
    <div>
      {methods.length ? methods.map((method) => <p key={method.id}>
        {method.name}: <strong>{method.costInCents === 0n ? "Gratuito" : formatMoney(method.costInCents)}</strong>
      </p>) : <p>No hay modalidades de entrega disponibles en este momento.</p>}
      <p>Elegí la modalidad de entrega al confirmar tu pedido.</p>
    </div>
  </details>;
}
