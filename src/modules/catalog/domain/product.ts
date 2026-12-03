import type { ComboOption } from "./perfumina-diffuser-combo";
import { ValidationError } from "@/shared/domain/errors";
import { effectivePrice } from "@/shared/domain/money";

export type CatalogVariant = Readonly<{
  id: string;
  sku: string;
  name: string;
  attributes: Readonly<Record<string, string>>;
  priceInCents: bigint;
  promotionalPriceInCents: bigint | null;
  discountPercent?: number | null;
  currentPriceInCents: bigint;
  availableStock: number;
  isDefault: boolean;
}>;

export type CatalogProduct = Readonly<{
  isCombo?: boolean;
  comboOptions?: readonly (readonly ComboOption[])[];
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  featured: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
  images: ReadonlyArray<{ id: string; url: string; altText: string }>;
  categories: ReadonlyArray<{ name: string; slug: string }>;
  variants: ReadonlyArray<CatalogVariant>;
}>;

export function normalizeSlug(value: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 180)
    .replace(/-+$/g, "");

  if (!slug) {
    throw new ValidationError("No se pudo generar un slug válido.");
  }

  return slug;
}

export function normalizeSku(value: string): string {
  const sku = value.trim().toUpperCase();
  if (
    sku.length === 0 ||
    sku.length > 100 ||
    !/^[A-Z0-9][A-Z0-9._-]*$/.test(sku)
  ) {
    throw new ValidationError(
      "El SKU debe usar letras A-Z, números, punto, guion o guion bajo.",
    );
  }
  return sku;
}

export function getLowestProductPrice(product: CatalogProduct): bigint {
  return getLowestProductOffer(product).priceInCents;
}

export function getLowestProductOffer(product: CatalogProduct) {
  const offers = product.variants.map((variant) => ({
    variant,
    priceInCents: effectivePrice(variant.priceInCents, variant.promotionalPriceInCents),
  }));

  if (offers.length === 0) {
    throw new ValidationError("El producto no tiene variantes vendibles.");
  }

  return offers.reduce((lowest, offer) => offer.priceInCents < lowest.priceInCents ? offer : lowest);
}
