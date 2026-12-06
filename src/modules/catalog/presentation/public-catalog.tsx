import Link from "next/link";
import type { CatalogCategory, CatalogFragrance, CatalogProductPage } from "../application/product-catalog-repository";
import { CatalogAutoForm, CatalogProductArea } from "./catalog-auto-form";
import { catalogHref } from "./catalog-links";
import { ProductCard } from "./product-card";

export function PublicCatalog({ page, categories, fragrances, currentCategory, currentFragrances, search, sort, storeName, heading = "Todos los productos" }: Readonly<{
  page: CatalogProductPage;
  categories: CatalogCategory[];
  fragrances: CatalogFragrance[];
  currentCategory?: string | undefined;
  currentFragrances: readonly string[];
  search: string;
  sort: string;
  storeName: string;
  heading?: string;
}>) {
  const location = { search, sort, category: currentCategory, fragrance: currentFragrances };
  const productQuery = catalogHref({ ...location, page: page.page }).slice("/productos".length);
  const hasFilters = catalogHref(location) !== "/productos";
  const hasProducts = page.items.length > 0;
  return <section className="catalog-page catalog-page--all-products">
    <h1 className="sr-only">{heading}</h1>
    <div className="catalog-content section">
      <div className="catalog-layout">
        <aside className="catalog-sidebar">
          <FilterPanel categories={categories} currentCategory={currentCategory} currentFragrances={currentFragrances} fragrances={fragrances} search={search} sort={sort} />
        </aside>
        <div className="catalog-results">
          <div className={hasProducts ? "catalog-toolbar" : "sr-only"}>
            <p role="status">{hasProducts ? `Mostrando ${page.items.length} de ${page.total} productos` : "No encontramos productos"}</p>
            {hasProducts && hasFilters ? <Link className="catalog-clear-link" href="/productos">Limpiar filtros</Link> : null}
            {hasProducts ? <CatalogAutoForm><input name="buscar" type="hidden" value={search} />{currentCategory ? <input name="categoria" type="hidden" value={currentCategory} /> : null}{currentFragrances.map((key) => <input key={key} name="fragancia" type="hidden" value={key} />)}<label>Ordenar por <select defaultValue={sort || "featured"} name="orden"><option value="featured">Más relevantes</option><option value="newest">Más recientes</option><option value="name-asc">Nombre A–Z</option><option value="name-desc">Nombre Z–A</option></select></label></CatalogAutoForm> : null}
          </div>
          {!hasProducts ? <div className="empty-state catalog-empty">
            <h2>No encontramos productos</h2>
            <p>{hasFilters ? "Probá con otra búsqueda o quitá los filtros para volver a ver el catálogo." : "Volvé pronto para conocer nuestros productos."}</p>
            {hasFilters ? <Link className="button button--primary" href="/productos">Limpiar filtros</Link> : null}
          </div> : null}
          <details className="catalog-filters-mobile">
            <summary><FilterIcon /> Filtros <span aria-hidden="true">+</span></summary>
            <div><FilterPanel categories={categories} currentCategory={currentCategory} currentFragrances={currentFragrances} fragrances={fragrances} search={search} sort={sort} /></div>
          </details>
          <CatalogProductArea>
            {hasProducts ? <div className="product-grid">{page.items.map((product) => <ProductCard catalogQuery={productQuery} key={product.id} product={product} storeName={storeName} />)}</div> : null}
          </CatalogProductArea>
          {page.pageCount > 1 ? <nav className="pagination pagination--store" aria-label="Paginación">{page.page > 1 ? <Link href={catalogHref({ ...location, page: page.page - 1 })}>← Anterior</Link> : <span aria-disabled="true">← Anterior</span>}<span>Página {page.page} de {page.pageCount}</span>{page.page < page.pageCount ? <Link href={catalogHref({ ...location, page: page.page + 1 })}>Siguiente →</Link> : <span aria-disabled="true">Siguiente →</span>}</nav> : null}
        </div>
      </div>
    </div>
  </section>;
}

function FilterPanel({ categories, fragrances, currentCategory, currentFragrances, search, sort }: Readonly<{
  categories: CatalogCategory[];
  fragrances: CatalogFragrance[];
  currentCategory?: string | undefined;
  currentFragrances: readonly string[];
  search: string;
  sort: string;
}>) {
  return <CatalogAutoForm className="public-filters" fragranceSelection={currentFragrances}>
    <div className="catalog-filter-card">
      <label><span className="catalog-filter-title">Buscar</span><input defaultValue={search} name="buscar" placeholder="Producto o SKU" type="search" /></label>
    </div>
    {currentCategory ? <input name="categoria" type="hidden" value={currentCategory} /> : null}
    <nav aria-label="Categorías" className="catalog-filter-card catalog-sidebar__categories">
      <h2 className="catalog-filter-title">Categorías</h2>
      <Link aria-current={!currentCategory ? "page" : undefined} className={!currentCategory ? "is-active" : ""} href={catalogHref({ fragrance: currentFragrances, search, sort })}>Todas <span aria-hidden="true">→</span></Link>
      {categories.map((category) => <Link aria-current={currentCategory === category.slug ? "page" : undefined} className={currentCategory === category.slug ? "is-active" : ""} href={catalogHref({ category: category.slug, fragrance: currentFragrances, search, sort })} key={category.id}>{category.name}<span aria-hidden="true">→</span></Link>)}
    </nav>
    {fragrances.length ? <div className="catalog-filter-card">
      <fieldset className="fragrance-filter">
        <legend className="catalog-filter-title">Fragancias</legend>
        {fragrances.map((fragrance) => <label key={fragrance.key}><input defaultChecked={currentFragrances.includes(fragrance.key)} name="fragancia" type="checkbox" value={fragrance.key} />{fragrance.name}</label>)}
      </fieldset>
    </div> : null}
    <label className="catalog-sidebar__sort">Ordenar<select defaultValue={sort || "featured"} name="orden"><option value="featured">Más relevantes</option><option value="newest">Más recientes</option><option value="name-asc">Nombre A–Z</option><option value="name-desc">Nombre Z–A</option></select></label>
  </CatalogAutoForm>;
}

function FilterIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><path d="M4 7h16M7 12h10M10 17h4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
}
