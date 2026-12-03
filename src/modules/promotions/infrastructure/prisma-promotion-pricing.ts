import type { PrismaClient } from "@/generated/prisma/client";
import { promotionPricing } from "../domain/promotion";

export async function loadPromotionPricing(prisma: Pick<PrismaClient, "promotion">, now = new Date()) {
  const rules = await prisma.promotion.findMany({
    where: {
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { isSet: false } }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { isSet: false } }, { endsAt: { gt: now } }] },
      ],
    },
    orderBy: { id: "asc" },
    select: { scope: true, type: true, value: true, productIds: true, categoryId: true },
  });
  return promotionPricing(rules);
}
