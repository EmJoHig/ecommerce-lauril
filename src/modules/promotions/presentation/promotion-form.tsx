"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { PendingButton } from "@/modules/catalog/presentation/pending-button";
import { savePromotionAction } from "./promotion-actions";

type Target = { id: string; name: string };
type Model = {
  id?: string | undefined; name: string; scope: "ALL" | "PRODUCTS" | "CATEGORY"; type: "PERCENTAGE" | "FIXED";
  value: string; startsAt: string; endsAt: string; categoryId: string | null; productIds: string[]; isActive: boolean;
};

export function PromotionForm({ initial, products, categories }: { initial: Model; products: Target[]; categories: Target[] }) {
  const [error, action] = useActionState(savePromotionAction, "");
  const [scope, setScope] = useState(initial.scope);
  const [type, setType] = useState(initial.type);
  return <form action={action} className="admin-form">
    {initial.id ? <input name="id" type="hidden" value={initial.id} /> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    <section className="admin-panel form-section"><div className="form-grid form-grid--two">
      <label className="form-field">Nombre interno<input name="name" defaultValue={initial.name} maxLength={120} required /></label>
      <label className="form-field">Alcance<select name="scope" value={scope} onChange={(event) => setScope(event.target.value as Model["scope"])}>
        <option value="ALL">Toda la tienda</option><option value="PRODUCTS">Productos seleccionados</option><option value="CATEGORY">Categoría</option>
      </select></label>
      <label className="form-field">Tipo de descuento<select name="type" value={type} onChange={(event) => setType(event.target.value as Model["type"])}>
        <option value="PERCENTAGE">Porcentaje</option><option value="FIXED">Importe fijo por unidad</option>
      </select></label>
      <label className="form-field">{type === "PERCENTAGE" ? "Descuento (%)" : "Descuento (ARS)"}<input defaultValue={initial.value} name="value" inputMode="decimal" required /></label>
      <div className="form-field form-field--wide" style={{ display: scope === "PRODUCTS" ? undefined : "none" }}>
        <label htmlFor="promotion-products">Productos</label>
        <select id="promotion-products" disabled={scope !== "PRODUCTS"} required={scope === "PRODUCTS"} multiple size={8} name="productIds" defaultValue={initial.productIds}>
          {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
        <small>Para seleccionar varios en escritorio, mantené Ctrl o Cmd.</small>
      </div>
      <label className="form-field form-field--wide" style={{ display: scope === "CATEGORY" ? undefined : "none" }}>Categoría
        <select name="categoryId" disabled={scope !== "CATEGORY"} required={scope === "CATEGORY"} defaultValue={initial.categoryId ?? ""}>
          <option value="">Elegí una categoría</option>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="form-field">Inicio (hora argentina)<input type="datetime-local" name="startsAt" defaultValue={initial.startsAt} /></label>
      <label className="form-field">Fin (hora argentina)<input type="datetime-local" name="endsAt" defaultValue={initial.endsAt} /></label>
      <label className="check-field"><input name="isActive" type="checkbox" defaultChecked={initial.isActive} /> Promoción activa</label>
    </div></section>
    <div className="sticky-actions"><Link className="button button--secondary" href="/admin/promociones">Cancelar</Link><PendingButton>Guardar promoción</PendingButton></div>
  </form>;
}
