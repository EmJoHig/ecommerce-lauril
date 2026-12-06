import type {
  CatalogCategory,
  ListCatalogProductsInput,
  ProductCatalogRepository,
} from "./product-catalog-repository";
import type { CatalogProduct } from "../domain/product";
import { normalizeSlug } from "../domain/product";
import { fragranceKey } from "./catalog-import";

export class CatalogService {
  constructor(private readonly products: ProductCatalogRepository) {}

  listProducts(input: ListCatalogProductsInput = {}): Promise<CatalogProduct[]> {
    const limit = Math.min(Math.max(input.limit ?? 24, 1), 100);
    return this.products.listProducts({ ...input, limit });
  }

  listProductPage(input: ListCatalogProductsInput = {}) {
    const page = Math.max(input.page ?? 1, 1);
    const pageSize = Math.min(Math.max(input.pageSize ?? 12, 1), 48);
    return this.products.listProductPage({
      ...input,
      page,
      pageSize,
      ...(input.search?.trim() ? { search: input.search.trim().slice(0, 200) } : {}),
    });
  }

  listFilteredProductPage(input: Omit<ListCatalogProductsInput, "fragranceKeys"> & { fragrance?: string | readonly string[] }) {
    const { fragrance, ...query } = input;
    return this.listProductPage({ ...query, fragranceKeys: catalogFragranceKeys(fragrance) });
  }

  getProduct(slug: string): Promise<CatalogProduct | null> {
    try {
      return this.products.findBySlug(normalizeSlug(slug));
    } catch {
      return Promise.resolve(null);
    }
  }

  listCategories(): Promise<CatalogCategory[]> {
    return this.products.listCategories();
  }

  listFragrances() {
    return this.products.listFragrances();
  }
}

export function catalogFragranceKeys(fragrance?: string | readonly string[]): string[] {
  const selections = typeof fragrance === "string" ? [fragrance] : fragrance ?? [];
  return [...new Set(selections.map((value) => fragranceKey(value).slice(0, 160)).filter(Boolean))];
}
