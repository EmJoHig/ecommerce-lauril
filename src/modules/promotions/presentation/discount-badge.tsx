export function DiscountBadge({ percent }: { percent: number | null | undefined }) {
  if (percent == null) return null;
  return <span className="discount-badge">{new Intl.NumberFormat("es-AR").format(percent)}% OFF</span>;
}
