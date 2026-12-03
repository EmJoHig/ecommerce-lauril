import { expect, it } from "vitest";
import { matchesProductSearch, searchWords } from "@/modules/catalog/domain/product-search";
import { promotionPricing } from "@/modules/promotions/domain/promotion";
import { parsePromotion } from "@/modules/promotions/application/promotion-admin-input";

it("busca por palabras parciales, acentos y denominaciones de distintos campos", () => {
  expect(matchesProductSearch(searchWords("  PERFumÍNa   PAP "), ["Bruma Papaya", "Perfuminas"])).toBe(true);
  expect(matchesProductSearch(searchWords("Desodorante Citrus concentrado"), ["Desodorante concentrado Citrus"])).toBe(true);
  expect(matchesProductSearch(searchWords("Perfumina Citrus"), ["Bruma Papaya", "Perfuminas"])).toBe(false);
});

it("elige el mejor descuento por variante sin acumular y limita el precio a cero", () => {
  const rule = { scope: "CATEGORY", categoryId: "category", type: "PERCENTAGE", value: 1500n, productIds: [] } as const;
  const price = promotionPricing([rule, { ...rule, scope: "PRODUCTS", productIds: ["chosen"], type: "FIXED", value: 700n }]);
  expect(price("other", ["category"], 4300n, null)).toMatchObject({ currentPriceInCents: 3655n, discountPercent: 15 });
  expect(price("chosen", ["category"], 4300n, 4200n)).toMatchObject({ currentPriceInCents: 3600n, discountPercent: null });
  expect(price("chosen", [], 400n, null).currentPriceInCents).toBe(0n);
  expect(price("other", [], 4300n, null).currentPriceInCents).toBe(4300n);
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: "Oferta", scope: "ALL", type: "PERCENTAGE", value: "100,01" })) form.set(key, value);
  expect(() => parsePromotion(form)).toThrow("100 %");
  form.set("value", "15");
  form.set("startsAt", "2026-12-03T10:30");
  expect(parsePromotion(form).startsAt?.toISOString()).toBe("2026-12-03T13:30:00.000Z");
});
