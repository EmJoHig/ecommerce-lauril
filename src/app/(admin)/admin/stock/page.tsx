import Link from "next/link";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { getInventoryAdminService } from "@/modules/inventory/infrastructure/inventory-admin-composition";
import { StockTable } from "@/modules/inventory/presentation/stock-table";
import { getCatalogAdminService } from "@/modules/catalog/infrastructure/catalog-admin-composition";
import { adminPageHref, pageParam, textParam, type AdminSearchParams } from "@/shared/presentation/admin-search-params";

export const dynamic = "force-dynamic";

export default async function AdminStockPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  const user = await requireAdmin("inventory.read");
  const parameters = await searchParams;
  const categoryId = textParam(parameters.categoria);
  const [page, categories] = await Promise.all([getInventoryAdminService().listInventory({
    page: pageParam(parameters.page), search: textParam(parameters.buscar),
    categoryId, lowStock: textParam(parameters.bajo), sort: textParam(parameters.orden),
  }), getCatalogAdminService().listCategories()]);
  return <>
    <div className="admin-heading"><div><p className="eyebrow">Inventario</p><h1>Stock por variante</h1><p>{page.total} unidades vendibles. El stock disponible descuenta las unidades reservadas.</p></div><Link className="button button--secondary" href="/admin/stock/movimientos">Ver movimientos</Link></div>
    <form className="admin-filters"><input defaultValue={textParam(parameters.buscar)} name="buscar" placeholder="Producto, variante o SKU" /><select aria-label="Categoría" name="categoria" defaultValue={categoryId}><option value="">Todas las categorías</option>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select><select defaultValue={textParam(parameters.bajo)} name="bajo"><option value="">Todo el inventario</option><option value="true">Solo stock bajo</option></select><select defaultValue={textParam(parameters.orden) || "updated-desc"} name="orden"><option value="updated-desc">Actualizados recientemente</option><option value="product-asc">Producto A–Z</option><option value="stock-asc">Menor stock físico</option><option value="stock-desc">Mayor stock físico</option></select><button className="button button--dark" type="submit">Aplicar</button><Link className="button button--secondary" href="/admin/stock">Limpiar</Link></form>
    <StockTable key={categoryId} rows={page.items} categoryId={categoryId} canWrite={user.permissions.includes("inventory.write")} />
    <nav className="pagination" aria-label="Paginación"><Link aria-disabled={page.page <= 1} href={adminPageHref("/admin/stock", parameters, page.page - 1)}>← Anterior</Link><span>Página {page.page} de {page.pageCount}</span><Link aria-disabled={page.page >= page.pageCount} href={adminPageHref("/admin/stock", parameters, page.page + 1)}>Siguiente →</Link></nav>
  </>;
}
