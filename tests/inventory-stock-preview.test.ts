import { beforeEach, describe, expect, it, vi } from "vitest";
import { InventoryAdminService } from "@/modules/inventory/application/inventory-admin-service";
import type { InventoryStockRow } from "@/modules/inventory/application/inventory-admin-repository";
import { previewStockAction } from "@/modules/inventory/presentation/inventory-actions";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  findStockByIds: vi.fn<(ids: string[]) => Promise<InventoryStockRow[]>>(),
  getInventoryMovementRecorder: vi.fn(),
}));

vi.mock("@/modules/auth/presentation/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/modules/inventory/infrastructure/inventory-admin-composition", () => ({
  getInventoryAdminService: () => new InventoryAdminService({
    findStockByIds: mocks.findStockByIds, listInventory: vi.fn(), listMovements: vi.fn(),
  }),
}));
vi.mock("@/modules/inventory/infrastructure/inventory-composition", () => ({
  getInventoryMovementRecorder: mocks.getInventoryMovementRecorder,
}));

const citrus = { id: "3a64c049-547a-4c49-a89c-3456950f2012", productName: "Perfumina", variantName: "Cítrica", sku: "P-C", stockOnHand: 2, stockReserved: 1 };
const herbal = { id: "6b620c86-5e84-40a5-af58-15390bcb7736", productName: "Difusor", variantName: "Herbal", sku: "D-H", stockOnHand: 8, stockReserved: 3 };
const floral = { id: "81af8b42-67af-4d20-8e46-8d9ce85f4302", productName: "Perfumina", variantName: "Floral", sku: "P-F", stockOnHand: 5, stockReserved: 1 };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({});
});

describe("revisión de stock físico", () => {
  it("lee la selección completa y calcula aumentos, disminuciones y cantidades iguales sin escribir", async () => {
    mocks.findStockByIds.mockResolvedValue([citrus, herbal, floral]);
    const result = await previewStockAction([citrus.id, herbal.id, floral.id, citrus.id], "5");
    expect(mocks.requireAdmin).toHaveBeenCalledWith("inventory.write");
    expect(mocks.findStockByIds).toHaveBeenCalledWith([citrus.id, herbal.id, floral.id]);
    expect(result).toEqual({ target: 5, rows: [
      { id: citrus.id, productName: "Perfumina", variantName: "Cítrica", sku: "P-C", stockOnHand: 2, newStock: 5, difference: 3 },
      { id: herbal.id, productName: "Difusor", variantName: "Herbal", sku: "D-H", stockOnHand: 8, newStock: 5, difference: -3 },
      { id: floral.id, productName: "Perfumina", variantName: "Floral", sku: "P-F", stockOnHand: 5, newStock: 5, difference: 0 },
    ] });
    expect(mocks.getInventoryMovementRecorder).not.toHaveBeenCalled();
  });

  it("permite revisar un stock de cero si la variante no tiene reservas", async () => {
    mocks.findStockByIds.mockResolvedValue([{ ...citrus, stockReserved: 0 }]);
    await expect(previewStockAction([citrus.id], "0")).resolves.toMatchObject({
      target: 0, rows: [{ newStock: 0, difference: -2 }],
    });
  });

  it("rechaza toda la revisión si una variante quedaría por debajo de las reservas", async () => {
    mocks.findStockByIds.mockResolvedValue([citrus, herbal]);
    await expect(previewStockAction([citrus.id, herbal.id], "2")).resolves.toEqual({
      status: "error", message: "El movimiento dejaría más stock reservado que stock físico.",
    });
  });

  it("rechaza una selección incompleta, incluso si hay otras variantes válidas", async () => {
    mocks.findStockByIds.mockResolvedValue([citrus]);
    await expect(previewStockAction([citrus.id, herbal.id], "5")).resolves.toMatchObject({ status: "error" });
  });

  it("valida cantidad y permisos antes de consultar inventarios", async () => {
    await expect(previewStockAction([citrus.id], "2147483648")).resolves.toMatchObject({ status: "error" });
    mocks.requireAdmin.mockRejectedValue(new Error("Sin permiso"));
    await expect(previewStockAction([citrus.id], "5")).rejects.toThrow("Sin permiso");
    expect(mocks.findStockByIds).not.toHaveBeenCalled();
  });
});
