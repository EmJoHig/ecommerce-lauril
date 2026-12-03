import "server-only";

import { getPrisma } from "@/shared/infrastructure/prisma";
import { NotFoundError, ValidationError } from "@/shared/domain/errors";
import type { parsePromotion } from "../application/promotion-admin-input";

export function listPromotions() {
  return getPrisma().promotion.findMany({ orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
}

export function listPromotionTargets() {
  const prisma = getPrisma();
  return Promise.all([
    prisma.product.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
}

export function savePromotion(id: string | null, data: ReturnType<typeof parsePromotion>, actorUserId: string) {
  return getPrisma().$transaction(async (tx) => {
    if (data.productIds.length && await tx.product.count({ where: { id: { in: data.productIds } } }) !== data.productIds.length) {
      throw new ValidationError("Algún producto seleccionado ya no existe.");
    }
    if (data.categoryId && !(await tx.category.findUnique({ where: { id: data.categoryId }, select: { id: true } }))) {
      throw new ValidationError("La categoría seleccionada ya no existe.");
    }
    if (id && !(await tx.promotion.findUnique({ where: { id }, select: { id: true } }))) {
      throw new NotFoundError("No se encontró la promoción.");
    }
    const record = id ? await tx.promotion.update({ where: { id }, data }) : await tx.promotion.create({ data });
    await tx.auditLog.create({ data: { actorUserId, action: id ? "promotion.update" : "promotion.create", entityType: "Promotion", entityId: record.id } });
  });
}

export function changePromotion(id: string, action: "activate" | "deactivate" | "delete", actorUserId: string) {
  return getPrisma().$transaction(async (tx) => {
    const result = action === "delete"
      ? await tx.promotion.deleteMany({ where: { id } })
      : await tx.promotion.updateMany({ where: { id }, data: { isActive: action === "activate" } });
    if (result.count !== 1) throw new NotFoundError("No se encontró la promoción.");
    await tx.auditLog.create({ data: { actorUserId, action: `promotion.${action}`, entityType: "Promotion", entityId: id } });
  });
}
