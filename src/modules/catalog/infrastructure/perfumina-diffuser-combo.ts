import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { calculateAvailableStock } from "@/modules/inventory/domain/inventory";
import { comboCategories } from "../domain/perfumina-diffuser-combo";

export const regularProduct = {
  OR: [{ isPerfuminaDiffuserCombo: null }, { isPerfuminaDiffuserCombo: { isSet: false } }, { isPerfuminaDiffuserCombo: false }],
} satisfies Prisma.ProductWhereInput;

export async function loadComboOptions(db: Prisma.TransactionClient | PrismaClient, ids?: readonly string[]) {
  const rows = await db.productVariant.findMany({
    where: {
      ...(ids ? { id: { in: [...ids] } } : {}),
      isActive: true,
      inventory: { isNot: null },
      product: {
        ...regularProduct, status: "ACTIVE",
        categories: { some: { category: { slug: { in: [...comboCategories] }, isActive: true } } },
      },
    },
    include: {
      inventory: true,
      product: { include: { categories: { include: { category: true } } } },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const optionsFor = (slug: string) => rows.flatMap((row) => {
    const attributes = row.attributes;
    const fragrance = attributes && typeof attributes === "object" && !Array.isArray(attributes) ? attributes.fragancia : undefined;
    if (!row.inventory || typeof fragrance !== "string" || !fragrance.trim() ||
      !row.product.categories.some(({ category }) => category.isActive && category.slug === slug)) return [];
    return [{
      variantId: row.id, productName: row.product.name, fragrance,
      inventory: row.inventory,
      availableStock: calculateAvailableStock(row.inventory.stockOnHand, row.inventory.stockReserved),
    }];
  });
  return [optionsFor(comboCategories[0]), optionsFor(comboCategories[1])] as const;
}

export async function resolveCombo(db: Prisma.TransactionClient | PrismaClient, key: string) {
  const ids = key.split(":");
  if (ids.length !== 2 || ids[0] === ids[1]) return null;
  const options = await loadComboOptions(db, ids);
  const first = options[0].find((item) => item.variantId === ids[0]);
  const second = options[1].find((item) => item.variantId === ids[1]);
  return first && second ? [first, second] : null;
}

export function comboAvailability(options: Awaited<ReturnType<typeof loadComboOptions>>): number {
  let available = 0;
  for (const perfumina of options[0]) {
    for (const diffuser of options[1]) {
      if (perfumina.variantId !== diffuser.variantId) {
        available = Math.max(available, Math.min(perfumina.availableStock, diffuser.availableStock));
      }
    }
  }
  return available;
}

export async function describeUnavailableCombo(db: Prisma.TransactionClient, key: string) {
  const ids = key.split(":");
  const rows = await db.productVariant.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, attributes: true, product: { select: { name: true } } },
  });
  return ids.map((id) => {
    const row = rows.find((item) => item.id === id);
    const attributes = row?.attributes;
    const fragrance = attributes && typeof attributes === "object" && !Array.isArray(attributes) ? attributes.fragancia : undefined;
    return { variantId: id, productName: row?.product.name ?? "", fragrance: typeof fragrance === "string" ? fragrance : row?.name ?? "No disponible" };
  });
}
