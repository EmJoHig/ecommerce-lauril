import { formatMoney } from "@/shared/domain/money";
import type { MeasurePrice, NetContent } from "../domain/net-content";

export function formatMeasurePrice(price: MeasurePrice | null | undefined): string | null {
  return price ? `${formatMoney(price.amountInCents)} por ${price.reference}` : null;
}

export function formatNetContent(content: NetContent | null): string | null {
  return content?.quantity ? `${content.quantity.replace(".", ",")} ${content.unit}` : null;
}
