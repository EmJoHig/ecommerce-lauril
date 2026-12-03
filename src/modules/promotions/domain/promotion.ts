import { effectivePrice } from "@/shared/domain/money";

export type PromotionRule = Readonly<{
  scope: "ALL" | "PRODUCTS" | "CATEGORY";
  type: "PERCENTAGE" | "FIXED";
  value: bigint;
  productIds: readonly string[];
  categoryId: string | null;
}>;

export function promotionPricing(rules: readonly PromotionRule[]) {
  const store: PromotionRule[] = [];
  const products = new Map<string, PromotionRule[]>();
  const categories = new Map<string, PromotionRule[]>();
  function add(index: Map<string, PromotionRule[]>, id: string, rule: PromotionRule) {
    const existing = index.get(id);
    if (existing) existing.push(rule);
    else index.set(id, [rule]);
  }
  for (const rule of rules) {
    if (rule.scope === "ALL") store.push(rule);
    else if (rule.scope === "PRODUCTS") {
      for (const id of rule.productIds) add(products, id, rule);
    } else if (rule.categoryId) add(categories, rule.categoryId, rule);
  }

  return (productId: string, categoryIds: readonly string[], base: bigint, legacy: bigint | null) => {
    let price = effectivePrice(base, legacy);
    let discountPercent: number | null = null;
    const applicable = [...store, ...(products.get(productId) ?? []), ...categoryIds.flatMap((id) => categories.get(id) ?? [])];
    for (const rule of applicable) {
      const percentage = rule.type === "PERCENTAGE";
      if (rule.value <= 0n || (percentage && rule.value > 10000n)) continue;
      const discount = percentage ? (base * rule.value + 5000n) / 10000n : rule.value;
      const candidate = discount >= base ? 0n : base - discount;
      if (candidate < price || (candidate === price && candidate < base && percentage && discountPercent === null)) {
        price = candidate;
        discountPercent = percentage ? Number(rule.value) / 100 : null;
      }
    }
    return { promotionalPriceInCents: price < base ? price : null, currentPriceInCents: price, discountPercent };
  };
}
