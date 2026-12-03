"use client";

import { useState, useTransition } from "react";
import { formatMoney, formatMoneyInput } from "@/shared/domain/money";
import { useAdminRowSelection } from "@/shared/presentation/admin-row-selection";
import type { PriceChange, PricePreview, PriceVariant } from "../application/catalog-price-service";
import { previewPriceAction, priceCategorySelection, savePriceAction } from "./catalog-price-actions";

export function CatalogPriceTable({ rows, categoryId }: { rows: readonly PriceVariant[]; categoryId: string }) {
  const selection = useAdminRowSelection(rows.map(({ id }) => id));
  const [mode, setMode] = useState<"percent" | "fixed">("percent");
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<{ rows: PricePreview[]; change: PriceChange }>();
  const [message, setMessage] = useState<{ error?: string | undefined; success?: string }>();
  const [pending, startTransition] = useTransition();
  const locked = pending || Boolean(preview);

  function review(ids: string[], change: PriceChange) {
    setMessage(undefined);
    startTransition(async () => {
      const result = await previewPriceAction(ids, change);
      if ("rows" in result) setPreview({ rows: result.rows, change });
      else setMessage({ error: result.error });
    });
  }

  return <>
    <fieldset className="admin-panel admin-bulk" disabled={locked}>
      <legend>Aumento de precios</legend>
      <div className="form-actions">
        <span aria-live="polite">{selection.ids.length} variantes seleccionadas</span>
        {categoryId ? <button className="button button--secondary" type="button" onClick={() => startTransition(async () => {
          try { selection.setIds(await priceCategorySelection(categoryId)); }
          catch { setMessage({ error: "No se pudo seleccionar la categoría." }); }
        })}>Seleccionar toda la categoría</button> : null}
        <button className="button button--secondary" type="button" disabled={!selection.ids.length} onClick={() => selection.setIds([])}>Limpiar selección</button>
        <label>Tipo <select value={mode} onChange={(event) => setMode(event.target.value === "fixed" ? "fixed" : "percent")}>
          <option value="percent">Porcentaje</option><option value="fixed">Importe fijo</option>
        </select></label>
        <label>{mode === "percent" ? "Aumento %" : "Aumento ARS"} <input inputMode="decimal" maxLength={25} value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <button className="button button--dark" type="button" disabled={!selection.ids.length || !amount.trim()} onClick={() => review(selection.ids, { mode, amount })}>Previsualizar</button>
      </div>
    </fieldset>
    {message?.error ? <p role="alert" className="action-error">{message.error}</p> : null}
    {message?.success ? <p role="status" className="action-success">{message.success}</p> : null}
    {preview ? <section className="admin-panel">
      <h2>Confirmar precios de {preview.rows.length} variantes</h2>
      <div className="admin-table-wrap admin-price-preview"><table className="admin-table">
        <thead><tr><th>Producto / variante</th><th>SKU</th><th>Precio actual</th><th>Nuevo precio</th></tr></thead>
        <tbody>{preview.rows.map((row) => <tr key={row.id}><td>{row.productName}<small>{row.name}</small></td><td>{row.sku}</td><td>{formatMoney(row.priceInCents)}</td><td>{formatMoney(row.nextPriceInCents)}</td></tr>)}</tbody>
      </table></div>
      <div className="form-actions">
        <button className="button button--dark" type="button" disabled={pending} onClick={() => startTransition(async () => {
          const result = await savePriceAction(preview.rows, preview.change);
          setPreview(undefined);
          if ("error" in result) setMessage({ error: result.error });
          else {
            selection.setIds([]);
            setMessage({ success: `Precios actualizados en ${result.count} variantes.` });
          }
        })}>Confirmar cambio</button>
        <button className="button button--secondary" type="button" disabled={pending} onClick={() => setPreview(undefined)}>Cancelar</button>
      </div>
    </section> : null}
    <section className="admin-panel admin-table-wrap">
      {rows.length ? <table className="admin-table">
        <thead><tr><th><fieldset disabled={locked}>{selection.header}</fieldset></th><th>Producto / variante</th><th>SKU</th><th>Precio regular</th><th>Precio promocional de variante</th><th>Editar precio regular</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <td><fieldset disabled={locked}>{selection.cell(row.id, row.sku)}</fieldset></td>
          <td><strong>{row.productName}</strong><small>{row.name}</small></td><td>{row.sku}</td>
          <td>{formatMoney(row.priceInCents)}</td><td>{row.promotionalPriceInCents === null ? "—" : formatMoney(row.promotionalPriceInCents)}</td>
          <td><form className="admin-inline-form" key={String(row.priceInCents)} onSubmit={(event) => {
            event.preventDefault();
            review([row.id], { mode: "absolute", amount: String(new FormData(event.currentTarget).get("price")) });
          }}>
            <input aria-label={`Precio regular de ${row.sku}`} inputMode="decimal" maxLength={25} name="price" defaultValue={formatMoneyInput(row.priceInCents)} required disabled={locked} />
            <button className="button button--secondary" type="submit" disabled={locked}>Revisar</button>
          </form></td>
        </tr>)}</tbody>
      </table> : <div className="empty-state empty-state--small"><h2>No hay resultados</h2></div>}
    </section>
  </>;
}
