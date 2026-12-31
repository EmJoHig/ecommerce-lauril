type CatalogLocation = {
  search?: string | undefined;
  sort?: string | undefined;
  category?: string | undefined;
  fragrance?: string | readonly string[] | undefined;
  page?: number | undefined;
};

export function catalogHref({ search, sort, category, fragrance, page = 1 }: CatalogLocation): string {
  const query = new URLSearchParams();
  if (search) query.set("buscar", search);
  if (sort && sort !== "featured") query.set("orden", sort);
  if (category) query.set("categoria", category);
  for (const value of typeof fragrance === "string" ? [fragrance] : fragrance ?? []) {
    if (value) query.append("fragancia", value);
  }
  if (page > 1) query.set("pagina", String(page));
  return query.size ? `/productos?${query}` : "/productos";
}

export function catalogReturnHref(query: Record<string, string | string[] | undefined>): string {
  const text = (value: string | string[] | undefined) => typeof value === "string" ? value : undefined;
  const page = Number(text(query.pagina));
  return catalogHref({
    search: text(query.buscar),
    sort: text(query.orden),
    category: text(query.categoria),
    fragrance: query.fragancia,
    page: Number.isSafeInteger(page) ? page : 1,
  });
}
