"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useAdminRowSelection } from "@/shared/presentation/admin-row-selection";
import type { InventoryAdminRow } from "../application/inventory-admin-repository";
import { getStockCategorySelection, setStockAction } from "./inventory-actions";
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
  const [confirming, setConfirming] = useState(false);

  function save(ids: string[], value: string) {
    startTransition(async () => {
      const next = await setStockAction(ids, value);
      setState(next);
      if (next.status === "success" && ids === selection.ids) selection.setIds([]);
      setConfirming(false);
    });
  }

  return <>
    {canWrite ? <fieldset className="admin-panel admin-bulk" disabled={pending}>
      <legend>Establecer stock</legend>
      <div className="form-actions">
        <span aria-live="polite">{selection.ids.length} variantes seleccionadas</span>
        {categoryId ? <button className="button button--secondary" type="button" disabled={confirming} onClick={() => startTransition(async () => {
          try { selection.setIds(await getStockCategorySelection(categoryId)); }
          catch { setState({ status: "error", message: "No se pudo seleccionar la categoría." }); }
        })}>Seleccionar toda la categoría</button> : null}
        <button className="button button--secondary" disabled={confirming || !selection.ids.length} type="button" onClick={() => selection.setIds([])}>Limpiar selección</button>
        <label>Stock físico <input type="number" min={0} max={2147483647} step={1} disabled={confirming} value={bulkStock} onChange={(event) => setBulkStock(event.target.value)} /></label>
        {!confirming ? <button className="button button--dark" type="button" disabled={!selection.ids.length || !/^\d+$/.test(bulkStock)} onClick={() => setConfirming(true)}>Revisar</button> : null}
      </div>
      {confirming ? <div className="form-actions" role="group" aria-label="Confirmación del cambio">
        <strong>Establecer {selection.ids.length} variantes en {bulkStock} unidades físicas.</strong>
        <button className="button button--dark" type="button" onClick={() => save(selection.ids, bulkStock)}>Confirmar</button>
        <button className="button button--secondary" type="button" onClick={() => setConfirming(false)}>Cancelar</button>
      </div> : null}
    </fieldset> : null}
    {state ? <p className={state.status === "error" ? "action-error" : "action-success"} role={state.status === "error" ? "alert" : "status"}>{state.message}</p> : null}
    <section className="admin-panel admin-table-wrap">
      {rows.length ? <table className="admin-table admin-table--stock">
        <thead><tr>{canWrite ? <th><fieldset disabled={pending || confirming}>{selection.header}</fieldset></th> : null}<th>Producto / variante</th><th>SKU</th><th>Físico</th><th>Reservado</th><th>Disponible</th><th>Mínimo</th>{canWrite ? <th>Ajuste manual</th> : null}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          {canWrite ? <td><fieldset disabled={pending || confirming}>{selection.cell(row.id, row.sku)}</fieldset></td> : null}
          <td><strong><Link href={`/admin/productos/${row.productId}`}>{row.productName}</Link></strong><small>{row.variantName}</small></td>
          <td><Link href={`/admin/stock/movimientos?buscar=${encodeURIComponent(row.sku)}`}>{row.sku}</Link></td>
          <td>{row.stockOnHand}</td><td>{row.stockReserved}</td><td><span className={row.isLowStock ? "stock stock--out" : "stock stock--ok"}>{row.stockAvailable}</span></td><td>{row.minimumStock}</td>
          {canWrite ? <td>
            <form className="admin-inline-form" key={row.stockOnHand} onSubmit={(event) => {
              event.preventDefault();
              save([row.id], String(new FormData(event.currentTarget).get("stock")));
            }}>
              <input aria-label={`Stock físico de ${row.sku}`} name="stock" type="number" min={0} max={2147483647} step={1} defaultValue={row.stockOnHand} required disabled={pending || confirming} />
              <button className="button button--secondary" type="submit" disabled={pending || confirming}>Guardar</button>
            </form>
            <details><summary>Ajustar por diferencia</summary><InventoryAdjustmentForm inventoryId={row.id} /></details>
          </td> : null}
        </tr>)}</tbody>
      </table> : <div className="empty-state empty-state--small"><h2>No hay resultados</h2></div>}
    </section>
  </>;
}
