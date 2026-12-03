export const comboSlug = "combo-perfumina-difusor";
export const comboCategories = ["perfuminas", "difusores"] as const;
export const comboLabels = ["Perfumina", "Difusor"] as const;

export type ComboComponent = Readonly<{
  variantId: string;
  productName: string;
  fragrance: string;
}>;

export type ComboOption = ComboComponent & Readonly<{ availableStock: number }>;

export function readComboComponents(value: unknown): ComboComponent[] {
  if (!Array.isArray(value) || value.length !== 2) return [];
  const components = value.filter((item): item is ComboComponent =>
    item && typeof item === "object" && typeof item.variantId === "string" &&
    typeof item.productName === "string" && typeof item.fragrance === "string");
  return components.length === 2 && components[0]?.variantId !== components[1]?.variantId ? components : [];
}

export function comboDescription(components: readonly ComboComponent[]): string {
  return components.map((item, index) => `${comboLabels[index]}: ${item.fragrance}`).join(" · ");
}
