import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { loadPromotionPricing } from "@/modules/promotions/infrastructure/prisma-promotion-pricing";
import { calculateAvailableStock } from "@/modules/inventory/domain/inventory";
import type {
  CatalogCategory,
  ListCatalogProductsInput,
  ProductCatalogRepository,
} from "../application/product-catalog-repository";
import { normalizeFragrance } from "../application/catalog-import";
import { matchesProductSearch, searchWords } from "../domain/product-search";
import { comboAvailability, loadComboOptions } from "./perfumina-diffuser-combo";
import type { CatalogProduct } from "../domain/product";

type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

export class PrismaProductCatalogRepository
  implements ProductCatalogRepository
{
  constructor(private readonly prisma: PrismaClient) {}

  async listProducts(
    input: ListCatalogProductsInput = {},
  ): Promise<CatalogProduct[]> {
    const rows = await this.queryProducts(input);
    if (!rows.length) return [];
    const stock = await this.comboStock(rows);
    if (input.perfuminaDiffuserCombo && stock <= 0) return [];
    const pricing = await loadPromotionPricing(this.prisma);
    return rows.map((row) => mapProduct(row, pricing, stock));
  }

  async findBySlug(slug: string): Promise<CatalogProduct | null> {
    const row = await this.prisma.product.findFirst({
      where: {
        slug,
        status: "ACTIVE",
        variants: { some: { isActive: true, isDefault: true } },
      },
      include: productInclude,
    });

    if (!row) return null;
    const pricing = await loadPromotionPricing(this.prisma);
    if (!row.isPerfuminaDiffuserCombo) return mapProduct(row, pricing, 0);
    const options = await loadComboOptions(this.prisma);
    return {
      ...mapProduct(row, pricing, comboAvailability(options)),
      comboOptions: options.map((group) => group.filter(({ availableStock }) => availableStock > 0)
        .map(({ variantId, productName, fragrance, availableStock }) => ({ variantId, productName, fragrance, availableStock }))),
    };
  }

  async listProductPage(input: ListCatalogProductsInput) {
    const page = input.page ?? 1;
    const pageSize = input.pageSize ?? 12;
    const where = await this.searchWhere(input);
    const total = await this.prisma.product.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const effectivePage = Math.min(page, pageCount);
    const rows = await this.prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: publicProductOrder(input.sort),
        skip: (effectivePage - 1) * pageSize,
        take: pageSize,
      });
    const pricing = await loadPromotionPricing(this.prisma);
    const stock = await this.comboStock(rows);
    return {
      items: rows.map((row) => mapProduct(row, pricing, stock)),
      total,
      page: effectivePage,
      pageSize,
      pageCount,
    };
  }

  private async comboStock(rows: ProductRow[]) {
    return rows.some((row) => row.isPerfuminaDiffuserCombo) ? comboAvailability(await loadComboOptions(this.prisma)) : 0;
  }

  async listCategories(): Promise<CatalogCategory[]> {
    return this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, slug: true, description: true },
    });
  }

  async listFragrances() {
    const fragrances = new Map<string, string>();
    for (const { key, name } of await this.publicFragrances()) {
      const existing = fragrances.get(key);
      if (!existing || (hasDiacritics(name) && !hasDiacritics(existing))) fragrances.set(key, name);
    }
    return [...fragrances].map(([key, name]) => ({ key, name })).sort((left, right) => left.name.localeCompare(right.name, "es"));
  }

  private async publicFragrances(input: ListCatalogProductsInput = {}) {
    const variants = await this.prisma.productVariant.findMany({
      where: { isActive: true, product: publicProductWhere(input) },
      orderBy: [{ isDefault: "desc" }, { id: "asc" }],
      select: { productId: true, attributes: true },
    });
    return variants.flatMap(({ productId, attributes }) => {
      const fragrance = normalizeFragrance(toStringRecord(attributes).fragancia ?? "");
      return fragrance ? [{ productId, name: fragrance.name, key: fragrance.key.slice(0, 160) }] : [];
    });
  }

  private async searchWhere(input: ListCatalogProductsInput): Promise<Prisma.ProductWhereInput> {
    const where = publicProductWhere(input);
    if (input.fragranceKeys?.length) {
      const keys = new Set(input.fragranceKeys);
      const ids = (await this.publicFragrances(input)).filter(({ key }) => keys.has(key)).map(({ productId }) => productId);
      where.id = { in: [...new Set(ids)] };
    }
    const words = searchWords(input.search ?? "");
    if (!words.length) return where;
    const candidates = await this.prisma.product.findMany({
      where,
      select: {
        id: true, name: true, shortDescription: true,
        categories: {
          where: { category: { isActive: true } },
          select: { category: { select: { name: true } } },
        },
        variants: { where: { isActive: true }, select: { sku: true, name: true } },
      },
    });
    const ids = candidates.filter((product) => matchesProductSearch(words, [
      product.name, product.shortDescription ?? "",
      ...product.categories.map(({ category }) => category.name),
      ...product.variants.flatMap(({ sku, name }) => [sku, name]),
    ])).map(({ id }) => id);
    return { ...where, id: { in: ids } };
  }

  async queryProducts(input: ListCatalogProductsInput = {}) {
    return this.prisma.product.findMany({
      where: await this.searchWhere(input),
      include: productInclude,
      orderBy: publicProductOrder(input.sort),
      take: input.limit ?? 24,
    });
  }
}

const productInclude = {
  images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
  categories: {
    orderBy: { sortOrder: "asc" },
    include: { category: { select: { name: true, slug: true, isActive: true } } },
  },
  variants: {
    where: { isActive: true },
    orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }],
    include: { inventory: true },
  },
} satisfies Prisma.ProductInclude;

function mapProduct(row: ProductRow, pricing: Awaited<ReturnType<typeof loadPromotionPricing>>, comboStock: number): CatalogProduct {
  const image = row.images[0] ?? null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    isCombo: row.isPerfuminaDiffuserCombo === true,
    shortDescription: row.shortDescription,
    description: row.description,
    featured: row.featured,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    imageUrl: image?.url ?? null,
    imageAlt: image?.altText ?? null,
    images: row.images.map(({ id, url, altText }) => ({ id, url, altText })),
    categories: row.categories.filter(({ category }) => category.isActive).map(({ category: { name, slug } }) => ({ name, slug })),
    variants: row.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      name: variant.name,
      attributes: toStringRecord(variant.attributes),
      priceInCents: variant.priceInCents,
      ...pricing(row.id, row.categories.map(({ categoryId }) => categoryId), variant.priceInCents, variant.promotionalPriceInCents),
      availableStock: row.isPerfuminaDiffuserCombo ? comboStock : calculateAvailableStock(
        variant.inventory?.stockOnHand ?? 0,
        variant.inventory?.stockReserved ?? 0,
      ),
      isDefault: variant.isDefault,
    })),
  };
}

function publicProductWhere(input: ListCatalogProductsInput): Prisma.ProductWhereInput {
  return {
    status: "ACTIVE",
    variants: { some: { isActive: true, isDefault: true } },
    ...(input.perfuminaDiffuserCombo ? {
      isPerfuminaDiffuserCombo: true,
      publishedAt: { lte: new Date() },
    } : {}),
    ...(input.featured === undefined ? {} : { featured: input.featured }),
    ...(input.categorySlug
      ? {
          categories: {
            some: { category: { slug: input.categorySlug, isActive: true } },
          },
        }
      : {}),
  };
}

function publicProductOrder(
  sort: ListCatalogProductsInput["sort"],
): Prisma.ProductOrderByWithRelationInput[] {
  if (sort === "name-asc") return [{ name: "asc" }, { id: "asc" }];
  if (sort === "name-desc") return [{ name: "desc" }, { id: "asc" }];
  if (sort === "newest") return [{ publishedAt: "desc" }, { name: "asc" }, { id: "asc" }];
  return [{ featured: "desc" }, { publishedAt: "desc" }, { name: "asc" }, { id: "asc" }];
}

function hasDiacritics(value: string): boolean {
  return /\p{M}/u.test(value.normalize("NFD"));
}

function toStringRecord(value: unknown): Readonly<Record<string, string>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] =>
      typeof entry[1] === "string",
    ),
  );
}
