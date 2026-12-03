import { readComboComponents } from "@/modules/catalog/domain/perfumina-diffuser-combo";
import type { Prisma } from "@/generated/prisma/client";
import { ConflictError } from "@/shared/domain/errors";

type InventoryState = Readonly<{ id: string; version: number; stockOnHand: number; stockReserved: number }>;
type OrderInventoryLine = Readonly<{
  quantity: number;
  comboComponents?: Prisma.JsonValue;
  productVariant: Readonly<{ inventory: InventoryState | null }> | null;
}>;

export async function loadOrderInventory(db: Prisma.TransactionClient, items: readonly OrderInventoryLine[]) {
  const lines = items.map((item) => ({ ...item, componentIds: componentVariantIds(item.comboComponents) }));
  const ids = [...new Set(lines.flatMap(({ componentIds }) => componentIds))];
  const components = ids.length ? await db.inventory.findMany({
    where: { variantId: { in: ids } },
    select: { id: true, variantId: true, version: true, stockOnHand: true, stockReserved: true },
  }) : [];
  const byVariant = new Map(components.map((inventory) => [inventory.variantId, inventory]));
  const demand = new Map<string | null, { quantity: number; inventory: InventoryState | null }>();
  for (const line of lines) {
    const inventories = line.componentIds.length
      ? line.componentIds.map((variantId) => byVariant.get(variantId) ?? null)
      : [line.productVariant?.inventory ?? null];
    for (const inventory of inventories) {
      const id = inventory?.id ?? null;
      const current = demand.get(id);
      if (current) current.quantity += line.quantity;
      else demand.set(id, { quantity: line.quantity, inventory });
    }
  }
  return [...demand.values()].sort((left, right) => (left.inventory?.id ?? "").localeCompare(right.inventory?.id ?? ""));
}

function componentVariantIds(components: Prisma.JsonValue | undefined): string[] {
  if (components == null) return [];
  const snapshot = readComboComponents(components);
  if (!snapshot.length) throw new ConflictError("La composición del combo del pedido no es válida.");
  return snapshot.map(({ variantId }) => variantId);
}
