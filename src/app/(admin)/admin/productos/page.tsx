import { AdminActionButton, AdminActionLink } from "@/modules/admin/presentation/admin-action-icon";
import Image from "next/image";
import Link from "next/link";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { getCatalogAdminService } from "@/modules/catalog/infrastructure/catalog-admin-composition";
import { setProductStatusAction } from "@/modules/catalog/presentation/catalog-actions";
import { formatMoney } from "@/shared/domain/money";
import { isLocalUploadUrl } from "@/shared/presentation/image-url";
import { adminPageHref, pageParam, textParam, type AdminSearchParams } from "@/shared/presentation/admin-search-params";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  const user = await requireAdmin("catalog.read");
  const parameters = await searchParams;
  const service = getCatalogAdminService();
  const [categories, page] = await Promise.all([
    service.listCategories(),
    service.listProducts({
      page: pageParam(parameters.page), search: textParam(parameters.buscar), status: textParam(parameters.estado),
      categoryId: textParam(parameters.categoria), sort: textParam(parameters.orden),
    }),
  ]);
  return <>
    <div className="admin-heading"><div><p className="eyebrow">Catálogo</p><h1>Productos</h1><p>{page.total} productos encontrados.</p></div><div className="form-actions">{user.permissions.includes("catalog.write") ? <Link className="button button--secondary" href="/admin/productos/precios">Editar precios</Link> : null}<Link className="button button--secondary" href="/admin/productos/importar">Importar Excel</Link><Link className="button button--secondary" href="/admin/productos/nuevo?combo=1">Nuevo combo</Link><Link className="button button--dark" href="/admin/productos/nuevo">Nuevo producto</Link></div></div>
    {textParam(parameters.error) ? <div className="form-error" role="alert">{textParam(parameters.error)}</div> : null}
    <form className="admin-filters"><input defaultValue={textParam(parameters.buscar)} name="buscar" placeholder="Buscar por nombre o SKU" /><select defaultValue={textParam(parameters.estado)} name="estado"><option value="">Todos los estados</option><option value="ACTIVE">Activos</option><option value="INACTIVE">Inactivos</option><option value="DRAFT">Borradores</option></select><select defaultValue={textParam(parameters.categoria)} name="categoria"><option value="">Todas las categorías</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select><select defaultValue={textParam(parameters.orden) || "updated-desc"} name="orden"><option value="updated-desc">Actualizados recientemente</option><option value="updated-asc">Actualizados primero</option><option value="name-asc">Nombre A–Z</option><option value="name-desc">Nombre Z–A</option></select><button className="button button--dark" type="submit">Aplicar</button><Link className="button button--secondary" href="/admin/productos">Limpiar</Link></form>
    <section className="admin-panel admin-table-wrap">{page.items.length === 0 ? <div className="empty-state empty-state--small"><h2>No hay resultados</h2><p>Probá modificando los filtros.</p></div> : <table className="admin-table admin-table--products"><thead><tr><th>Imagen</th><th>Producto</th><th>SKU</th><th>Categoría</th><th>Precio</th><th>Stock</th><th>Estado</th><th>Actualizado</th><th>Acciones</th></tr></thead><tbody>{page.items.map((product) => <tr key={product.id}><td><div className="admin-thumb"><Image alt={product.imageAlt ?? product.name} fill sizes="56px" src={product.imageUrl ?? "/product-placeholder.svg"} unoptimized={isLocalUploadUrl(product.imageUrl)} /></div></td><td><strong>{product.name}</strong><small>/{product.slug}</small>{product.pendingNetContent > 0 ? <small>Contenido neto pendiente en {product.pendingNetContent} {product.pendingNetContent === 1 ? "variante" : "variantes"}</small> : null}</td><td>{product.primarySku}</td><td>{product.categoryNames.join(" · ") || "Sin categoría"}</td><td>{formatMoney(product.priceInCents)}</td><td>{product.availableStock}{product.isCombo ? <small>Según componentes</small> : null}</td><td><span className={`status-badge status-badge--${product.status.toLowerCase()}`}>{product.status}</span></td><td>{product.updatedAt.toLocaleDateString("es-AR")}</td><td><div className="table-actions"><AdminActionLink icon="view" label="Ver detalle del producto" href={`/admin/productos/${product.id}`} /><AdminActionLink icon="edit" label="Editar producto" href={`/admin/productos/${product.id}/editar`} />{product.status === "ACTIVE" ? <AdminActionLink icon="external" label="Ver en la tienda" href={`/producto/${product.slug}`} target="_blank" /> : null}<form action={setProductStatusAction}><input name="id" type="hidden" value={product.id} /><input name="status" type="hidden" value={product.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"} /><AdminActionButton icon={product.status === "ACTIVE" ? "deactivate" : "activate"} label={product.status === "ACTIVE" ? "Desactivar" : "Activar"} /></form></div></td></tr>)}</tbody></table>}</section>
    <nav className="pagination" aria-label="Paginación"><Link aria-disabled={page.page <= 1} href={adminPageHref("/admin/productos", parameters, page.page - 1)}>← Anterior</Link><span>Página {page.page} de {page.pageCount}</span><Link aria-disabled={page.page >= page.pageCount} href={adminPageHref("/admin/productos", parameters, page.page + 1)}>Siguiente →</Link></nav>
  </>;
}
