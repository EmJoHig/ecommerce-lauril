import { z } from "zod";
import { businessDate, boundedPageSize, normalizedSearch, positivePage } from "@/shared/application/admin-list-query";
import { NotFoundError } from "@/shared/domain/errors";
import { calculateStockTransition, inventoryMovementTypes } from "../domain/inventory";
import { inventorySorts, type InventoryAdminRepository, type InventoryStockRow } from "./inventory-admin-repository";

export type InventoryStockPreview = Omit<InventoryStockRow, "stockReserved"> & { newStock: number; difference: number };

export class InventoryAdminService {
  constructor(private readonly repository: InventoryAdminRepository) {}

  async previewStock(ids: readonly string[], target: number): Promise<InventoryStockPreview[]> {
    const inventoryIds = [...new Set(z.array(z.uuid()).min(1).parse(ids))];
    const rows = await this.repository.findStockByIds(inventoryIds);
    if (rows.length !== inventoryIds.length) throw new NotFoundError("No se encontró uno de los inventarios seleccionados.");

    return rows.map(({ stockReserved, ...row }) => {
      const difference = target - row.stockOnHand;
      const newStock = difference === 0 ? row.stockOnHand : calculateStockTransition({
        stockOnHand: row.stockOnHand, stockReserved, quantity: difference, type: "ADJUSTMENT",
      }).stockAfter;
      return { ...row, newStock, difference };
    });
  }

  inventoryIdsInCategory(categoryId: string) {
    return this.repository.inventoryIdsInCategory?.(z.uuid().parse(categoryId)) ?? Promise.resolve([]);
  }

  listInventory(input: Readonly<{ page?: number; pageSize?: number; search?: string; lowStock?: string; sort?: string; categoryId?: string }>) {
    const search = normalizedSearch(input.search);
    const categoryId = z.uuid().safeParse(input.categoryId).data;
    return this.repository.listInventory({
      page: positivePage(input.page), pageSize: boundedPageSize(input.pageSize),
      ...(categoryId ? { categoryId } : {}),
      sort: inventorySorts.find((value) => value === input.sort) ?? "updated-desc",
      ...(search ? { search } : {}), ...(input.lowStock === "true" ? { lowStockOnly: true } : {}),
    });
  }

  listMovements(input: Readonly<{ page?: number; pageSize?: number; search?: string; type?: string; createdFrom?: string; createdTo?: string }>) {
    const search = normalizedSearch(input.search);
    const type = inventoryMovementTypes.find((value) => value === input.type);
    const createdFrom = businessDate(input.createdFrom);
    const createdToExclusive = businessDate(input.createdTo, true);
    return this.repository.listMovements({
      page: positivePage(input.page), pageSize: boundedPageSize(input.pageSize),
      ...(search ? { search } : {}), ...(type ? { type } : {}),
      ...(createdFrom ? { createdFrom } : {}), ...(createdToExclusive ? { createdToExclusive } : {}),
    });
  }
}
