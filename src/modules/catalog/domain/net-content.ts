import { ValidationError } from "@/shared/domain/errors";

export const measureUnits = {
  ml: "Mililitros (ml)",
  l: "Litros (l)",
  g: "Gramos (g)",
  kg: "Kilogramos (kg)",
  m: "Metros (m)",
  "m²": "Metros cuadrados (m²)",
  "m³": "Metros cúbicos (m³)",
  u: "Unidades (u)",
} as const;

export type MeasureUnit = keyof typeof measureUnits;
export type NetContent = Readonly<
  { quantity: string; unit: MeasureUnit; exempt: boolean } |
  { quantity: null; unit: null; exempt: true }
>;
export type MeasurePrice = Readonly<{ amountInCents: bigint; reference: string }>;

export function parseNetContent(quantityInput = "", unitInput = "", exempt = false): NetContent | null {
  const quantity = quantityInput.trim().replace(",", ".");
  const input = unitInput.trim().toLowerCase();
  if (!quantity && !input) return exempt ? { quantity: null, unit: null, exempt } : null;

  const unit = input === "m2" ? "m²" : input === "m3" ? "m³" : input;
  if (!Object.hasOwn(measureUnits, unit)) throw new ValidationError("Elegí una unidad de medida válida para el contenido neto.");
  if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(quantity) || !/[1-9]/.test(quantity)) {
    throw new ValidationError("El contenido neto debe ser mayor que cero y tener hasta seis decimales.");
  }
  const [whole, fraction = ""] = quantity.split(".");
  const decimals = fraction.replace(/0+$/, "");
  if (unit === "u" && decimals) throw new ValidationError("La cantidad en unidades debe ser entera.");
  const canonicalQuantity = BigInt(whole!).toString() + (decimals ? `.${decimals}` : "");
  return { quantity: canonicalQuantity, unit: unit as MeasureUnit, exempt };
}

export const netContentAttributeKeys = ["contenidoNetoCantidad", "contenidoNetoUnidad", "precioPorMedidaNoAplica"] as const;

export function readNetContent(attributes: unknown): NetContent | null {
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return null;
  const values = attributes as Record<string, unknown>;
  const [quantity, unit, exempt] = netContentAttributeKeys.map((key) => values[key]);
  try {
    return parseNetContent(typeof quantity === "string" ? quantity : "", typeof unit === "string" ? unit : "", exempt === "true");
  } catch (error) {
    if (error instanceof ValidationError) return null;
    throw error;
  }
}

export function pricePerMeasure(priceInCents: bigint, content: NetContent | null | undefined): MeasurePrice | null {
  if (!content || content.exempt || content.quantity === null) return null;
  const [whole, fraction = ""] = content.quantity.split(".");
  const scale = 10n ** BigInt(fraction.length);
  let quantity = BigInt(whole! + fraction);
  let reference = content.unit === "u" ? "unidad" : String(content.unit);
  let referenceQuantity = 1n;

  if (content.unit === "ml" || content.unit === "l" || content.unit === "g" || content.unit === "kg") {
    if (content.unit === "l" || content.unit === "kg") quantity *= 1000n;
    const small = quantity <= 50n * scale;
    const volume = content.unit === "ml" || content.unit === "l";
    reference = volume ? (small ? "10 ml" : "l") : (small ? "10 g" : "kg");
    referenceQuantity = small ? 10n : 1000n;
  }

  // Round the exact decimal ratio to the nearest cent, with ties rounded up.
  const numerator = priceInCents * referenceQuantity * scale;
  const amountInCents = (numerator + quantity / 2n) / quantity;
  return amountInCents === priceInCents ? null : { amountInCents, reference };
}
