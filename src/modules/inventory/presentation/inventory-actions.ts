"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DomainError } from "@/shared/domain/errors";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { getInventoryAdminService } from "../infrastructure/inventory-admin-composition";
import { getInventoryMovementRecorder } from "../infrastructure/inventory-composition";
import type { InventoryStockPreview } from "../application/inventory-admin-service";
import type { InventoryActionState } from "./inventory-action-state";

export async function adjustInventoryAction(
  _previous: InventoryActionState,
  formData: FormData,
): Promise<InventoryActionState> {
  const user = await requireAdmin("inventory.write");
  const parsed = z.object({
    inventoryId: z.uuid(),
    quantity: z.coerce.number().int().safe().refine((value) => value !== 0, "La variación no puede ser cero."),
    reason: z.string().trim().min(3).max(500),
  }).safeParse({
    inventoryId: formData.get("inventoryId"),
    quantity: formData.get("quantity"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }
  try {
    await getInventoryMovementRecorder().execute({
      inventoryId: parsed.data.inventoryId,
      type: "ADJUSTMENT",
      quantity: parsed.data.quantity,
      reason: parsed.data.reason,
      referenceType: "manual_admin_adjustment",
      referenceId: crypto.randomUUID(),
      adminUserId: user.id,
    });
    revalidatePath("/admin");
    revalidatePath("/admin/stock");
    revalidatePath("/productos");
    return { status: "success", message: "Ajuste registrado con movimiento y auditoría." };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof DomainError ? error.message : "No se pudo ajustar el inventario.",
    };
  }
}

export async function getStockCategorySelection(categoryId: string): Promise<string[]> {
  await requireAdmin("inventory.write");
  return getInventoryAdminService().inventoryIdsInCategory(categoryId);
}

const stockValueSchema = z.string().trim().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(2147483647));
const invalidStock = { status: "error", message: "Ingresá una cantidad entera entre 0 y 2.147.483.647." } as const;

export async function previewStockAction(ids: string[], value: string): Promise<{ rows: InventoryStockPreview[]; target: number } | { status: "error"; message: string }> {
  await requireAdmin("inventory.write");
  const parsed = stockValueSchema.safeParse(value);
  if (!parsed.success) return invalidStock;
  try {
    return { rows: await getInventoryAdminService().previewStock(ids, parsed.data), target: parsed.data };
  } catch (error) {
    return { status: "error", message: error instanceof DomainError ? error.message : "No se pudo revisar el stock. Revisá la selección e intentá nuevamente." };
  }
}

export async function setStockAction(ids: string[], value: string): Promise<InventoryActionState> {
  const user = await requireAdmin("inventory.write");
  const parsed = stockValueSchema.safeParse(value);
  if (!parsed.success) return invalidStock;
  try {
    await getInventoryMovementRecorder().setStock(ids, parsed.data, user.id);
    revalidatePath("/admin");
    revalidatePath("/admin/stock");
    revalidatePath("/admin/productos");
    revalidatePath("/productos");
    revalidatePath("/producto/[slug]", "page");
    return { status: "success", message: `Stock establecido en ${parsed.data} para ${new Set(ids).size} variantes.` };
  } catch (error) {
    return { status: "error", message: error instanceof DomainError ? error.message : "No se pudo establecer el stock. Revisá la selección e intentá nuevamente." };
  }
}
