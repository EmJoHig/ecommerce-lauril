export default function ProductLoading() {
  return <section aria-busy="true" className="product-detail product-detail--loading section">
    <p className="sr-only" role="status">Cargando producto…</p>
    <div aria-hidden="true" className="product-detail__heading product-detail__placeholder">
      <span />
      <span />
      <span />
    </div>
    <div aria-hidden="true" className="product-detail__gallery">
      <div className="product-detail__image" />
    </div>
  </section>;
}
