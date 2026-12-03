import Link from "next/link";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { getCatalogAdminService } from "@/modules/catalog/infrastructure/catalog-admin-composition";
import { getCatalogPriceRepository } from "@/modules/catalog/infrastructure/catalog-admin-composition";
import { CatalogPriceTable } from "@/modules/catalog/presentation/catalog-price-table";
import { adminPageHref, pageParam, textParam, type AdminSearchParams } from "@/shared/presentation/admin-search-params";

export const dynamic = "force-dynamic";

export default async function AdminPricesPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  await requireAdmin("catalog.write");
  const params = await searchParams;
  const categoryId = textParam(params.categoria);
  const search = textParam(params.buscar);
  const [categories, listing] = await Promise.all([
    getCatalogAdminService().listCategories(),
    getCatalogPriceRepository().list({ page: pageParam(params.page), categoryId, search }),
  ]);
  const path = "/admin/productos/precios";
  return <>
    <div className="admin-heading">
      <div><h1>Precios por variante</h1><p>{listing.total} variantes. Los cambios se aplican al precio regular.</p></div>
      <Link className="button button--secondary" href="/admin/productos">Volver a productos</Link>
    </div>
    <form className="admin-filters">
      <input aria-label="Buscar variantes" name="buscar" defaultValue={search} placeholder="Producto, variante o SKU" />
      <select aria-label="Categoría" name="categoria" defaultValue={categoryId}><option value="">Todas las categorías</option>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>
      <button className="button button--dark" type="submit">Aplicar</button><Link className="button button--secondary" href={path}>Limpiar</Link>
    </form>
    <CatalogPriceTable key={categoryId} rows={listing.rows} categoryId={categoryId} />
    <nav className="pagination" aria-label="Paginación">
      <Link aria-disabled={listing.page <= 1} href={adminPageHref(path, params, listing.page - 1)}>← Anterior</Link>
      <span>Página {listing.page} de {listing.pageCount}</span>
      <Link aria-disabled={listing.page >= listing.pageCount} href={adminPageHref(path, params, listing.page + 1)}>Siguiente →</Link>
    </nav>
  </>;
}
