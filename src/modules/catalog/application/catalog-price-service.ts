import { z } from "zod";
import { ConflictError, ValidationError } from "@/shared/domain/errors";
import { effectivePrice, parseMoneyInputToCents } from "@/shared/domain/money";

export type PriceVariant = Readonly<{
  id: string; sku: string; name: string; productName: string;
  priceInCents: bigint; promotionalPriceInCents: bigint | null;
}>;
export type PriceChange = Readonly<{ mode: "absolute" | "fixed" | "percent"; amount: string }>;
export type PricePreview = PriceVariant & Readonly<{ nextPriceInCents: bigint }>;

export interface CatalogPriceRepository {
  findVariants(ids: string[]): Promise<PriceVariant[]>;
  savePrices(prices: readonly PricePreview[], actorId: string): Promise<void>;
}

export class CatalogPriceService {
  constructor(private readonly repository: CatalogPriceRepository) {}

  async preview(rawIds: string[], rawChange: PriceChange): Promise<PricePreview[]> {
    const ids = [...new Set(z.array(z.uuid()).min(1).parse(rawIds))];
    const { mode, amount } = z.object({
      mode: z.enum(["absolute", "fixed", "percent"]),
      amount: z.string().min(1).max(25),
    }).parse(rawChange);
    if (mode === "absolute" && ids.length !== 1) throw new ValidationError("Elegí una sola variante para fijar su precio.");
    const value = parseMoneyInputToCents(amount);
    if (mode !== "absolute" && value === 0n) throw new ValidationError("Ingresá un aumento mayor a cero.");
    const variants = await this.repository.findVariants(ids);
    if (variants.length !== ids.length) throw new ConflictError("Una variante seleccionada dejó de estar disponible para edición.");
    return variants.map((variant) => {
      const nextPriceInCents = calculatePriceChange(variant.priceInCents, mode, value);
      effectivePrice(nextPriceInCents, variant.promotionalPriceInCents);
      return { ...variant, nextPriceInCents };
    });
  }

  async save(expected: readonly PricePreview[], input: PriceChange, actorId: string) {
    const current = await this.preview(expected.map(({ id }) => id), input);
    const prior = new Map(expected.map((row) => [row.id, row]));
    if (current.some((row) => {
      const previous = prior.get(row.id);
      return !previous || previous.priceInCents !== row.priceInCents ||
        previous.nextPriceInCents !== row.nextPriceInCents || previous.promotionalPriceInCents !== row.promotionalPriceInCents;
    })) throw new ConflictError("Los precios cambiaron. Volvé a generar la vista previa.");
    await this.repository.savePrices(current, actorId);
    return current.length;
  }
}

export function calculatePriceChange(price: bigint, mode: PriceChange["mode"], value: bigint) {
  const next = mode === "absolute" ? value : price + (mode === "fixed" ? value : (price * value + 5000n) / 10000n);
  if (next > 9223372036854775807n) throw new ValidationError("El precio supera el máximo admitido.");
  return next;
}
