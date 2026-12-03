import type { ShippingMethodState, ShippingQuote } from "../domain/shipping";

export interface ShippingMethodReader {
  listActive(): Promise<ReadonlyArray<ShippingMethodState>>;
  findActiveById(id: string): Promise<ShippingMethodState | null>;
}

export interface ShippingProvider {
  quoteAll(itemsSubtotalInCents: bigint, postalCode?: string): Promise<ReadonlyArray<ShippingQuote>>;
  quote(methodId: string, itemsSubtotalInCents: bigint, postalCode?: string): Promise<ShippingQuote | null>;
}
