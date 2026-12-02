import type { Prisma } from "@/generated/prisma/client";
import { netContentAttributeKeys, type NetContent } from "../domain/net-content";

export function withNetContent(
  attributes: Prisma.JsonValue | undefined,
  content: NetContent | null | undefined,
): Prisma.InputJsonObject {
  const result = attributes && typeof attributes === "object" && !Array.isArray(attributes) ? { ...attributes } : {};
  if (content === undefined) return result;

  const [quantityKey, unitKey, exemptKey] = netContentAttributeKeys;
  delete result[quantityKey];
  delete result[unitKey];
  delete result[exemptKey];
  if (content?.quantity && content.unit) {
    result[quantityKey] = content.quantity;
    result[unitKey] = content.unit;
  }
  if (content?.exempt) result[exemptKey] = "true";
  return result;
}
