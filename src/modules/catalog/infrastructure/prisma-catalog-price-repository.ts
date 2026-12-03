import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ConflictError } from "@/shared/domain/errors";
import { boundedPageSize, normalizedSearch, positivePage } from "@/shared/application/admin-list-query";
import { z } from "zod";
import type { CatalogPriceRepository } from "../application/catalog-price-service";

const selection = {
  id: true, name: true, sku: true, priceInCents: true, promotionalPriceInCents: true,
  product: { select: { name: true } },
} satisfies Prisma.ProductVariantSelect;

function priceWhere(categoryId?: string, search?: string): Prisma.ProductVariantWhereInput {
  return {
    product: {
      status: { not: "ARCHIVED" },
      ...(categoryId ? { categories: { some: { categoryId } } } : {}),
    },
    ...(search ? { OR: [
      { sku: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
      { product: { name: { contains: search, mode: "insensitive" } } },
    ] } : {}),
  };
}

const mapVariant = ({ product, ...variant }: Prisma.ProductVariantGetPayload<{ select: typeof selection }>) =>
  ({ ...variant, productName: product.name });

export class PrismaCatalogPriceRepository implements CatalogPriceRepository {
  constructor(private readonly db: PrismaClient) {}

  async list(input: { page: number; categoryId: string; search: string }) {
    const where = priceWhere(z.uuid().safeParse(input.categoryId).data, normalizedSearch(input.search));
    const pageSize = boundedPageSize(undefined);
    const total = await this.db.productVariant.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(positivePage(input.page), pageCount);
    const rows = await this.db.productVariant.findMany({
      where, select: selection,
      orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize, take: pageSize,
    });
    return { rows: rows.map(mapVariant), page, total, pageCount };
  }

  async categoryIds(categoryId: string) {
    const rows = await this.db.productVariant.findMany({
      where: priceWhere(z.uuid().parse(categoryId)), select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async findVariants(ids: string[]) {
    const rows = await this.db.productVariant.findMany({
      where: { ...priceWhere(), id: { in: ids } }, select: selection, orderBy: { id: "asc" },
    });
    return rows.map(mapVariant);
  }

  async savePrices(prices: Parameters<CatalogPriceRepository["savePrices"]>[0], actorId: string) {
    await this.db.$transaction(async (tx) => {
      for (const price of prices) {
        const updated = await tx.productVariant.updateMany({
          where: {
            ...priceWhere(),
            id: price.id, priceInCents: price.priceInCents,
            ...(price.promotionalPriceInCents === null
              ? { OR: [{ promotionalPriceInCents: null }, { promotionalPriceInCents: { isSet: false } }] }
              : { promotionalPriceInCents: price.promotionalPriceInCents }),
          },
          data: { priceInCents: price.nextPriceInCents },
        });
        if (!updated.count) throw new ConflictError("Los precios cambiaron. Volvé a generar la vista previa.");
        await tx.auditLog.create({ data: {
          actorUserId: actorId, action: "catalog.price.update", entityType: "ProductVariant", entityId: price.id,
          metadata: { previousPriceInCents: String(price.priceInCents), priceInCents: String(price.nextPriceInCents) },
        } });
      }
    }, { timeout: 60_000 });
  }
}
