"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useAdminRowSelection } from "@/shared/presentation/admin-row-selection";
import type { InventoryAdminRow } from "../application/inventory-admin-repository";
import type { InventoryStockPreview } from "../application/inventory-admin-service";
import { getStockCategorySelection, previewStockAction, setStockAction } from "./inventory-actions";
import { InventoryAdjustmentForm } from "./inventory-adjustment-form";
import type { InventoryActionState } from "./inventory-action-state";

export function StockTable({ rows, categoryId, canWrite }: {
  rows: readonly InventoryAdminRow[];
  categoryId: string;
  canWrite: boolean;
}) {
  const selection = useAdminRowSelection(rows.map(({ id }) => id));
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<InventoryActionState>();
  const [bulkStock, setBulkStock] = useState("");
  const [preview, setPreview] = useState<{ rows: InventoryStockPreview[]; target: number }>();
  const locked = pending || Boolean(preview);

  function review() {
    setState(undefined);
    startTransition(async () => {
      const result = await previewStockAction(selection.ids, bulkStock);
      if ("rows" in result) setPreview(result);
      else setState(result);
    });
  }

  function save(ids: string[], value: string, clearSelection = false) {
    startTransition(async () => {
      const next = await setStockAction(ids, value);
      setState(next);
      if (next.status === "success" && clearSelection) selection.setIds([]);
      setPreview(undefined);
    });
  }

  return <>
    {canWrite ? <fieldset className="admin-panel admin-bulk" disabled={locked}>
      <legend>Establecer stock</legend>
      <div className="form-actions">
        <span aria-live="polite">{selection.ids.length} variantes seleccionadas</span>
        {categoryId ? <button className="button button--secondary" type="button" onClick={() => startTransition(async () => {
          try { selection.setIds(await getStockCategorySelection(categoryId)); }
          catch { setState({ status: "error", message: "No se pudo seleccionar la categoría." }); }
        })}>Seleccionar toda la categoría</button> : null}
        <button className="button button--secondary" disabled={!selection.ids.length} type="button" onClick={() => selection.setIds([])}>Limpiar selección</button>
        <label>Stock físico <input type="number" min={0} max={2147483647} step={1} value={bulkStock} onChange={(event) => setBulkStock(event.target.value)} /></label>
        <button className="button button--dark" type="button" disabled={!selection.ids.length || !/^\d+$/.test(bulkStock)} onClick={review}>Revisar</button>
      </div>
    </fieldset> : null}
    {state ? <p className={state.status === "error" ? "action-error" : "action-success"} role={state.status === "error" ? "alert" : "status"}>{state.message}</p> : null}
    {canWrite && preview ? <section className="admin-panel" aria-labelledby="stock-preview-title">
      <h2 id="stock-preview-title">Confirmar cambio de stock</h2>
      <p>{preview.rows.filter(({ difference }) => difference !== 0).length} de {preview.rows.length} variantes seleccionadas cambiarán de stock.</p>
      <div className="admin-table-wrap admin-stock-preview"><table className="admin-table">
        <thead><tr><th>Producto / variante</th><th>SKU</th><th>Stock físico actual</th><th>Nuevo stock físico</th><th>Diferencia (unidades)</th></tr></thead>
        <tbody>{preview.rows.map((row) => <tr key={row.id}>
          <td><strong>{row.productName}</strong><small>{row.variantName}</small></td><td>{row.sku}</td>
          <td>{row.stockOnHand}</td><td className="admin-stock-preview__target"><strong>{row.newStock}</strong></td>
          <td>{row.difference === 0 ? "0 (sin cambios)" : <span className={row.difference > 0 ? "stock admin-stock-preview__increase" : "stock admin-stock-preview__decrease"}>
            {row.difference > 0 ? "+" : ""}{row.difference}
          </span>}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="form-actions">
        <button className="button button--dark" type="button" disabled={pending} onClick={() => save(preview.rows.map(({ id }) => id), String(preview.target), true)}>Confirmar cambio</button>
        <button className="button button--secondary" type="button" disabled={pending} onClick={() => setPreview(undefined)}>Cancelar</button>
      </div>
    </section> : null}
    <section className="admin-panel admin-table-wrap">
      {rows.length ? <table className="admin-table admin-table--stock">
        <thead><tr>{canWrite ? <th><fieldset disabled={locked}>{selection.header}</fieldset></th> : null}<th>Producto / variante</th><th>SKU</th><th>Físico</th><th>Reservado</th><th>Disponible</th><th>Mínimo</th>{canWrite ? <th>Ajuste manual</th> : null}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          {canWrite ? <td><fieldset disabled={locked}>{selection.cell(row.id, row.sku)}</fieldset></td> : null}
          <td><strong><Link href={`/admin/productos/${row.productId}`}>{row.productName}</Link></strong><small>{row.variantName}</small></td>
          <td><Link href={`/admin/stock/movimientos?buscar=${encodeURIComponent(row.sku)}`}>{row.sku}</Link></td>
          <td>{row.stockOnHand}</td><td>{row.stockReserved}</td><td><span className={row.isLowStock ? "stock stock--out" : "stock stock--ok"}>{row.stockAvailable}</span></td><td>{row.minimumStock}</td>
          {canWrite ? <td>
            <form className="admin-inline-form" key={row.stockOnHand} onSubmit={(event) => {
              event.preventDefault();
              save([row.id], String(new FormData(event.currentTarget).get("stock")));
            }}>
              <input aria-label={`Stock físico de ${row.sku}`} name="stock" type="number" min={0} max={2147483647} step={1} defaultValue={row.stockOnHand} required disabled={locked} />
              <button className="button button--secondary" type="submit" disabled={locked}>Guardar</button>
            </form>
            <details><summary>Ajustar por diferencia</summary><fieldset disabled={locked}><InventoryAdjustmentForm inventoryId={row.id} /></fieldset></details>
          </td> : null}
        </tr>)}</tbody>
      </table> : <div className="empty-state empty-state--small"><h2>No hay resultados</h2></div>}
    </section>
  </>;
}
