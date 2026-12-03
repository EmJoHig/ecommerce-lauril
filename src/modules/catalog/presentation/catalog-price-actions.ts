"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { DomainError } from "@/shared/domain/errors";
import type { PriceChange, PricePreview } from "../application/catalog-price-service";
import { getCatalogPriceRepository, getCatalogPriceService } from "../infrastructure/catalog-admin-composition";

function priceError(error: unknown) {
  return { error: error instanceof DomainError ? error.message : "No se pudieron procesar los precios. Revisá los datos e intentá nuevamente." };
}

export async function priceCategorySelection(categoryId: string) {
  await requireAdmin("catalog.write");
  return getCatalogPriceRepository().categoryIds(categoryId);
}

export async function previewPriceAction(ids: string[], change: PriceChange) {
  await requireAdmin("catalog.write");
  try { return { rows: await getCatalogPriceService().preview(ids, change) }; }
  catch (error) { return priceError(error); }
}

export async function savePriceAction(expected: PricePreview[], change: PriceChange) {
  const user = await requireAdmin("catalog.write");
  try {
    const count = await getCatalogPriceService().save(expected, change, user.id);
    revalidatePath("/admin/productos");
    revalidatePath("/admin/productos/precios");
    revalidatePath("/");
    revalidatePath("/productos");
    revalidatePath("/producto/[slug]", "page");
    return { count };
  } catch (error) { return priceError(error); }
}
